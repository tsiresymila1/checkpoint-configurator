"""The only rule that says which jobs a member of the team can open. Every job route goes through it."""

from typing import Annotated

from fastapi import Depends
from sqlmodel import Session, col, select

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.models import Job, JobAccess
from backend.features.users.schemas import UserRead


def visible_jobs(user: UserRead):
    """The query of the jobs this person can open."""
    query = select(Job)
    if user.role == "admin":
        return query
    allowed = select(JobAccess.job_id).where(JobAccess.user_id == user.id)
    return query.where(col(Job.id).in_(allowed))


def find_job(session: Session, user: UserRead, job_id: str) -> Job:
    job = session.exec(visible_jobs(user).where(Job.id == job_id)).first()
    if job is None:
        raise ServiceError(404, "Project not found.")
    return job


def current_job(job_id: str, user: UserDep, session: SessionDep) -> str:
    """Route dependency: checks the access, and gives the id to the services."""
    find_job(session, user, job_id)
    session.rollback()  # the write that follows opens its own transaction
    return job_id


JobId = Annotated[str, Depends(current_job)]
