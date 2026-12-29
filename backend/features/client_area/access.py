"""The only rules that say what a client, a supplier or a subcontractor can see."""

from typing import Annotated

from fastapi import Depends
from sqlmodel import Session, and_, col, or_, select

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import current_person
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.issues.models import JobIssue
from backend.features.jobs.models import Job, JobAccess
from backend.features.jobs.orders.models import JobOrder, JobOrderFile
from backend.features.users.models import User
from backend.features.users.roles import is_staff
from backend.features.users.schemas import UserRead

# Suppliers and subcontractors only receive what their work needs. A client sees every published file.
PARTNER_CATEGORIES = {
    "supplier": ("As-built drawings", "3D models", "Videos", "Other documents"),
    "subcontractor": ("As-built drawings", "Videos", "Other documents"),
}


def external_person(person: Annotated[UserRead, Depends(current_person)]) -> UserRead:
    if is_staff(person.role) or person.role == "lite_user" or person.role not in ("client_admin", "client_user", "supplier", "subcontractor"):
        raise ServiceError(403, "This page is for the clients and the partners of Checkpoint.")
    return person


ExternalDep = Annotated[UserRead, Depends(external_person)]


def is_partner(person: UserRead) -> bool:
    return person.role in PARTNER_CATEGORIES


def company_of(session: Session, person: UserRead) -> str:
    """The client this person belongs to. A partner has none."""
    return session.get(User, person.id).client_id or ""


def current_company(person: ExternalDep, session: SessionDep) -> str:
    """Route dependency of the team page: only for the administrator of a client."""
    company = company_of(session, person)
    if person.role != "client_admin" or not company:
        raise ServiceError(403, "Only the administrator of your company can do this.")
    session.rollback()  # the write that follows opens its own transaction
    return company


CompanyId = Annotated[str, Depends(current_company)]


def opened_jobs(person: UserRead):
    return select(JobAccess.job_id).where(JobAccess.user_id == person.id)


def my_jobs(person: UserRead):
    """The query of the jobs this person can open."""
    company = select(User.client_id).where(User.id == person.id).scalar_subquery()
    opened = col(Job.id).in_(opened_jobs(person))
    match person.role:
        case "client_admin":
            return select(Job).where(Job.client_id == company)
        case "client_user":
            return select(Job).where(Job.client_id == company, opened)
        case "supplier":  # an order opens its project
            ordered = select(JobOrder.job_id).where(JobOrder.supplier_id == person.id)
            return select(Job).where(or_(opened, col(Job.id).in_(ordered)))
        case "subcontractor":  # partners work for several clients
            return select(Job).where(opened)
    raise ServiceError(403, "This account cannot open the client area.")


def current_my_job(job_id: str, person: ExternalDep, session: SessionDep) -> str:
    """Route dependency: checks the access, and gives the id to the services."""
    if session.exec(my_jobs(person).where(Job.id == job_id)).first() is None:
        raise ServiceError(404, "Project not found.")
    session.rollback()  # the write that follows opens its own transaction
    return job_id


MyJobId = Annotated[str, Depends(current_my_job)]


def my_files(person: UserRead):
    """The query of the files this person can open. A project known by an order only shows the files of the order."""
    jobs = my_jobs(person).subquery()
    query = select(JobFile).where(JobFile.status == "published", col(JobFile.job_id).in_(select(jobs.c.id)))
    if not is_partner(person):
        return query
    orders = select(JobOrder.id).where(JobOrder.supplier_id == person.id)
    in_order = select(JobOrderFile.file_id).where(col(JobOrderFile.order_id).in_(orders))
    work = and_(col(JobFile.category).in_(PARTNER_CATEGORIES[person.role]), col(JobFile.job_id).in_(opened_jobs(person)))
    return query.where(or_(work, col(JobFile.id).in_(in_order)))


def find_my_issue(session: Session, person: UserRead, issue_id: str) -> JobIssue:
    """An administrator of a client reads the problems of the company, everyone else their own."""
    jobs = my_jobs(person).subquery()
    query = select(JobIssue).where(JobIssue.id == issue_id, col(JobIssue.job_id).in_(select(jobs.c.id)))
    if person.role != "client_admin":
        query = query.where(JobIssue.author_id == person.id)
    issue = session.exec(query).first()
    if issue is None:
        raise ServiceError(404, "Problem not found.")
    return issue
