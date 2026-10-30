from fastapi import APIRouter, Depends
from backend.core.database import SessionDep
from backend.features.auth.dependencies import administrator
from backend.features.users.schemas import UserRead, UserCreate, UserUpdate
from backend.features.users import service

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
