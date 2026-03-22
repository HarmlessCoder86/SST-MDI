from uuid import UUID
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User, UserRole
from app.services.auth_service import decode_token

security = HTTPBearer()


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")
    result = await db.execute(select(User).where(User.id == UUID(user_id)))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return current_user


async def require_management(current_user: User = Depends(get_current_user)) -> User:
    """Require VP or Admin role."""
    if current_user.role not in (UserRole.ADMIN, UserRole.VP):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="VP or admin access required")
    return current_user


async def require_org_management(current_user: User = Depends(get_current_user)) -> User:
    """Require Admin, VP, or Director role for org structure management."""
    if current_user.role not in (UserRole.ADMIN, UserRole.VP, UserRole.DIRECTOR):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Management access required")
    return current_user


async def require_settings_access(current_user: User = Depends(get_current_user)) -> User:
    """Require Admin, Director, or Superintendent role for settings/metric management."""
    if current_user.role not in (UserRole.ADMIN, UserRole.VP, UserRole.DIRECTOR, UserRole.SUPERINTENDENT):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Settings access required")
    return current_user


async def require_changelog_access(current_user: User = Depends(get_current_user)) -> User:
    """Require Admin, VP, Director, or Superintendent role to view changelog."""
    if current_user.role not in (UserRole.ADMIN, UserRole.VP, UserRole.DIRECTOR, UserRole.SUPERINTENDENT):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient access for changelog")
    return current_user
