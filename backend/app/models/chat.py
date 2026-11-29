"""Group chat models — text-only group conversations inside one tenant.

A conversation has a `type` so 1-on-1 chats can be added later without a
schema change; today only "group" is created. Group admins add people
directly (the earlier invite/accept step was dropped in migration 049).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, false
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

CONVERSATION_TYPES = ("group",)
MEMBER_ROLES = ("owner", "admin", "member")
MESSAGE_KINDS = ("text", "system")


def _company_fk():
    return mapped_column(
        UUID(as_uuid=True),
        ForeignKey("company.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )


class ChatConversation(Base, TimestampMixin):
    __tablename__ = "chat_conversation"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    company_id: Mapped[uuid.UUID] = _company_fk()
    type: Mapped[str] = mapped_column(String(20), nullable=False, default="group")
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_by_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("employee.id", ondelete="SET NULL"), nullable=True
    )
    # Bumped on every message so the group list sorts without a subquery.
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    members = relationship("ChatMember", back_populates="conversation", cascade="all, delete-orphan")


class ChatMember(Base):
    __tablename__ = "chat_member"
    __table_args__ = (
        UniqueConstraint("conversation_id", "employee_id", name="uq_chat_member_conversation_employee"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    company_id: Mapped[uuid.UUID] = _company_fk()
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False, index=True
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("employee.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="member")
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # Messages after this are unread for the member.
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    conversation = relationship("ChatConversation", back_populates="members")
    employee = relationship("Employee")


class ChatMessage(Base):
    __tablename__ = "chat_message"
    __table_args__ = (
        # History is read newest-first per conversation.
        Index("ix_chat_message_conversation_created", "conversation_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    company_id: Mapped[uuid.UUID] = _company_fk()
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False
    )
    sender_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("employee.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # "system" lines are the "X added Y" style events shown inline.
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="text")
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # @everyone: every member (except the sender) counts as mentioned.
    mentions_everyone: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    # Edited by the sender (body replaced; the earlier text goes to the audit log).
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Soft delete: the row and its body stay for HR records, but the API shows
    # "This message was deleted" in its place to everyone.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("employee.id", ondelete="SET NULL"), nullable=True
    )

    sender = relationship("Employee", foreign_keys=[sender_employee_id])
    mentions = relationship("ChatMention", cascade="all, delete-orphan", lazy="selectin")


class ChatMention(Base):
    """One @mention of one member in one message. The message body keeps the
    plain "@Name" text; this row is what notifications and the @ badge use, so
    a later rename doesn't break them."""
    __tablename__ = "chat_mention"
    __table_args__ = (
        UniqueConstraint("message_id", "employee_id", name="uq_chat_mention_message_employee"),
        # "Unread mentions of me in this group" lookups.
        Index("ix_chat_mention_employee_conversation", "employee_id", "conversation_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    company_id: Mapped[uuid.UUID] = _company_fk()
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chat_conversation.id", ondelete="CASCADE"), nullable=False
    )
    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chat_message.id", ondelete="CASCADE"), nullable=False, index=True
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("employee.id", ondelete="CASCADE"), nullable=False
    )
    employee = relationship("Employee", lazy="joined")
