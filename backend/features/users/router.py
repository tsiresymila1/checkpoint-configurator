from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from backend.core.database import SessionDep, SettingsDep
from backend.features.auth.dependencies import administrator
from backend.features.users import service
from backend.features.users.schemas import UserCreate, UserRead, UserUpdate

router = APIRouter(
    prefix="/users", tags=["users"], dependencies=[Depends(administrator)]
)


@router.get("", response_model=list[UserRead])
def list_users(session: SessionDep):
    return service.list_users(session)


@router.post("", response_model=UserRead)
def create(payload: UserCreate, session: SessionDep):
    return service.create(session, payload)


@router.patch("/{user_id}", response_model=UserRead)
def update(user_id: str, payload: UserUpdate, session: SessionDep):
    return service.update_user(session, user_id, payload)


class DeleteUsers(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=100)


@router.post("/bulk-delete", status_code=204)
def delete_many(payload: DeleteUsers, session: SessionDep, settings: SettingsDep):
    files = service.delete_users(session, payload.ids)
    for id in files:
        (settings.data_dir / "chat-files" / id).unlink(missing_ok=True)
