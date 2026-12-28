from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.inbox import service
from backend.features.jobs.inbox.schemas import InboxJob

router = APIRouter(prefix="/inbox")


@router.get("", response_model=list[InboxJob])
def read_inbox(user: UserDep, session: SessionDep):
    return service.read_inbox(session, user)
