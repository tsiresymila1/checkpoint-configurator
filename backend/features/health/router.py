from fastapi import Depends
from backend.features.auth.dependencies import current_user
from fastapi import APIRouter
from backend.core.database import SessionDep
from backend.features.health.service import health

router = APIRouter(tags=["health"])


@router.get("/health", dependencies=[Depends(current_user)])
def get_health(session: SessionDep):
    return health(session)


@router.get("/ready")
def readiness(session: SessionDep):
    from backend.features.health.service import readiness

    return readiness(session)
