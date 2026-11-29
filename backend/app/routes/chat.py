"""Group chat routes — REST for every action, one WebSocket for live events.

Messages are sent over REST (clear errors, same auth path as the rest of the
app); the socket only pushes events: message, message_updated, group_added,
group_updated, group_removed.

Socket protocol: connect to /api/chat/ws, then send {"type": "auth", "token": "<jwt>"}
within 10 s (the token stays out of URLs and access logs). After "ready",
send {"type": "ping"} about every 25 s; the server answers "pong".
message_updated carries an edited or deleted message in full.
"""

import asyncio
import time
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.database import SessionLocal, get_db
from app.dependencies import _check_plan_not_expired, get_current_user
from app.models.user_account import UserAccount
from app.repositories.user_account_repo import UserAccountRepository
from app.schemas.chat import GroupCreate, GroupCreatorUpdate, GroupUpdate, MembersAdd, MessageCreate, MessageEdit, RoleUpdate
from app.services.auth_service import decode_token
from app.services.chat_hub import hub
from app.services.chat_service import (
    DELETE_WINDOW, EDIT_WINDOW, PERM_CREATE_GROUP, PERM_MODERATE, ChatError, ChatService,
)

router = APIRouter(prefix="/api/chat", tags=["Chat"])

AUTH_TIMEOUT_S = 10
IDLE_TIMEOUT_S = 90  # client pings every ~25 s
RECHECK_EVERY_S = 60


def chat_rights(user) -> dict:
    perms = user.merged_permissions or {}
    return {"can_create": bool(perms.get(PERM_CREATE_GROUP)),
            "is_moderator": bool(perms.get(PERM_MODERATE))}


def get_chat(
    db: Session = Depends(get_db),
    current_user: UserAccount = Depends(get_current_user),
) -> ChatService:
    return ChatService(db, current_user.company_id, current_user.employee_id, **chat_rights(current_user))


def _run(fn, *args):
    try:
        return fn(*args)
    except ChatError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)


# ── Groups ────────────────────────────────────────────────
@router.get("/groups")
def list_groups(chat: ChatService = Depends(get_chat)):
    return chat.list_groups()


@router.get("/me")
def my_rights(chat: ChatService = Depends(get_chat)):
    """What the UI should offer: the New group button, the All groups view."""
    return {"can_create_group": chat.can_create_groups(), "is_moderator": chat.is_moderator,
            # How long the sender may edit / delete their own message.
            "edit_window_s": int(EDIT_WINDOW.total_seconds()),
            "delete_window_s": int(DELETE_WINDOW.total_seconds())}


@router.get("/group-creators")
def list_group_creators(chat: ChatService = Depends(get_chat)):
    """Org admins (chat:moderate): people individually allowed to create groups."""
    return _run(chat.list_group_creators)


@router.put("/group-creators/{employee_id}")
def set_group_creator(employee_id: UUID, data: GroupCreatorUpdate, chat: ChatService = Depends(get_chat)):
    """Org admins (chat:moderate): allow or stop one employee creating groups."""
    return _run(chat.set_group_creator, employee_id, data.allowed)


@router.get("/all-groups")
def list_all_groups(chat: ChatService = Depends(get_chat)):
    """Org admins (chat:moderate): every group in the company."""
    return _run(chat.list_all_groups)


@router.get("/summary")
def summary(chat: ChatService = Depends(get_chat)):
    """Unread message count, for the sidebar badge."""
    return chat.unread_total()


@router.post("/groups", status_code=201)
def create_group(data: GroupCreate, chat: ChatService = Depends(get_chat)):
    return _run(chat.create_group, data.name, data.description, data.member_ids)


@router.get("/groups/{group_id}")
def get_group(group_id: UUID, chat: ChatService = Depends(get_chat)):
    return _run(chat.get_group, group_id)


@router.patch("/groups/{group_id}")
def update_group(group_id: UUID, data: GroupUpdate, chat: ChatService = Depends(get_chat)):
    return _run(chat.update_group, group_id, data.name, data.description)


@router.delete("/groups/{group_id}", status_code=204)
def delete_group(group_id: UUID, chat: ChatService = Depends(get_chat)):
    _run(chat.delete_group, group_id)


@router.post("/groups/{group_id}/leave", status_code=204)
def leave_group(group_id: UUID, chat: ChatService = Depends(get_chat)):
    _run(chat.leave, group_id)


# ── Members ───────────────────────────────────────────────
@router.patch("/groups/{group_id}/members/{employee_id}")
def set_member_role(group_id: UUID, employee_id: UUID, data: RoleUpdate,
                    chat: ChatService = Depends(get_chat)):
    return _run(chat.set_role, group_id, employee_id, data.role)


