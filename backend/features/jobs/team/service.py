"""The members who can open a job. Administrators open every job, so they are never in this list."""

from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.models import JobAccess
from backend.features.jobs.team.schemas import Person
from backend.features.users.models import User


def _members():
    return select(User.id, User.name).where(User.role == "member").order_by(User.name)


def _in_team(job_id: str):
    return select(JobAccess.user_id).where(JobAccess.job_id == job_id)


def list_team(session: Session, job_id: str) -> list[Person]:
    query = _members().where(col(User.id).in_(_in_team(job_id)))
    return [Person(id=id, name=name) for id, name in session.exec(query)]


def list_choices(session: Session, job_id: str) -> list[Person]:
    query = _members().where(col(User.is_active), col(User.id).not_in(_in_team(job_id)))
    return [Person(id=id, name=name) for id, name in session.exec(query)]


@transactional(immediate=True)
def add_person(session: Session, job_id: str, user_id: str) -> None:
    user = session.get(User, user_id)
    if user is None or user.role != "member":
        raise ServiceError(404, "Team member not found.")
    if session.get(JobAccess, (job_id, user_id)) is None:
        session.add(JobAccess(job_id=job_id, user_id=user_id))


@transactional
def remove_person(session: Session, job_id: str, user_id: str) -> None:
    access = session.get(JobAccess, (job_id, user_id))
    if access is None:
        raise ServiceError(404, "Team member not found.")
    session.delete(access)
