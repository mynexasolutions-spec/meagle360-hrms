"""Group chat: direct add, admin rules, tenant isolation, history, org admin rights, live push."""

import uuid
from datetime import date
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Base
from app.models.audit_log import AuditLog
from app.models.employee import Employee
from app.models.notification import Notification
from app.routes import chat as chat_routes
from app.services import chat_service
from app.services.chat_service import PERM_CREATE_GROUP, PERM_MODERATE

TABLES = ["employee", "notification", "audit_log", "chat_conversation", "chat_member", "chat_message", "chat_mention"]
URL = "/api/chat"


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(chat_service, "_sent_at", chat_service.defaultdict(chat_service.deque))
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine, tables=[Base.metadata.tables[t] for t in TABLES])
    db = sessionmaker(bind=engine)()
    company, other_company = uuid.uuid4(), uuid.uuid4()
    ids = {}
    for name, comp in (("asha", company), ("bilal", company), ("chen", company), ("dev", company),
                       ("mona", company), ("eve", other_company)):
        ids[name] = uuid.uuid4()
        db.add(Employee(id=ids[name], company_id=comp, full_name=name.title(), employee_code=name,
                        employment_type="full_time", date_of_hire=date(2026, 1, 1),
                        employment_status="active"))
    db.commit()

    # asha may create groups; mona is the org moderator (Admin role); the rest are plain employees.
    perms = {"asha": {PERM_CREATE_GROUP: True},
             "mona": {PERM_CREATE_GROUP: True, PERM_MODERATE: True},
             "eve": {PERM_CREATE_GROUP: True, PERM_MODERATE: True}}

    def client(name):
        emp = db.get(Employee, ids[name])
        user = SimpleNamespace(employee_id=emp.id, company_id=emp.company_id,
                               merged_permissions=perms.get(name, {}))
        a = FastAPI()
        a.include_router(chat_routes.router)
        a.dependency_overrides = {get_db: lambda: db, get_current_user: lambda: user}
        return TestClient(a)

    yield SimpleNamespace(db=db, ids=ids, company=company,
                          **{n: client(n) for n in ids})
    db.close()


def make_group(env, members=("bilal",), name="Team Rocket"):
    res = env.asha.post(f"{URL}/groups", json={"name": name, "member_ids": [str(env.ids[n]) for n in members]})
    assert res.status_code == 201, res.text
    return res.json()


def add(env, client, gid, *names):
    return client.post(f"{URL}/groups/{gid}/members", json={"employee_ids": [str(env.ids[n]) for n in names]})


# ── Direct add ────────────────────────────────────────────
def test_people_picked_at_creation_are_members_right_away(env):
    group = make_group(env, members=("bilal", "chen"))
    assert group["my_role"] == "owner"
    assert {m["full_name"]: m["role"] for m in group["members"]} == {"Asha": "owner", "Bilal": "member", "Chen": "member"}
    assert "pending_invites" not in group

    # Bilal sees it, can read and post without accepting anything.
    assert [g["name"] for g in env.bilal.get(f"{URL}/groups").json()] == ["Team Rocket"]
    assert env.bilal.post(f"{URL}/groups/{group['id']}/messages", json={"body": "hi"}).status_code == 201
    notif = env.db.query(Notification).filter_by(recipient_employee_id=env.ids["bilal"]).one()
    assert notif.type == "chat_added" and notif.link == "/chat" and "Team Rocket" in notif.message
    # Outsiders still can't.
    assert env.dev.get(f"{URL}/groups/{group['id']}").status_code == 404


def test_adding_later_announces_and_skips_existing_members(env):
    gid = make_group(env)["id"]
    res = add(env, env.asha, gid, "bilal", "chen", "dev")
    assert res.status_code == 200, res.text
    assert res.json()["added"] == 2  # bilal was already in
    texts = [m["body"] for m in env.chen.get(f"{URL}/groups/{gid}/messages").json()["messages"]]
    assert texts[-1] == "Asha added Chen, Dev"
    assert add(env, env.asha, gid, "chen").json()["added"] == 0


