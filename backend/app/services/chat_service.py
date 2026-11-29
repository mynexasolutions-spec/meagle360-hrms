"""Group chat business rules.

Everything is scoped to one company and one acting employee (`me`).
Roles: owner (creator; cannot be removed or demoted), admin, member.
Admins add (directly, no invite step), remove, promote/demote and rename;
anyone can leave.

Org-level permissions (role JSON, default: Admin role only):
  chat:create_group — may create groups. An org moderator can also grant
                      this to one person (employee.can_create_chat_groups).
  chat:moderate     — org moderator: sees every group of the company with its
                      full history without being a member, gets its live
                      events, and can do everything a group admin can, plus
                      delete any group. Only members can post.

Messages: the sender may edit a text message for EDIT_WINDOW and delete it
for everyone for DELETE_WINDOW. Group admins and org moderators may delete
anyone's text message at any time (moderation). Deletes are soft: the row and
its text stay in the database, the API shows a "deleted" placeholder, and the
old text of every edit or delete is written to the audit log.

Members see messages from the moment they joined, not earlier history.
Exited (non-active) employees are treated as gone: they are hidden from
member lists and never count as the group's admin, so a group whose only
admin left the company gets its oldest active member promoted.
"""

import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from uuid import UUID

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session, joinedload

from app.models.chat import ChatConversation, ChatMember, ChatMention, ChatMessage
from app.models.employee import Employee
from app.models.notification import Notification
from app.services.audit_service import log_action
from app.services.chat_hub import hub

MAX_MESSAGE_LEN = 2000
MAX_GROUP_MEMBERS = 256
PAGE_SIZE_MAX = 100
EDIT_WINDOW = timedelta(minutes=15)
DELETE_WINDOW = timedelta(hours=1)

# Per-employee send limit, per process.
_RATE_WINDOW_S = 10
_RATE_MAX = 20
_sent_at: dict[UUID, deque] = defaultdict(deque)
_rate_lock = Lock()


class ChatError(Exception):
    status_code = 400

    def __init__(self, detail: str):
        super().__init__(detail)
        self.detail = detail


class ChatNotFound(ChatError):
    status_code = 404


class ChatForbidden(ChatError):
    status_code = 403


