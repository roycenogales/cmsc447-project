from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Role = Literal["admin", "contributor", "viewer"]

# Letters, numbers, dots, dashes, and underscores
USERNAME_PATTERN = r"^[A-Za-z0-9._-]+$"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: Role
    office_id: int | None
    is_active: bool
    created_at: datetime


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=USERNAME_PATTERN)
    password: str = Field(min_length=6, max_length=128)
    role: Role
    # Required for contributors
    office_id: int | None = None


class UserUpdate(BaseModel):
    """Only the fields that are sent get changed. Send office_id: null to clear it."""

    role: Role | None = None
    office_id: int | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)


class LoginResponse(BaseModel):
    message: str
    username: str
    role: Role
    office_id: int | None
