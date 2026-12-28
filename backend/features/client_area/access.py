"""The only rules that say what a client, a supplier or a subcontractor can see."""

from typing import Annotated

from fastapi import Depends
from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.features.auth.dependencies import current_person
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.models import Job, JobAccess
from backend.features.users.models import User
from backend.features.users.roles import is_staff
from backend.features.users.schemas import UserRead

# Suppliers and subcontractors only receive what their work needs. A client sees every published file.
PARTNER_CATEGORIES = {
    "supplier": ("As-built drawings", "3D models", "Other documents"),
    "subcontractor": ("As-built drawings", "Other documents"),
}


def external_person(person: Annotated[UserRead, Depends(current_person)]) -> UserRead:
    if is_staff(person.role):
        raise ServiceError(403, "This page is for the clients and the partners of Checkpoint.")
    return person


ExternalDep = Annotated[UserRead, Depends(external_person)]


def my_jobs(person: UserRead):
    """The query of the jobs this person can open."""
    company = select(User.client_id).where(User.id == person.id).scalar_subquery()
    opened = select(JobAccess.job_id).where(JobAccess.user_id == person.id)
    match person.role:
        case "client_admin":
            return select(Job).where(Job.client_id == company)
        case "client_user":
            return select(Job).where(Job.client_id == company, col(Job.id).in_(opened))
        case "supplier" | "subcontractor":  # they work for several clients
            return select(Job).where(col(Job.id).in_(opened))
    raise ServiceError(403, "This account cannot open the client area.")


def find_my_job(session: Session, person: UserRead, job_id: str) -> Job:
    job = session.exec(my_jobs(person).where(Job.id == job_id)).first()
    if job is None:
        raise ServiceError(404, "Project not found.")
    return job


def my_files(person: UserRead):
    """The query of the files this person can open, each with its job."""
    jobs = my_jobs(person).subquery()
    query = select(JobFile, Job).join(Job).where(JobFile.status == "published", col(Job.id).in_(select(jobs.c.id)))
    categories = PARTNER_CATEGORIES.get(person.role)
    return query.where(col(JobFile.category).in_(categories)) if categories else query