class ChatRateLimited(ChatError):
    status_code = 429


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    """SQLite (tests) hands back naive datetimes; treat them as UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _check_rate(employee_id: UUID) -> None:
    now = time.monotonic()
    with _rate_lock:
        q = _sent_at[employee_id]
        while q and now - q[0] > _RATE_WINDOW_S:
            q.popleft()
        if len(q) >= _RATE_MAX:
            raise ChatRateLimited("You are sending messages too fast. Wait a few seconds.")
        q.append(now)


def _clean_name(name: str) -> str:
    name = " ".join((name or "").split())
    if not name:
        raise ChatError("Group name is required.")
    if len(name) > 100:
        raise ChatError("Group name can be at most 100 characters.")
    return name


def _clean_description(description: str | None) -> str | None:
    if description is None:
        return None
    description = description.strip()
    if len(description) > 500:
        raise ChatError("Description can be at most 500 characters.")
    return description or None


PERM_CREATE_GROUP = "chat:create_group"
PERM_MODERATE = "chat:moderate"


class ChatService:
    def __init__(self, db: Session, company_id: UUID, me: UUID,
                 can_create: bool = False, is_moderator: bool = False):
        self.db = db
        self.company_id = company_id
        self.me = me
        self.can_create = can_create
        self.is_moderator = is_moderator

    # ── lookups ───────────────────────────────────────────
    def _conversation(self, conv_id: UUID) -> ChatConversation:
        conv = (self.db.query(ChatConversation)
                .filter(ChatConversation.id == conv_id,
                        ChatConversation.company_id == self.company_id).first())
        if conv is None:
            raise ChatNotFound("Group not found.")
        return conv

    def _member(self, conv_id: UUID, employee_id: UUID) -> ChatMember | None:
        return (self.db.query(ChatMember)
                .filter(ChatMember.conversation_id == conv_id,
                        ChatMember.employee_id == employee_id,
                        ChatMember.company_id == self.company_id).first())

    def _my_membership(self, conv_id: UUID) -> ChatMember:
        member = self._member(conv_id, self.me)
        if member is None:
            # Same answer as a missing group, so ids of other groups don't leak.
            raise ChatNotFound("Group not found.")
        return member

    def _access(self, conv_id: UUID) -> ChatMember | None:
        """My membership, or None for a moderator who isn't a member.
        Everyone else gets the same 404 as a missing group."""
        member = self._member(conv_id, self.me)
        if member is None and not self.is_moderator:
            raise ChatNotFound("Group not found.")
        return member

    def _require_admin(self, conv_id: UUID) -> ChatMember | None:
        member = self._access(conv_id)
        if self.is_moderator:
            return member
        if member.role not in ("owner", "admin"):
            raise ChatForbidden("Only group admins can do this.")
        return member

    def can_create_groups(self) -> bool:
        """Role permission, or a per-person grant from an org admin."""
        if self.can_create:
            return True
        return bool(self.db.query(Employee.can_create_chat_groups)
                    .filter(Employee.id == self.me, Employee.company_id == self.company_id).scalar())

    def list_group_creators(self) -> list[dict]:
        """Org moderators: active employees personally allowed to create groups
        (role-based creators like Admins aren't listed; they always can)."""
        if not self.is_moderator:
            raise ChatForbidden("Only org admins can see this.")
        rows = (self.db.query(Employee)
                .filter(Employee.company_id == self.company_id,
                        Employee.can_create_chat_groups.is_(True),
                        Employee.employment_status == "active")
                .order_by(Employee.full_name).all())
        return [{
            "id": e.id,
            "full_name": e.full_name,
            "photo_url": e.photo_url,
            "designation": e.designation.title if e.designation else None,
            "department_name": e.department.name if e.department else None,
        } for e in rows]

    def set_group_creator(self, employee_id: UUID, allowed: bool) -> dict:
        """Org moderators grant or revoke one employee's right to create groups.
        Groups they already made are unaffected."""
        if not self.is_moderator:
            raise ChatForbidden("Only org admins can change who creates groups.")
        emp = (self.db.query(Employee)
               .filter(Employee.id == employee_id, Employee.company_id == self.company_id).first())
        if emp is None:
            raise ChatNotFound("Employee not found.")
        if emp.can_create_chat_groups != allowed:
            emp.can_create_chat_groups = allowed
            log_action(self.db, self.company_id, self.me,
                       "chat_creator_granted" if allowed else "chat_creator_revoked",
                       "employee", emp.id, {"employee_name": emp.full_name})
            if allowed:
                self.db.add(Notification(
                    company_id=self.company_id, recipient_employee_id=emp.id, actor_employee_id=self.me,
                    type="chat_creator_granted", title="You can create chat groups",
                    message=f"{self._my_name()} allowed you to create group chats.",
                    entity_type="employee", entity_id=emp.id, link="/chat",
                ))
            self.db.commit()
            hub.publish([emp.id], "rights_changed", {})
        return {"employee_id": emp.id, "can_create_chat_groups": emp.can_create_chat_groups}

    def _moderator_ids(self, exclude=()) -> list[UUID]:
        return [i for i in hub.moderators(self.company_id) if i not in set(exclude)]

    def _active_members(self, conv_id: UUID) -> list[ChatMember]:
        return (self.db.query(ChatMember)
                .join(Employee, Employee.id == ChatMember.employee_id)
                .options(joinedload(ChatMember.employee))
                .filter(ChatMember.conversation_id == conv_id,
                        ChatMember.company_id == self.company_id,
                        Employee.employment_status == "active")
                .order_by(ChatMember.joined_at).all())

    def _member_ids(self, conv_id: UUID) -> list[UUID]:
        return [m.employee_id for m in self._active_members(conv_id)]

    def _active_employee(self, employee_id: UUID) -> Employee:
        emp = (self.db.query(Employee)
               .filter(Employee.id == employee_id,
                       Employee.company_id == self.company_id,
                       Employee.employment_status == "active").first())
        if emp is None:
            raise ChatError("That employee was not found.")
        return emp

    def _my_name(self) -> str:
        emp = self.db.query(Employee).filter(Employee.id == self.me).first()
        return emp.full_name if emp else "Someone"

    def _ensure_admin(self, conv_id: UUID) -> None:
        """If no active owner/admin is left, promote the oldest active member."""
        members = self._active_members(conv_id)
        if not members or any(m.role in ("owner", "admin") for m in members):
            return
        members[0].role = "admin"
        self.db.flush()

    def _system(self, conv: ChatConversation, body: str, at: datetime | None = None) -> ChatMessage:
        at = at or _now()
        msg = ChatMessage(company_id=self.company_id, conversation_id=conv.id,
                          sender_employee_id=self.me, kind="system", body=body, created_at=at)
        self.db.add(msg)
        conv.last_message_at = at
        return msg

    # ── serialisers ───────────────────────────────────────
    @staticmethod
    def message_out(m: ChatMessage) -> dict:
        deleted = m.deleted_at is not None
        return {
            "id": m.id,
            "group_id": m.conversation_id,
            "kind": m.kind,
            # A deleted message's text never leaves the server (it stays in the DB).
            "body": "" if deleted else m.body,
            "created_at": m.created_at,
            "edited_at": None if deleted else m.edited_at,
            "deleted": deleted,
            # Removed by a group/org admin rather than by the sender.
            "deleted_by_admin": deleted and m.deleted_by_employee_id != m.sender_employee_id,
            "sender_id": m.sender_employee_id,
            "sender_name": m.sender.full_name if m.sender else None,
            "sender_photo_url": m.sender.photo_url if m.sender else None,
            "mentions": [] if deleted else [
                {"id": x.employee_id, "name": x.employee.full_name if x.employee else None}
                for x in m.mentions],
            "mentions_everyone": bool(m.mentions_everyone) and not deleted,
        }

    def _publish_message(self, msg: ChatMessage, extra_ids=()) -> None:
        self.db.refresh(msg)
        ids = set(self._member_ids(msg.conversation_id)) | set(extra_ids)
        ids |= set(self._moderator_ids())
        hub.publish(ids, "message", {"message": self.message_out(msg)})

    def _publish_updated(self, conv_id: UUID, member_ids=None) -> None:
        ids = set(self._member_ids(conv_id) if member_ids is None else member_ids)
        hub.publish(ids | set(self._moderator_ids()), "group_updated", {"group_id": conv_id})

    # ── groups ────────────────────────────────────────────
    def list_groups(self) -> list[dict]:
        mine = (self.db.query(ChatMember, ChatConversation)
                .join(ChatConversation, ChatConversation.id == ChatMember.conversation_id)
                .filter(ChatMember.employee_id == self.me,
                        ChatMember.company_id == self.company_id).all())
        return self._summaries([c for _, c in mine], {m.conversation_id: m for m, _ in mine})

    def list_all_groups(self) -> list[dict]:
        """Moderators only: every group in the company, member or not."""
        if not self.is_moderator:
            raise ChatForbidden("Only org admins can see all groups.")
        convs = (self.db.query(ChatConversation)
                 .filter(ChatConversation.company_id == self.company_id).all())
        mine = {m.conversation_id: m for m in
                self.db.query(ChatMember).filter(ChatMember.employee_id == self.me,
                                                 ChatMember.company_id == self.company_id)}
        return self._summaries(convs, mine)

    def _summaries(self, convs: list[ChatConversation], mine: dict) -> list[dict]:
        if not convs:
            return []
        conv_ids = [c.id for c in convs]

        # Latest message per group that I can see: members from their join
        # time on, a non-member moderator everything.
        rank = func.row_number().over(partition_by=ChatMessage.conversation_id,
                                      order_by=ChatMessage.created_at.desc()).label("rn")
        ranked = (self.db.query(ChatMessage.id.label("id"), rank)
                  .outerjoin(ChatMember, and_(ChatMember.conversation_id == ChatMessage.conversation_id,
                                              ChatMember.employee_id == self.me))
                  .filter(ChatMessage.conversation_id.in_(conv_ids),
                          or_(ChatMember.id.is_(None), ChatMessage.created_at >= ChatMember.joined_at))
                  .subquery())
        last_rows = (self.db.query(ChatMessage)
                     .join(ranked, ranked.c.id == ChatMessage.id)
                     .options(joinedload(ChatMessage.sender))
                     .filter(ranked.c.rn == 1).all())
        last_by_conv = {m.conversation_id: m for m in last_rows}

        unread_rows = (self.db.query(ChatMessage.conversation_id, func.count(ChatMessage.id))
                       .join(ChatMember, and_(ChatMember.conversation_id == ChatMessage.conversation_id,
                                              ChatMember.employee_id == self.me))
                       .filter(ChatMessage.conversation_id.in_(conv_ids),
                               ChatMessage.kind == "text",
                               ChatMessage.deleted_at.is_(None),
                               or_(ChatMessage.sender_employee_id.is_(None),
                                   ChatMessage.sender_employee_id != self.me),
                               ChatMessage.created_at > func.coalesce(ChatMember.last_read_at,
                                                                      ChatMember.joined_at))
                       .group_by(ChatMessage.conversation_id).all())
        unread = dict(unread_rows)

        # Unread messages that @mention me (by name or @everyone) — the "@" badge.
        mine_mention = (self.db.query(ChatMention.id)
                        .filter(ChatMention.message_id == ChatMessage.id,
                                ChatMention.employee_id == self.me)
                        .exists())
        mention_rows = (self.db.query(ChatMessage.conversation_id, func.count(ChatMessage.id))
                        .join(ChatMember, and_(ChatMember.conversation_id == ChatMessage.conversation_id,
                                               ChatMember.employee_id == self.me))
                        .filter(ChatMessage.conversation_id.in_(conv_ids),
                                ChatMessage.kind == "text",
                                ChatMessage.deleted_at.is_(None),
                                or_(ChatMessage.sender_employee_id.is_(None),
                                    ChatMessage.sender_employee_id != self.me),
                                ChatMessage.created_at > func.coalesce(ChatMember.last_read_at,
                                                                       ChatMember.joined_at),
                                or_(ChatMessage.mentions_everyone.is_(True), mine_mention))
                        .group_by(ChatMessage.conversation_id).all())
        unread_mentions = dict(mention_rows)

        count_rows = (self.db.query(ChatMember.conversation_id, func.count(ChatMember.id))
                      .join(Employee, Employee.id == ChatMember.employee_id)
                      .filter(ChatMember.conversation_id.in_(conv_ids),
                              Employee.employment_status == "active")
                      .group_by(ChatMember.conversation_id).all())
        counts = dict(count_rows)

        out = []
        for conv in convs:
            member = mine.get(conv.id)
            last = last_by_conv.get(conv.id)
            out.append({
                "id": conv.id,
                "name": conv.name,
                "description": conv.description,
                "my_role": member.role if member else None,
                "is_member": member is not None,
                "member_count": counts.get(conv.id, 0),
                "unread_count": unread.get(conv.id, 0),
                "unread_mentions": unread_mentions.get(conv.id, 0),
                "last_message": self.message_out(last) if last else None,
                "last_activity_at": (last.created_at if last else None)
                                    or (member.joined_at if member else conv.created_at),
            })
        out.sort(key=lambda g: g["last_activity_at"], reverse=True)
        return out

    def unread_total(self) -> dict:
        return {"unread_messages": sum(g["unread_count"] for g in self.list_groups())}

    def create_group(self, name: str, description: str | None, member_ids: list[UUID]) -> dict:
        if not self.can_create_groups():
            raise ChatForbidden("Only org admins, or people they allow, can create groups.")
        now = _now()
        conv = ChatConversation(company_id=self.company_id, type="group", name=_clean_name(name),
                                description=_clean_description(description),
                                created_by_employee_id=self.me)
        self.db.add(conv)
        self.db.flush()
        self.db.add(ChatMember(company_id=self.company_id, conversation_id=conv.id,
                               employee_id=self.me, role="owner", joined_at=now, last_read_at=now))
        self._system(conv, f"{self._my_name()} created the group \"{conv.name}\"", at=now)
        added = self._add(conv, member_ids, at=now, announce=False)
        self.db.commit()
        hub.publish(added, "group_added", {"group_id": conv.id})
        return self.get_group(conv.id)

    def get_group(self, conv_id: UUID) -> dict:
        conv = self._conversation(conv_id)
        me = self._access(conv_id)
        self._ensure_admin(conv_id)
        self.db.commit()
        members = self._active_members(conv_id)
        can_manage = self.is_moderator or me.role in ("owner", "admin")
        role_order = {"owner": 0, "admin": 1, "member": 2}
        return {
            "id": conv.id,
            "name": conv.name,
            "description": conv.description,
            "created_at": conv.created_at,
            "my_role": me.role if me else None,
            "is_member": me is not None,
            # Org moderator rights apply even when the viewer is also a member.
            "can_manage": can_manage,
            "can_delete": self.is_moderator or (me is not None and me.role == "owner"),
            "members": [{
                "employee_id": m.employee_id,
                "full_name": m.employee.full_name,
                "photo_url": m.employee.photo_url,
                "designation": m.employee.designation.title if m.employee.designation else None,
                "role": m.role,
                "joined_at": m.joined_at,
            } for m in sorted(members, key=lambda m: (role_order.get(m.role, 3), m.employee.full_name.lower()))],
        }

    def update_group(self, conv_id: UUID, name: str | None, description: str | None) -> dict:
        self._require_admin(conv_id)
        conv = self._conversation(conv_id)
        changes = []
        if name is not None:
            new = _clean_name(name)
            if new != conv.name:
                conv.name = new
                changes.append(f"{self._my_name()} renamed the group to \"{new}\"")
        if description is not None:
            new_desc = _clean_description(description)
            if new_desc != conv.description:
                conv.description = new_desc
                changes.append(f"{self._my_name()} changed the group description")
        msgs = [self._system(conv, text) for text in changes]
        self.db.commit()
        for m in msgs:
            self._publish_message(m)
        if changes:
            self._publish_updated(conv_id)
        return self.get_group(conv_id)

    def delete_group(self, conv_id: UUID) -> None:
        me = self._access(conv_id)
        if not self.is_moderator and me.role != "owner":
            raise ChatForbidden("Only the group owner or an org admin can delete the group.")
        conv = self._conversation(conv_id)
        ids = self._member_ids(conv_id)
        self.db.delete(conv)
        self.db.commit()
        hub.publish(set(ids) | set(self._moderator_ids()), "group_removed",
                    {"group_id": conv_id, "reason": "deleted"})

    # ── adding people ─────────────────────────────────────
    def _add(self, conv: ChatConversation, employee_ids: list[UUID], at: datetime,
             announce: bool = True) -> list[UUID]:
        """Make these active colleagues members right away (no invite step).
        Skips people already in the group. Returns the ids actually added."""
        wanted = [i for i in dict.fromkeys(employee_ids or []) if i != self.me]
        if not wanted:
            return []
        existing = {r.employee_id for r in
                    self.db.query(ChatMember.employee_id).filter(ChatMember.conversation_id == conv.id)}
        new_ids = [i for i in wanted if i not in existing]
        if len(existing) + len(new_ids) > MAX_GROUP_MEMBERS:
            raise ChatError(f"A group can have at most {MAX_GROUP_MEMBERS} members.")

        my_name = self._my_name()
        added = []
        for emp_id in new_ids:
            emp = self._active_employee(emp_id)
            self.db.add(ChatMember(company_id=self.company_id, conversation_id=conv.id,
                                   employee_id=emp_id, role="member", joined_at=at, last_read_at=at))
            self.db.add(Notification(
                company_id=self.company_id, recipient_employee_id=emp_id, actor_employee_id=self.me,
                type="chat_added", title="Added to a group chat",
                message=f"{my_name} added you to \"{conv.name}\".",
                entity_type="chat_conversation", entity_id=conv.id, link="/chat",
            ))
            added.append(emp)
        if added and announce:
            names = ", ".join(e.full_name for e in added[:3])
            if len(added) > 3:
                names += f" and {len(added) - 3} others"
            self._system(conv, f"{my_name} added {names}", at=at)
        return [e.id for e in added]

    def add_members(self, conv_id: UUID, employee_ids: list[UUID]) -> dict:
        """Group admins and org admins add people directly."""
        self._require_admin(conv_id)
        conv = self._conversation(conv_id)
        now = _now()
        added = self._add(conv, employee_ids, at=now)
        self.db.commit()
        if added:
            msg = (self.db.query(ChatMessage)
                   .filter(ChatMessage.conversation_id == conv_id, ChatMessage.kind == "system",
                           ChatMessage.created_at == now).first())
            if msg is not None:
                self._publish_message(msg)
            hub.publish(added, "group_added", {"group_id": conv_id})
            self._publish_updated(conv_id)
        return {"added": len(added), "group": self.get_group(conv_id)}

    # ── members ───────────────────────────────────────────
    def set_role(self, conv_id: UUID, employee_id: UUID, role: str) -> dict:
        if role not in ("admin", "member"):
            raise ChatError("Role must be admin or member.")
        self._require_admin(conv_id)
        target = self._member(conv_id, employee_id)
        if target is None:
            raise ChatNotFound("That person is not in this group.")
        if target.role == "owner":
            raise ChatForbidden("The group owner's role can't be changed.")
        if target.role == role:
            return self.get_group(conv_id)
        conv = self._conversation(conv_id)
        target.role = role
        name = self._active_employee(employee_id).full_name
        text = (f"{self._my_name()} made {name} an admin" if role == "admin"
                else f"{self._my_name()} removed {name} as admin")
        msg = self._system(conv, text)
        self.db.commit()
        self._publish_message(msg)
        self._publish_updated(conv_id)
        return self.get_group(conv_id)

    def remove_member(self, conv_id: UUID, employee_id: UUID) -> dict:
        if employee_id == self.me:
            raise ChatError("Use 'Leave group' to leave.")
        self._require_admin(conv_id)
        target = self._member(conv_id, employee_id)
        if target is None:
            raise ChatNotFound("That person is not in this group.")
        if target.role == "owner" and not self.is_moderator:
            raise ChatForbidden("The group owner can't be removed.")
        conv = self._conversation(conv_id)
        target_emp = self.db.query(Employee).filter(Employee.id == employee_id).first()
        if target.role == "owner":
            self._hand_over_ownership(conv_id, employee_id)
        self.db.delete(target)
        msg = self._system(conv, f"{self._my_name()} removed {target_emp.full_name if target_emp else 'a member'}")
        self.db.flush()
        self._ensure_admin(conv_id)
        self.db.commit()
        self._publish_message(msg, extra_ids=[employee_id])
        hub.publish([employee_id], "group_removed", {"group_id": conv_id, "reason": "removed"})
        self._publish_updated(conv_id)
        return self.get_group(conv_id)

    def _hand_over_ownership(self, conv_id: UUID, leaving_id: UUID) -> None:
        """Longest-serving admin becomes owner, else the longest-serving member."""
        others = [m for m in self._active_members(conv_id) if m.employee_id != leaving_id]
        if others:
            successor = next((m for m in others if m.role == "admin"), others[0])
            successor.role = "owner"

    def leave(self, conv_id: UUID) -> None:
        me = self._my_membership(conv_id)
        conv = self._conversation(conv_id)
        others = [m for m in self._active_members(conv_id) if m.employee_id != self.me]
        if not others:
            # Last person out: nothing left to keep.
            self.db.delete(conv)
            self.db.commit()
            hub.publish([self.me], "group_removed", {"group_id": conv_id, "reason": "left"})
            return

        if me.role == "owner":
            self._hand_over_ownership(conv_id, self.me)
        msg = self._system(conv, f"{self._my_name()} left the group")
        self.db.delete(me)
        self.db.flush()
        self._ensure_admin(conv_id)
        self.db.commit()
        self._publish_message(msg)
        hub.publish([self.me], "group_removed", {"group_id": conv_id, "reason": "left"})
        self._publish_updated(conv_id)

    # ── messages ──────────────────────────────────────────
    def messages(self, conv_id: UUID, before: datetime | None, limit: int) -> dict:
        me = self._access(conv_id)
        limit = max(1, min(limit, PAGE_SIZE_MAX))
        q = (self.db.query(ChatMessage)
             .options(joinedload(ChatMessage.sender))
             .filter(ChatMessage.conversation_id == conv_id,
                     ChatMessage.company_id == self.company_id))
        if not self.is_moderator:
            # Members see from their join on; moderators see the full history.
            q = q.filter(ChatMessage.created_at >= me.joined_at)
        if before is not None:
            q = q.filter(ChatMessage.created_at < before)
        rows = q.order_by(ChatMessage.created_at.desc()).limit(limit + 1).all()
        has_more = len(rows) > limit
        rows = list(reversed(rows[:limit]))
        return {"messages": [self.message_out(m) for m in rows], "has_more": has_more}

    def send(self, conv_id: UUID, body: str, mention_ids: list[UUID] | None = None,
             mention_everyone: bool = False) -> dict:
        me = self._my_membership(conv_id)
        body = (body or "").strip()
        if not body:
            raise ChatError("Message can't be empty.")
        if len(body) > MAX_MESSAGE_LEN:
            raise ChatError(f"Message can be at most {MAX_MESSAGE_LEN} characters.")
        _check_rate(self.me)
        conv = self._conversation(conv_id)
        now = _now()
        msg = ChatMessage(company_id=self.company_id, conversation_id=conv_id,
                          sender_employee_id=self.me, kind="text", body=body, created_at=now,
                          mentions_everyone=bool(mention_everyone))
        self.db.add(msg)
        self.db.flush()

        # Only current members can be mentioned; anyone else is dropped silently
        # (their name stays as plain text). Nobody mentions themself.
        others = {m.employee_id for m in self._active_members(conv_id)} - {self.me}
        mentioned = [i for i in dict.fromkeys(mention_ids or []) if i in others]
        for emp_id in mentioned:
            self.db.add(ChatMention(company_id=self.company_id, conversation_id=conv_id,
                                    message_id=msg.id, employee_id=emp_id))
        notify = others if mention_everyone else set(mentioned)
        if notify:
            snippet = body if len(body) <= 140 else body[:137] + "…"
            title = f"{self._my_name()} mentioned {'everyone' if mention_everyone else 'you'} in {conv.name}"
            for emp_id in notify:
                self.db.add(Notification(
                    company_id=self.company_id, recipient_employee_id=emp_id, actor_employee_id=self.me,
                    type="chat_mention", title=title[:255], message=snippet,
                    entity_type="chat_conversation", entity_id=conv_id, link="/chat",
                ))

        conv.last_message_at = now
        me.last_read_at = now
        self.db.commit()
        self.db.expire(msg, ["mentions"])
        self._publish_message(msg)
        return self.message_out(msg)

    def mark_read(self, conv_id: UUID) -> None:
        me = self._my_membership(conv_id)
        me.last_read_at = _now()
        self.db.commit()

    # ── edit / delete ─────────────────────────────────────
    def _message(self, conv_id: UUID, message_id: UUID) -> ChatMessage:
        msg = (self.db.query(ChatMessage)
               .filter(ChatMessage.id == message_id,
                       ChatMessage.conversation_id == conv_id,
                       ChatMessage.company_id == self.company_id).first())
        if msg is None:
            raise ChatNotFound("Message not found.")
        return msg

    def _publish_changed(self, msg: ChatMessage) -> None:
        self.db.refresh(msg)
        ids = set(self._member_ids(msg.conversation_id)) | set(self._moderator_ids())
        hub.publish(ids, "message_updated", {"message": self.message_out(msg)})

    def edit_message(self, conv_id: UUID, message_id: UUID, body: str,
                     mention_ids: list[UUID] | None = None, mention_everyone: bool = False) -> dict:
        """The sender fixes their own text message within EDIT_WINDOW.
        Mentions are recomputed, but nobody is notified again."""
        self._my_membership(conv_id)
        msg = self._message(conv_id, message_id)
        if msg.kind != "text" or msg.sender_employee_id != self.me:
            raise ChatForbidden("You can only edit your own messages.")
        if msg.deleted_at is not None:
            raise ChatError("This message was deleted.")
        if _now() - _aware(msg.created_at) > EDIT_WINDOW:
            raise ChatForbidden(f"Messages can only be edited within {int(EDIT_WINDOW.total_seconds() // 60)} minutes of sending.")
        body = (body or "").strip()
        if not body:
            raise ChatError("Message can't be empty.")
        if len(body) > MAX_MESSAGE_LEN:
            raise ChatError(f"Message can be at most {MAX_MESSAGE_LEN} characters.")
        if body == msg.body:
            return self.message_out(msg)

        log_action(self.db, self.company_id, self.me, "chat_message_edited", "chat_message", msg.id,
                   {"group_id": str(conv_id), "old_body": msg.body})
        msg.body = body
        msg.edited_at = _now()
        msg.mentions_everyone = bool(mention_everyone)
        others = {m.employee_id for m in self._active_members(conv_id)} - {self.me}
        wanted = {i for i in (mention_ids or []) if i in others}
        for x in list(msg.mentions):
            if x.employee_id not in wanted:
                msg.mentions.remove(x)
        have = {x.employee_id for x in msg.mentions}
        for emp_id in wanted - have:
            msg.mentions.append(ChatMention(company_id=self.company_id, conversation_id=conv_id,
                                            message_id=msg.id, employee_id=emp_id))
        self.db.commit()
        self._publish_changed(msg)
        return self.message_out(msg)

    def delete_message(self, conv_id: UUID, message_id: UUID) -> dict:
        """Delete for everyone. The sender: within DELETE_WINDOW. Group admins
        and org moderators: anyone's text message, any time."""
        me = self._access(conv_id)
        msg = self._message(conv_id, message_id)
        if msg.kind != "text":
            raise ChatForbidden("System messages can't be deleted.")
        if msg.deleted_at is not None:
            return self.message_out(msg)
        own = msg.sender_employee_id == self.me
        is_admin = self.is_moderator or (me is not None and me.role in ("owner", "admin"))
        if not is_admin:
            if not own:
                raise ChatForbidden("You can only delete your own messages.")
            if _now() - _aware(msg.created_at) > DELETE_WINDOW:
                raise ChatForbidden("Messages can only be deleted within 1 hour of sending.")

        log_action(self.db, self.company_id, self.me, "chat_message_deleted", "chat_message", msg.id,
                   {"group_id": str(conv_id),
                    "sender_id": str(msg.sender_employee_id) if msg.sender_employee_id else None,
                    "old_body": msg.body, "by_admin": not own})
        msg.deleted_at = _now()
        msg.deleted_by_employee_id = self.me
        self.db.commit()
        self._publish_changed(msg)
        return self.message_out(msg)
