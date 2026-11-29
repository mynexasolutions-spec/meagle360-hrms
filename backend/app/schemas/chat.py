"""Group chat request bodies. Lengths are enforced again in ChatService."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class GroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    member_ids: list[UUID] = Field(default_factory=list, max_length=255)


class GroupUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class MembersAdd(BaseModel):
    employee_ids: list[UUID] = Field(min_length=1, max_length=255)


class RoleUpdate(BaseModel):
    role: Literal["admin", "member"]


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    # Members tagged with @Name in the body; non-members are ignored.
    mention_ids: list[UUID] = Field(default_factory=list, max_length=256)
    mention_everyone: bool = False


class MessageEdit(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    mention_ids: list[UUID] = Field(default_factory=list, max_length=256)
    mention_everyone: bool = False


class GroupCreatorUpdate(BaseModel):
    allowed: bool
