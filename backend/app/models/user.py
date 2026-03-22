import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base
import enum


class UserRole(str, enum.Enum):
    ADMIN = "admin"
    VP = "vp"
    DIRECTOR = "director"
    SUPERINTENDENT = "superintendent"
    MANAGER = "manager"
    SUPERVISOR = "supervisor"
    OPERATOR = "operator"


# Role-to-scope mapping for validation
ROLE_SCOPE_MAP = {
    UserRole.ADMIN: None,
    UserRole.VP: "organization",
    UserRole.DIRECTOR: "region",
    UserRole.SUPERINTENDENT: "facility",
    UserRole.MANAGER: "department",
    UserRole.SUPERVISOR: "cell",
    UserRole.OPERATOR: "cell",
}


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), nullable=False)
    role: Mapped[UserRole] = mapped_column(SAEnum(UserRole), nullable=False, default=UserRole.OPERATOR)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Polymorphic scope assignment
    scope_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    scope_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    # Soft delete
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, default=None)
