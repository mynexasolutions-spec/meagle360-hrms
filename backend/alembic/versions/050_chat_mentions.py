"""Group chat @mentions: per-person mention rows plus an @everyone flag.

Revision ID: 050_chat_mentions
Revises: 049_drop_chat_invites
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "050_chat_mentions"
down_revision = "049_drop_chat_invites"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "chat_message",
        sa.Column("mentions_everyone", sa.Boolean, nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "chat_mention",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", UUID(as_uuid=True),
                  sa.ForeignKey("company.id", ondelete="CASCADE"), nullable=False),
        sa.Column("conversation_id", UUID(as_uuid=True),
                  sa.ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False),
        sa.Column("message_id", UUID(as_uuid=True),
                  sa.ForeignKey("chat_message.id", ondelete="CASCADE"), nullable=False),
        sa.Column("employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="CASCADE"), nullable=False),
        sa.UniqueConstraint("message_id", "employee_id", name="uq_chat_mention_message_employee"),
    )
    op.create_index("ix_chat_mention_company_id", "chat_mention", ["company_id"])
    op.create_index("ix_chat_mention_message_id", "chat_mention", ["message_id"])
    op.create_index("ix_chat_mention_employee_conversation", "chat_mention", ["employee_id", "conversation_id"])


def downgrade() -> None:
    op.drop_table("chat_mention")
    op.drop_column("chat_message", "mentions_everyone")
