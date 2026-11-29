"""Drop the group chat invite step: admins now add members directly.

Any invite rows (testing only so far) are discarded.

Revision ID: 049_drop_chat_invites
Revises: 048_employee_chat_creator
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "049_drop_chat_invites"
down_revision = "048_employee_chat_creator"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table("chat_invite")  # its indexes go with it


def downgrade() -> None:
    # Recreates the empty table as 046 made it; the discarded rows don't come back.
    op.create_table(
        "chat_invite",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", UUID(as_uuid=True),
                  sa.ForeignKey("company.id", ondelete="CASCADE"), nullable=False),
        sa.Column("conversation_id", UUID(as_uuid=True),
                  sa.ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False),
        sa.Column("invited_by_employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="SET NULL"), nullable=True),
        sa.Column("invitee_employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_invite_company_id", "chat_invite", ["company_id"])
    op.create_index("ix_chat_invite_conversation_id", "chat_invite", ["conversation_id"])
    op.create_index("ix_chat_invite_invitee_employee_id", "chat_invite", ["invitee_employee_id"])
    op.create_index("ix_chat_invite_status", "chat_invite", ["status"])
    op.create_index(
        "uq_chat_invite_pending", "chat_invite", ["conversation_id", "invitee_employee_id"],
        unique=True, postgresql_where=sa.text("status = 'pending'"),
    )
