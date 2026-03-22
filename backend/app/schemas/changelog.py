from pydantic import BaseModel
from uuid import UUID
from datetime import datetime


class ChangeLogResponse(BaseModel):
    id: UUID
    timestamp: datetime
    user_id: UUID
    user_name: str
    action: str
    entity_type: str
    entity_id: UUID
    entity_name: str
    details: dict | None = None

    model_config = {"from_attributes": True}


class ChangeLogListResponse(BaseModel):
    items: list[ChangeLogResponse]
    total: int
