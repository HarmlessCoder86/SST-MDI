from pydantic import BaseModel
from uuid import UUID
from datetime import datetime
from app.models.user import UserRole


class UserCreate(BaseModel):
    username: str
    password: str
    first_name: str
    last_name: str
    role: UserRole = UserRole.OPERATOR
    scope_type: str | None = None
    scope_id: UUID | None = None


class UserUpdate(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    role: UserRole | None = None
    is_active: bool | None = None
    scope_type: str | None = None
    scope_id: UUID | None = None
    password: str | None = None


class UserResponse(BaseModel):
    id: UUID
    username: str
    first_name: str
    last_name: str
    role: UserRole
    is_active: bool
    scope_type: str | None = None
    scope_id: UUID | None = None
    scope_name: str | None = None
    created_at: datetime
    archived_at: datetime | None = None

    model_config = {"from_attributes": True}


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse


class RefreshRequest(BaseModel):
    refresh_token: str
