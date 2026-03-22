from fastapi import APIRouter
from app.api.auth import router as auth_router
from app.api.users import router as users_router
from app.api.org import router as org_router
from app.api.kpi import router as kpi_router
from app.api.metrics import router as metrics_router
from app.api.changelog import router as changelog_router

api_router = APIRouter(prefix="/api")
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(org_router)
api_router.include_router(kpi_router)
api_router.include_router(metrics_router)
api_router.include_router(changelog_router)