def test_only_admins_add_and_admin_can_be_granted(env):
    group = make_group(env, members=("bilal", "chen"))
    gid = group["id"]

    assert add(env, env.bilal, gid, "dev").status_code == 403
    res = env.asha.patch(f"{URL}/groups/{gid}/members/{env.ids['bilal']}", json={"role": "admin"})
    assert res.status_code == 200, res.text
    assert add(env, env.bilal, gid, "dev").json()["added"] == 1

    # An admin can't demote or remove the owner.
    assert env.bilal.patch(f"{URL}/groups/{gid}/members/{env.ids['asha']}",
                           json={"role": "member"}).status_code == 403
    assert env.bilal.delete(f"{URL}/groups/{gid}/members/{env.ids['asha']}").status_code == 403
    # A member can't remove anyone.
    assert env.chen.delete(f"{URL}/groups/{gid}/members/{env.ids['bilal']}").status_code == 403

    assert env.bilal.delete(f"{URL}/groups/{gid}/members/{env.ids['chen']}").status_code == 200
    assert env.chen.get(f"{URL}/groups/{gid}").status_code == 404


def test_removed_person_can_be_added_back(env):
    gid = make_group(env)["id"]
    env.asha.delete(f"{URL}/groups/{gid}/members/{env.ids['bilal']}")
    assert add(env, env.asha, gid, "bilal").json()["added"] == 1
    assert env.bilal.get(f"{URL}/groups/{gid}").status_code == 200


def test_other_company_cannot_be_added_or_see_the_group(env):
    group = make_group(env, members=())
    assert add(env, env.asha, group["id"], "eve").status_code == 400
    assert env.asha.post(f"{URL}/groups", json={"name": "X", "member_ids": [str(env.ids["eve"])]}).status_code == 400
    # Not even a moderator of another company.
    assert env.eve.get(f"{URL}/groups/{group['id']}").status_code == 404
    assert env.eve.get(f"{URL}/groups").json() == []
    assert env.eve.get(f"{URL}/all-groups").json() == []


def test_exited_employee_cannot_be_added(env):
    gid = make_group(env, members=())["id"]
    env.db.get(Employee, env.ids["dev"]).employment_status = "inactive"
    env.db.commit()
    assert add(env, env.asha, gid, "dev").status_code == 400


# ── History & unread ──────────────────────────────────────
def test_new_member_sees_messages_from_join_only_and_unread_counts(env):
    gid = make_group(env, members=())["id"]
    env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "before bilal joined"})
    add(env, env.asha, gid, "bilal")
    env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "  welcome!  "})

    msgs = env.bilal.get(f"{URL}/groups/{gid}/messages").json()["messages"]
    texts = [m["body"] for m in msgs]
    assert "before bilal joined" not in texts
    assert texts[-1] == "welcome!"  # trimmed
    assert msgs[-1]["sender_name"] == "Asha"

    listed = env.bilal.get(f"{URL}/groups").json()
    assert listed[0]["unread_count"] == 1
    assert listed[0]["last_message"]["body"] == "welcome!"
    assert env.bilal.get(f"{URL}/summary").json() == {"unread_messages": 1}
    env.bilal.post(f"{URL}/groups/{gid}/read")
    assert env.bilal.get(f"{URL}/groups").json()[0]["unread_count"] == 0
    # Own messages never count as unread.
    assert env.asha.get(f"{URL}/groups").json()[0]["unread_count"] == 0


def test_history_pages_backwards(env):
    gid = make_group(env, members=())["id"]
    for i in range(5):
        env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": f"m{i}"})
    page = env.asha.get(f"{URL}/groups/{gid}/messages", params={"limit": 3}).json()
    assert [m["body"] for m in page["messages"]] == ["m2", "m3", "m4"] and page["has_more"]
    older = env.asha.get(f"{URL}/groups/{gid}/messages",
                         params={"limit": 3, "before": page["messages"][0]["created_at"]}).json()
    assert [m["body"] for m in older["messages"] if m["kind"] == "text"] == ["m0", "m1"]
    assert not older["has_more"]


# ── Leaving & ownership ───────────────────────────────────
def test_owner_leaving_hands_over_ownership(env):
    gid = make_group(env, members=("bilal", "chen"))["id"]
    env.asha.patch(f"{URL}/groups/{gid}/members/{env.ids['chen']}", json={"role": "admin"})

    assert env.asha.post(f"{URL}/groups/{gid}/leave").status_code == 204
    roles = {m["full_name"]: m["role"] for m in env.bilal.get(f"{URL}/groups/{gid}").json()["members"]}
    assert roles == {"Bilal": "member", "Chen": "owner"}  # the admin wins over the older member