@router.delete("/groups/{group_id}/members/{employee_id}")
def remove_member(group_id: UUID, employee_id: UUID, chat: ChatService = Depends(get_chat)):
    return _run(chat.remove_member, group_id, employee_id)


@router.post("/groups/{group_id}/members")
def add_members(group_id: UUID, data: MembersAdd, chat: ChatService = Depends(get_chat)):
    """Group admins / org admins add colleagues directly; they're members at once."""
    return _run(chat.add_members, group_id, data.employee_ids)


# ── Messages ──────────────────────────────────────────────
@router.get("/groups/{group_id}/messages")
def list_messages(
    group_id: UUID,
    before: datetime | None = Query(default=None, description="Return messages older than this timestamp"),
    limit: int = Query(default=50, ge=1, le=100),
    chat: ChatService = Depends(get_chat),
):
    return _run(chat.messages, group_id, before, limit)


@router.post("/groups/{group_id}/messages", status_code=201)
def send_message(group_id: UUID, data: MessageCreate, chat: ChatService = Depends(get_chat)):
    return _run(chat.send, group_id, data.body, data.mention_ids, data.mention_everyone)


@router.patch("/groups/{group_id}/messages/{message_id}")
def edit_message(group_id: UUID, message_id: UUID, data: MessageEdit, chat: ChatService = Depends(get_chat)):
    """The sender edits their own text message (time-limited)."""
    return _run(chat.edit_message, group_id, message_id, data.body, data.mention_ids, data.mention_everyone)


@router.delete("/groups/{group_id}/messages/{message_id}")
def delete_message(group_id: UUID, message_id: UUID, chat: ChatService = Depends(get_chat)):
    """Delete for everyone: own message (time-limited), or any message for group/org admins."""
    return _run(chat.delete_message, group_id, message_id)


@router.post("/groups/{group_id}/read", status_code=204)
def mark_read(group_id: UUID, chat: ChatService = Depends(get_chat)):
    _run(chat.mark_read, group_id)


# ── WebSocket ─────────────────────────────────────────────
def _resolve_employee(token: str | None, expected_employee: UUID | None = None):
    """Same checks as get_current_user plus plan expiry. Returns
    (employee_id, company_id, is_moderator), or None when the socket must not stay open."""
    payload = decode_token(token) if token else None
    if not payload or payload.get("type") != "tenant" or not payload.get("sub"):
        return None
    db = SessionLocal()
    try:
        user = UserAccountRepository.get_by_id_global(db, UUID(payload["sub"]))
        if user is None or user.employee is None or user.employee.employment_status != "active":
            return None
        if expected_employee is not None and user.employee_id != expected_employee:
            return None
        try:
            _check_plan_not_expired(db, user.company_id)
        except HTTPException:
            return None
        return user.employee_id, user.company_id, chat_rights(user)["is_moderator"]
    except ValueError:
        return None
    finally:
        db.close()


@router.websocket("/ws")
async def chat_socket(ws: WebSocket):
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), timeout=AUTH_TIMEOUT_S)
    except (asyncio.TimeoutError, WebSocketDisconnect, ValueError, KeyError):
        await _close(ws, 4401)
        return

    token = first.get("token") if isinstance(first, dict) and first.get("type") == "auth" else None
    who = await run_in_threadpool(_resolve_employee, token)
    if who is None:
        await _close(ws, 4401)
        return

    employee_id, company_id, is_moderator = who
    hub.register(employee_id, ws, company_id, is_moderator)
    checked_at = time.monotonic()
    try:
        await ws.send_json({"type": "ready"})
        while True:
            msg = await asyncio.wait_for(ws.receive_json(), timeout=IDLE_TIMEOUT_S)
            if time.monotonic() - checked_at > RECHECK_EVERY_S:
                # Exited employees and expired plans lose the live feed too.
                now_who = await run_in_threadpool(_resolve_employee, token, employee_id)
                if now_who is None:
                    await _close(ws, 4401)
                    return
                if now_who != who:
                    # Moderator right granted or revoked: the client reconnects
                    # and is registered with the new rights.
                    await _close(ws, 1012)
                    return
                checked_at = time.monotonic()
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await ws.send_json({"type": "pong"})
    except (asyncio.TimeoutError, WebSocketDisconnect, ValueError, KeyError, RuntimeError):
        pass
    finally:
        hub.unregister(employee_id, ws, company_id, is_moderator)
        await _close(ws, 1000)


async def _close(ws: WebSocket, code: int) -> None:
    try:
        await ws.close(code=code)
    except RuntimeError:
        pass  # already closed
