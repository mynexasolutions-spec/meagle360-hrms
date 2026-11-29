"""Grant the group chat permissions to every company's Admin role.

chat:create_group — only these roles may create groups.
chat:moderate     — org-level view of all groups and their messages, plus
                    group-admin powers in any group.

Revision ID: 047_chat_admin_permissions
Revises: 046_group_chat
Create Date: 2026-11-29
"""

import json

from alembic import op
import sqlalchemy as sa

revision = "047_chat_admin_permissions"
down_revision = "046_group_chat"
branch_labels = None
depends_on = None

PERMS = ("chat:create_group", "chat:moderate")


def _update(grant: bool) -> None:
    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, permissions FROM role WHERE name = 'Admin'")).fetchall()
    for role_id, perms in rows:
        if isinstance(perms, str):
            perms = json.loads(perms or "{}")
        perms = dict(perms or {})
        for p in PERMS:
            if grant:
                perms[p] = True
            else:
                perms.pop(p, None)
        bind.execute(
            sa.text("UPDATE role SET permissions = :perms, updated_at = NOW() WHERE id = :id"),
            {"perms": json.dumps(perms), "id": str(role_id)},
        )


def upgrade() -> None:
    _update(grant=True)


def downgrade() -> None:
    _update(grant=False)
