"""Group chat: conversations, members, invites, messages (text only).

Revision ID: 046_group_chat
Revises: 045_reset_ats_pipeline
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "046_group_chat"
down_revision = "045_reset_ats_pipeline"
branch_labels = None
depends_on = None


def _company_col():
    return sa.Column(
        "company_id", UUID(as_uuid=True),
        sa.ForeignKey("company.id", ondelete="CASCADE"), nullable=False,
    )


def upgrade() -> None:
    op.create_table(
        "chat_conversation",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        _company_col(),
        sa.Column("type", sa.String(20), nullable=False, server_default="group"),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("description", sa.String(500), nullable=True),
        sa.Column("created_by_employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="SET NULL"), nullable=True),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_conversation_company_id", "chat_conversation", ["company_id"])
    op.create_index("ix_chat_conversation_last_message_at", "chat_conversation", ["last_message_at"])

    op.create_table(
        "chat_member",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        _company_col(),
        sa.Column("conversation_id", UUID(as_uuid=True),
                  sa.ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False),
        sa.Column("employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(20), nullable=False, server_default="member"),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("conversation_id", "employee_id", name="uq_chat_member_conversation_employee"),
    )
    op.create_index("ix_chat_member_company_id", "chat_member", ["company_id"])
    op.create_index("ix_chat_member_conversation_id", "chat_member", ["conversation_id"])
    op.create_index("ix_chat_member_employee_id", "chat_member", ["employee_id"])

    op.create_table(
        "chat_invite",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        _company_col(),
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

    op.create_table(
        "chat_message",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        _company_col(),
        sa.Column("conversation_id", UUID(as_uuid=True),
                  sa.ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="SET NULL"), nullable=True),
        sa.Column("kind", sa.String(20), nullable=False, server_default="text"),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_message_company_id", "chat_message", ["company_id"])
    op.create_index("ix_chat_message_sender_employee_id", "chat_message", ["sender_employee_id"])
    op.create_index("ix_chat_message_conversation_created", "chat_message", ["conversation_id", "created_at"])


def downgrade() -> None:
    op.drop_table("chat_message")
    op.drop_table("chat_invite")
    op.drop_table("chat_member")
    op.drop_table("chat_conversation")