def test_group_whose_admins_exited_gets_a_new_admin(env):
    group = make_group(env)
    env.db.get(Employee, env.ids["asha"]).employment_status = "inactive"
    env.db.commit()
    detail = env.bilal.get(f"{URL}/groups/{group['id']}").json()
    assert [(m["full_name"], m["role"]) for m in detail["members"]] == [("Bilal", "admin")]


def test_last_member_leaving_deletes_the_group(env):
    gid = make_group(env, members=())["id"]
    env.asha.post(f"{URL}/groups/{gid}/leave")
    assert env.asha.get(f"{URL}/groups").json() == []


def test_message_validation_and_rate_limit(env):
    gid = make_group(env, members=())["id"]
    assert env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "   "}).status_code == 400
    assert env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "x" * 2001}).status_code == 422
    codes = [env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "spam"}).status_code
             for _ in range(chat_service._RATE_MAX + 1)]
    assert codes[-1] == 429 and codes.count(201) == chat_service._RATE_MAX


# ── @mentions ─────────────────────────────────────────────
def send(env, client, gid, body, *names, everyone=False):
    return client.post(f"{URL}/groups/{gid}/messages", json={
        "body": body, "mention_ids": [str(env.ids[n]) for n in names], "mention_everyone": everyone})


def mention_notifs(env, name):
    return env.db.query(Notification).filter_by(recipient_employee_id=env.ids[name], type="chat_mention").all()


def test_mention_notifies_and_badges_only_the_tagged_member(env):
    gid = make_group(env, members=("bilal", "chen"))["id"]
    res = send(env, env.asha, gid, "@Bilal please check", "bilal")
    assert res.status_code == 201, res.text
    msg = res.json()
    assert msg["mentions"] == [{"id": str(env.ids["bilal"]), "name": "Bilal"}]
    assert msg["mentions_everyone"] is False

    [n] = mention_notifs(env, "bilal")
    assert n.title == "Asha mentioned you in Team Rocket" and n.message == "@Bilal please check"
    assert mention_notifs(env, "chen") == []

    assert env.bilal.get(f"{URL}/groups").json()[0]["unread_mentions"] == 1
    assert env.chen.get(f"{URL}/groups").json()[0]["unread_mentions"] == 0
    env.bilal.post(f"{URL}/groups/{gid}/read")
    assert env.bilal.get(f"{URL}/groups").json()[0]["unread_mentions"] == 0
    # History carries the mentions too.
    last = env.chen.get(f"{URL}/groups/{gid}/messages").json()["messages"][-1]
    assert [m["name"] for m in last["mentions"]] == ["Bilal"]


def test_everyone_mentions_all_members_but_the_sender(env):
    gid = make_group(env, members=("bilal", "chen"))["id"]
    # Any member can use @everyone, not only admins.
    res = send(env, env.chen, gid, "@everyone standup in 5", everyone=True)
    assert res.status_code == 201 and res.json()["mentions_everyone"] is True
    assert len(mention_notifs(env, "asha")) == 1 and len(mention_notifs(env, "bilal")) == 1
    assert mention_notifs(env, "chen") == []
    assert mention_notifs(env, "asha")[0].title == "Chen mentioned everyone in Team Rocket"
    assert env.asha.get(f"{URL}/groups").json()[0]["unread_mentions"] == 1
    assert env.chen.get(f"{URL}/groups").json()[0]["unread_mentions"] == 0


def test_non_members_and_self_cannot_be_mentioned(env):
    gid = make_group(env, members=("bilal",))["id"]
    res = send(env, env.asha, gid, "@Dev @Eve @Asha hi", "dev", "eve", "asha")
    assert res.status_code == 201
    assert res.json()["mentions"] == []
    assert mention_notifs(env, "dev") == [] and mention_notifs(env, "eve") == [] and mention_notifs(env, "asha") == []


def test_mentioning_someone_twice_counts_once(env):
    gid = make_group(env, members=("bilal",))["id"]
    res = send(env, env.asha, gid, "@Bilal @Bilal", "bilal", "bilal")
    assert len(res.json()["mentions"]) == 1 and len(mention_notifs(env, "bilal")) == 1


