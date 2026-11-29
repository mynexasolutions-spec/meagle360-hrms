"""Per-employee grant to create group chats (set by an org admin).

Revision ID: 048_employee_chat_creator
Revises: 047_chat_admin_permissions
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa

revision = "048_employee_chat_creator"
down_revision = "047_chat_admin_permissions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "employee",
        sa.Column("can_create_chat_groups", sa.Boolean, nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("employee", "can_create_chat_groups")
