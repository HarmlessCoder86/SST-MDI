from datetime import datetime
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User, UserRole, ROLE_SCOPE_MAP
from app.models.org import Organization, Region, Facility, Department, Cell
from app.schemas.user import UserCreate, UserUpdate, UserResponse
from app.services.auth_service import hash_password
from app.services.changelog_service import log_change
from app.dependencies import require_admin, get_current_user

router = APIRouter(prefix="/users", tags=["users"])

# Map scope_type to the ORM model for validation
SCOPE_MODELS = {
    "organization": Organization,
    "region": Region,
    "facility": Facility,
    "department": Department,
    "cell": Cell,
}


async def _resolve_scope_name(db: AsyncSession, scope_type: str | None, scope_id: UUID | None) -> str | None:
    """Look up the name of the scoped entity for display."""
    if not scope_type or not scope_id:
        return None
    model = SCOPE_MODELS.get(scope_type)
    if not model:
        return None
    result = await db.execute(select(model.name).where(model.id == scope_id))
    return result.scalar_one_or_none()


def _validate_scope(role: UserRole, scope_type: str | None, scope_id: UUID | None):
    """Validate that the scope matches the role."""
    expected = ROLE_SCOPE_MAP.get(role)
    if expected is None:
        # Admin — no scope needed
        if scope_type or scope_id:
            raise HTTPException(status_code=400, detail="Admin role should not have a scope")
        return
    if scope_type != expected:
        raise HTTPException(
            status_code=400,
            detail=f"Role '{role.value}' requires scope_type='{expected}', got '{scope_type}'"
        )
    if not scope_id:
        raise HTTPException(status_code=400, detail=f"scope_id is required for role '{role.value}'")


async def _validate_scope_exists(db: AsyncSession, scope_type: str | None, scope_id: UUID | None):
    """Verify the scope entity actually exists in the database."""
    if not scope_type or not scope_id:
        return
    model = SCOPE_MODELS.get(scope_type)
    if not model:
        raise HTTPException(status_code=400, detail=f"Unknown scope_type: {scope_type}")
    result = await db.execute(select(model.id).where(model.id == scope_id))
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"{scope_type} with id {scope_id} not found")


async def _enrich_user_response(db: AsyncSession, user: User) -> UserResponse:
    """Build a UserResponse with scope_name resolved."""
    resp = UserResponse.model_validate(user)
    resp.scope_name = await _resolve_scope_name(db, user.scope_type, user.scope_id)
    return resp


@router.get("", response_model=list[UserResponse])
async def list_users(
    skip: int = 0,
    limit: int = 50,
    role: UserRole | None = None,
    is_active: bool | None = None,
    include_archived: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_admin),
):
    q = select(User).order_by(User.created_at.desc())
    if role:
        q = q.where(User.role == role)
    if is_active is not None:
        q = q.where(User.is_active == is_active)
    if not include_archived:
        q = q.where(User.archived_at.is_(None))
    q = q.offset(skip).limit(limit)
    result = await db.execute(q)
    users = result.scalars().all()
    return [await _enrich_user_response(db, u) for u in users]


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    body: UserCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    existing = await db.execute(select(User).where(User.username == body.username))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Username already taken")

    _validate_scope(body.role, body.scope_type, body.scope_id)
    await _validate_scope_exists(db, body.scope_type, body.scope_id)

    user = User(
        username=body.username,
        hashed_password=hash_password(body.password),
        first_name=body.first_name,
        last_name=body.last_name,
        role=body.role,
        scope_type=body.scope_type,
        scope_id=body.scope_id,
    )
    db.add(user)
    await db.flush()

    await log_change(db, current_user.id, "created", "user", user.id,
                     f"{user.first_name} {user.last_name}",
                     {"role": body.role.value, "username": body.username})

    return await _enrich_user_response(db, user)


@router.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_admin),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return await _enrich_user_response(db, user)


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: UUID,
    body: UserUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    updates = body.model_dump(exclude_unset=True)

    # Track changes for changelog
    changes = {}

    # Handle password change
    if "password" in updates:
        pw = updates.pop("password")
        if pw:
            user.hashed_password = hash_password(pw)
            changes["password"] = "changed"

    # If role or scope is changing, validate the combination
    new_role = updates.get("role", user.role)
    new_scope_type = updates.get("scope_type", user.scope_type)
    new_scope_id = updates.get("scope_id", user.scope_id)
    if "role" in updates or "scope_type" in updates or "scope_id" in updates:
        _validate_scope(new_role, new_scope_type, new_scope_id)
        await _validate_scope_exists(db, new_scope_type, new_scope_id)

    for field, value in updates.items():
        old_val = getattr(user, field, None)
        if old_val != value:
            changes[field] = {"old": str(old_val) if old_val is not None else None,
                              "new": str(value) if value is not None else None}
        setattr(user, field, value)

    await db.flush()

    if changes:
        await log_change(db, current_user.id, "updated", "user", user.id,
                         f"{user.first_name} {user.last_name}", changes)

    return await _enrich_user_response(db, user)


@router.delete("/{user_id}", response_model=UserResponse)
async def archive_user(
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Archive a user (soft delete). Sets archived_at timestamp."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot archive yourself")
    if user.archived_at:
        raise HTTPException(status_code=400, detail="User is already archived")

    user.archived_at = datetime.utcnow()
    user.is_active = False
    await db.flush()

    await log_change(db, current_user.id, "archived", "user", user.id,
                     f"{user.first_name} {user.last_name}")

    return await _enrich_user_response(db, user)


@router.post("/{user_id}/restore", response_model=UserResponse)
async def restore_user(
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Restore an archived user."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.archived_at:
        raise HTTPException(status_code=400, detail="User is not archived")

    user.archived_at = None
    user.is_active = True
    await db.flush()

    await log_change(db, current_user.id, "restored", "user", user.id,
                     f"{user.first_name} {user.last_name}")

    return await _enrich_user_response(db, user)