# ── Org-level rights ──────────────────────────────────────
def test_only_permitted_roles_create_groups(env):
    assert env.bilal.post(f"{URL}/groups", json={"name": "Nope"}).status_code == 403
    assert env.bilal.get(f"{URL}/me").json() == {"can_create_group": False, "is_moderator": False, "edit_window_s": 900, "delete_window_s": 3600}
    assert env.mona.get(f"{URL}/me").json() == {"can_create_group": True, "is_moderator": True, "edit_window_s": 900, "delete_window_s": 3600}
    assert env.bilal.get(f"{URL}/all-groups").status_code == 403


def test_moderator_sees_every_group_and_full_history_but_cannot_post(env):
    gid = make_group(env)["id"]
    env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "private-ish"})

    listed = env.mona.get(f"{URL}/all-groups").json()
    assert [(g["name"], g["is_member"]) for g in listed] == [("Team Rocket", False)]
    assert listed[0]["last_message"]["body"] == "private-ish"
    assert env.mona.get(f"{URL}/groups").json() == []  # not her own groups

    detail = env.mona.get(f"{URL}/groups/{gid}").json()
    assert detail["is_member"] is False and detail["can_manage"] and detail["can_delete"]
    bodies = [m["body"] for m in env.mona.get(f"{URL}/groups/{gid}/messages").json()["messages"]]
    assert "private-ish" in bodies

    assert env.mona.post(f"{URL}/groups/{gid}/messages", json={"body": "hi"}).status_code == 404
    # Plain employees still can't peek.
    assert env.chen.get(f"{URL}/groups/{gid}/messages").status_code == 404


def test_moderator_can_manage_and_delete_any_group(env):
    gid = make_group(env, members=("bilal", "chen"))["id"]

    assert add(env, env.mona, gid, "dev").json()["added"] == 1
    assert env.mona.patch(f"{URL}/groups/{gid}/members/{env.ids['chen']}", json={"role": "admin"}).status_code == 200
    # Removing the owner hands ownership to the admin.
    res = env.mona.delete(f"{URL}/groups/{gid}/members/{env.ids['asha']}")
    assert res.status_code == 200, res.text
    roles = {m["full_name"]: m["role"] for m in res.json()["members"]}
    assert roles == {"Bilal": "member", "Chen": "owner", "Dev": "member"}
    assert env.asha.get(f"{URL}/groups/{gid}").status_code == 404

    # A plain member can't delete; the moderator can.
    assert env.bilal.delete(f"{URL}/groups/{gid}").status_code == 403
    assert env.mona.delete(f"{URL}/groups/{gid}").status_code == 204
    assert env.chen.get(f"{URL}/groups").json() == []


def test_org_admin_can_let_one_employee_create_groups(env):
    url = f"{URL}/group-creators/{env.ids['bilal']}"
    assert env.bilal.post(f"{URL}/groups", json={"name": "Mine"}).status_code == 403
    # Only moderators may grant, not group creators or the person themself.
    assert env.asha.put(url, json={"allowed": True}).status_code == 403
    assert env.bilal.put(url, json={"allowed": True}).status_code == 403

    res = env.mona.put(url, json={"allowed": True})
    assert res.json() == {"employee_id": str(env.ids["bilal"]), "can_create_chat_groups": True}
    assert env.bilal.get(f"{URL}/me").json()["can_create_group"] is True
    gid = env.bilal.post(f"{URL}/groups", json={"name": "Mine"}).json()["id"]
    assert env.db.query(Notification).filter_by(recipient_employee_id=env.ids["bilal"],
                                                type="chat_creator_granted").count() == 1

    env.mona.put(url, json={"allowed": False})
    assert env.bilal.post(f"{URL}/groups", json={"name": "Another"}).status_code == 403
    # The group made earlier keeps working.
    assert env.bilal.post(f"{URL}/groups/{gid}/messages", json={"body": "still here"}).status_code == 201

    actions = [a.action for a in env.db.query(AuditLog).order_by(AuditLog.created_at)]
    assert actions == ["chat_creator_granted", "chat_creator_revoked"]
    # Granting the same value again adds no noise.
    env.mona.put(url, json={"allowed": False})
    assert env.db.query(AuditLog).count() == 2


