from typing import Annotated

from fastapi import APIRouter, Depends, Query

from backend.core.database import SessionDep
from backend.features.activity import service
from backend.features.activity.schemas import ActivityPage
from backend.features.auth.dependencies import administrator

router = APIRouter(prefix="/activity", tags=["activity"], dependencies=[Depends(administrator)])


@router.get("", response_model=ActivityPage)
def list_activity(
    session: SessionDep,
    search: Annotated[str, Query(max_length=100)] = "",
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 25,
):
    return service.list_activity(session, search, page, size)
