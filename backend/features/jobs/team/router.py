"""Only an administrator decides who can open a job."""

from fastapi import APIRouter, Depends

from backend.core.database import SessionDep
from backend.features.auth.dependencies import administrator
from backend.features.jobs.access import JobId
from backend.features.jobs.team import service
from backend.features.jobs.team.schemas import Person

router = APIRouter(prefix="/{job_id}/team", dependencies=[Depends(administrator)])


@router.get("/choices", response_model=list[Person])
def list_choices(job_id: JobId, session: SessionDep):
    return service.list_choices(session, job_id)


@router.put("/{user_id}", response_model=list[Person])
def add_person(user_id: str, job_id: JobId, session: SessionDep):
    service.add_person(session, job_id, user_id)
    return service.list_team(session, job_id)


@router.delete("/{user_id}", response_model=list[Person])
def remove_person(user_id: str, job_id: JobId, session: SessionDep):
    service.remove_person(session, job_id, user_id)
    return service.list_team(session, job_id)
