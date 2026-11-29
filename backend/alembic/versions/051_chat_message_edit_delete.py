"""Group chat: edit and delete-for-everyone (soft delete) on messages.

Revision ID: 051_chat_message_edit_delete
Revises: 050_chat_mentions
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "051_chat_message_edit_delete"
down_revision = "050_chat_mentions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("chat_message", sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("chat_message", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "chat_message",
        sa.Column("deleted_by_employee_id", UUID(as_uuid=True),
                  sa.ForeignKey("employee.id", ondelete="SET NULL",
                                name="fk_chat_message_deleted_by_employee"),
                  nullable=True),
    )


def downgrade() -> None:
    op.drop_constraint("fk_chat_message_deleted_by_employee", "chat_message", type_="foreignkey")
    op.drop_column("chat_message", "deleted_by_employee_id")
    op.drop_column("chat_message", "deleted_at")
    op.drop_column("chat_message", "edited_at")