def test_org_admin_sees_who_was_allowed_to_create_groups(env):
    assert env.asha.get(f"{URL}/group-creators").status_code == 403
    assert env.mona.get(f"{URL}/group-creators").json() == []
    for name in ("dev", "bilal"):
        env.mona.put(f"{URL}/group-creators/{env.ids[name]}", json={"allowed": True})
    assert [p["full_name"] for p in env.mona.get(f"{URL}/group-creators").json()] == ["Bilal", "Dev"]
    # Exited people drop off the list.
    env.db.get(Employee, env.ids["dev"]).employment_status = "inactive"
    env.db.commit()
    assert [p["full_name"] for p in env.mona.get(f"{URL}/group-creators").json()] == ["Bilal"]


def test_cannot_grant_to_another_companys_employee(env):
    res = env.mona.put(f"{URL}/group-creators/{env.ids['eve']}", json={"allowed": True})
    assert res.status_code == 404


# ── Live socket ───────────────────────────────────────────
def test_socket_needs_auth_then_receives_messages(env, monkeypatch):
    monkeypatch.setattr(chat_routes, "_resolve_employee",
                        lambda token, expected=None: (env.ids["bilal"], env.company, False) if token == "good" else None)
    gid = make_group(env)["id"]

    with env.bilal.websocket_connect(f"{URL}/ws") as ws:
        ws.send_json({"type": "auth", "token": "bad"})
        with pytest.raises(Exception):
            ws.receive_json()

    with env.bilal.websocket_connect(f"{URL}/ws") as ws:
        ws.send_json({"type": "auth", "token": "good"})
        assert ws.receive_json() == {"type": "ready"}
        env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "live hello"})
        event = ws.receive_json()
        assert event["type"] == "message" and event["message"]["body"] == "live hello"
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


def test_added_person_is_told_live(env, monkeypatch):
    monkeypatch.setattr(chat_routes, "_resolve_employee",
                        lambda token, expected=None: (env.ids["chen"], env.company, False))
    gid = make_group(env, members=())["id"]
    with env.chen.websocket_connect(f"{URL}/ws") as ws:
        ws.send_json({"type": "auth", "token": "x"})
        assert ws.receive_json() == {"type": "ready"}
        add(env, env.asha, gid, "chen")
        events = [ws.receive_json(), ws.receive_json()]
        assert {e["type"] for e in events} >= {"group_added"}
        assert any(e["type"] == "message" and e["message"]["body"] == "Asha added Chen" for e in events)


def test_moderator_socket_gets_messages_of_groups_she_is_not_in(env, monkeypatch):
    monkeypatch.setattr(chat_routes, "_resolve_employee",
                        lambda token, expected=None: (env.ids["mona"], env.company, True))
    gid = make_group(env, members=())["id"]
    with env.mona.websocket_connect(f"{URL}/ws") as ws:
        ws.send_json({"type": "auth", "token": "x"})
        assert ws.receive_json() == {"type": "ready"}
        env.asha.post(f"{URL}/groups/{gid}/messages", json={"body": "seen by mod"})
        event = ws.receive_json()
        assert event["type"] == "message" and event["message"]["body"] == "seen by mod"
    assert chat_routes.hub.moderators(env.company) == []  # cleaned up on disconnect


# ── Edit / delete for everyone ────────────────────────────
def post(env, client, gid, body):
    res = client.post(f"{URL}/groups/{gid}/messages", json={"body": body})
    assert res.status_code == 201, res.text
    return res.json()


def age_message(env, mid, **delta):
    """Pretend a message was sent this long ago."""
    from datetime import timedelta
    from app.models.chat import ChatMessage
    msg = env.db.get(ChatMessage, uuid.UUID(mid))
    msg.created_at = msg.created_at - timedelta(**delta)
    env.db.commit()


def test_sender_deletes_for_everyone_but_text_stays_for_hr(env):
    from app.models.chat import ChatMessage
    gid = make_group(env)["id"]
    m = post(env, env.bilal, gid, "oops, salary is 12L")

    res = env.bilal.delete(f"{URL}/groups/{gid}/messages/{m['id']}")
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["deleted"] and out["body"] == "" and not out["deleted_by_admin"]

    seen = env.asha.get(f"{URL}/groups/{gid}/messages").json()["messages"][-1]
    assert seen["deleted"] and seen["body"] == ""
    # Soft delete: the row keeps the text, and the audit log records it.
    assert env.db.get(ChatMessage, uuid.UUID(m["id"])).body == "oops, salary is 12L"
    log = env.db.query(AuditLog).filter(AuditLog.action == "chat_message_deleted").one()
    assert log.details["old_body"] == "oops, salary is 12L"


