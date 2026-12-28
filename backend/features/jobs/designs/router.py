from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.access import JobId
from backend.features.jobs.designs import service
from backend.features.jobs.designs.schemas import DesignChoice, DesignRead

router = APIRouter(prefix="/{job_id}/designs")


@router.get("/choices", response_model=list[DesignChoice])
def list_choices(job_id: JobId, user: UserDep, session: SessionDep):
    return service.list_choices(session, user.id)


@router.put("/{design_id}", response_model=list[DesignRead])
def attach_design(design_id: str, job_id: JobId, user: UserDep, session: SessionDep):
    service.attach_design(session, job_id, design_id)
    return service.list_designs(session, user.id, job_id)


@router.delete("/{design_id}", response_model=list[DesignRead])
def detach_design(design_id: str, job_id: JobId, user: UserDep, session: SessionDep):
    service.detach_design(session, user, job_id, design_id)
    return service.list_designs(session, user.id, job_id)