def test_only_sender_or_admins_can_delete(env):
    gid = make_group(env, members=("bilal", "chen"))["id"]
    m = post(env, env.bilal, gid, "hello")
    assert env.chen.delete(f"{URL}/groups/{gid}/messages/{m['id']}").status_code == 403
    # Asha owns the group: moderation, shown as removed by an admin.
    res = env.asha.delete(f"{URL}/groups/{gid}/messages/{m['id']}")
    assert res.status_code == 200 and res.json()["deleted_by_admin"]


def test_delete_window_for_sender_but_not_for_moderator(env):
    gid = make_group(env)["id"]
    m = post(env, env.bilal, gid, "old news")
    age_message(env, m["id"], hours=2)
    assert env.bilal.delete(f"{URL}/groups/{gid}/messages/{m['id']}").status_code == 403
    # Mona is an org moderator, not a member.
    assert env.mona.delete(f"{URL}/groups/{gid}/messages/{m['id']}").status_code == 200


def test_system_messages_cannot_be_deleted(env):
    gid = make_group(env)["id"]
    system = env.asha.get(f"{URL}/groups/{gid}/messages").json()["messages"][0]
    assert system["kind"] == "system"
    assert env.asha.delete(f"{URL}/groups/{gid}/messages/{system['id']}").status_code == 403


def test_deleted_message_no_longer_counts_as_unread(env):
    gid = make_group(env)["id"]
    m = post(env, env.asha, gid, "ping")
    assert env.bilal.get(f"{URL}/summary").json() == {"unread_messages": 1}
    env.asha.delete(f"{URL}/groups/{gid}/messages/{m['id']}")
    assert env.bilal.get(f"{URL}/summary").json() == {"unread_messages": 0}


def test_sender_edits_within_window(env):
    gid = make_group(env, members=("bilal", "chen"))["id"]
    m = post(env, env.bilal, gid, "meeting at 3")

    res = env.bilal.patch(f"{URL}/groups/{gid}/messages/{m['id']}",
                          json={"body": "meeting at 4 @Chen", "mention_ids": [str(env.ids["chen"])]})
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["body"] == "meeting at 4 @Chen" and out["edited_at"]
    assert [x["id"] for x in out["mentions"]] == [str(env.ids["chen"])]
    log = env.db.query(AuditLog).filter(AuditLog.action == "chat_message_edited").one()
    assert log.details["old_body"] == "meeting at 3"

    # Not someone else's message, and not after the window.
    assert env.chen.patch(f"{URL}/groups/{gid}/messages/{m['id']}", json={"body": "x"}).status_code == 403
    age_message(env, m["id"], minutes=20)
    assert env.bilal.patch(f"{URL}/groups/{gid}/messages/{m['id']}", json={"body": "y"}).status_code == 403


def test_deleted_message_cannot_be_edited(env):
    gid = make_group(env)["id"]
    m = post(env, env.bilal, gid, "hi")
    env.bilal.delete(f"{URL}/groups/{gid}/messages/{m['id']}")
    assert env.bilal.patch(f"{URL}/groups/{gid}/messages/{m['id']}", json={"body": "hey"}).status_code == 400


def test_delete_is_pushed_live(env, monkeypatch):
    monkeypatch.setattr(chat_routes, "_resolve_employee",
                        lambda token, expected=None: (env.ids["bilal"], env.company, False))
    gid = make_group(env)["id"]
    m = post(env, env.asha, gid, "to be removed")
    with env.bilal.websocket_connect(f"{URL}/ws") as ws:
        ws.send_json({"type": "auth", "token": "x"})
        assert ws.receive_json() == {"type": "ready"}
        env.asha.delete(f"{URL}/groups/{gid}/messages/{m['id']}")
        event = ws.receive_json()
        assert event["type"] == "message_updated" and event["message"]["deleted"]
        assert event["message"]["body"] == ""
