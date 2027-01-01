"""The studies of one person: every function takes the owner, and nobody reads the study of someone else."""

import time

from sqlmodel import Session, col, func, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.lite.models import LiteProblem, LiteProject, LiteRates
from backend.features.lite.prices import Rates
from backend.features.lite.schemas import ProjectSave, ProjectWrite, ReceivedCard, ReceivedRead, Sender
from backend.features.users.models import User
from backend.features.users.schemas import UserRead

MOST_PROJECTS = 300
MOST_PROBLEMS = 100  # shown to the team, the last first
GONE = "Project not found."


def list_projects(session: Session, owner: UserRead) -> list[LiteProject]:
    query = select(LiteProject).where(LiteProject.owner_id == owner.id)
    return list(session.exec(query.order_by(col(LiteProject.updated_at).desc())).all())


def get_project(session: Session, owner: UserRead, project_id: str) -> LiteProject:
    project = session.get(LiteProject, project_id)
    if project is None or project.owner_id != owner.id:
        raise ServiceError(404, GONE)
    return project


@transactional
def open_project(session: Session, owner: UserRead, project_id: str) -> None:
    """Opening a project keeps it: see keeping.py."""
    project = get_project(session, owner, project_id)
    project.opened_at, project.warned_at = time.time(), None
    session.add(project)


@transactional(immediate=True)
def create_project(session: Session, owner: UserRead, payload: ProjectWrite) -> str:
    count = session.exec(select(func.count()).where(LiteProject.owner_id == owner.id)).one()
    if count >= MOST_PROJECTS:
        raise ServiceError(409, "You have reached the most projects an account can keep. Delete one first.")
    project = LiteProject(owner_id=owner.id, **payload.model_dump(mode="json"))
    session.add(project)
    return project.id


@transactional(immediate=True)
def save_project(session: Session, owner: UserRead, project_id: str, payload: ProjectSave) -> None:
    """Another window may have saved in between: its work is not erased without a word."""
    project = get_project(session, owner, project_id)
    if project.revision != payload.revision:
        raise ServiceError(409, "This project was changed in another window. Reload it to continue.")
    project.sqlmodel_update(payload.model_dump(mode="json", exclude={"revision"}))
    project.revision += 1
    project.updated_at = project.opened_at = time.time()
    project.warned_at = None
    session.add(project)


@transactional
def delete_project(session: Session, owner: UserRead, project_id: str) -> None:
    session.delete(get_project(session, owner, project_id))


@transactional
def send_project(session: Session, owner: UserRead, project_id: str) -> None:
    project = get_project(session, owner, project_id)
    project.sent = project.model_dump(mode="json", include={"name", "customer", "location", "state", "summary"})
    project.sent_at = time.time()
    session.add(project)


@transactional
def report_problem(session: Session, owner: UserRead, project_id: str, text: str) -> None:
    project = get_project(session, owner, project_id)
    session.add(LiteProblem(person=owner.name, email=owner.email, project_id=project.id, project=project.name, text=text))


def list_problems(session: Session) -> list[LiteProblem]:
    return list(session.exec(select(LiteProblem).order_by(col(LiteProblem.at).desc()).limit(MOST_PROBLEMS)).all())


def list_received(session: Session) -> list[ReceivedCard]:
    query = select(LiteProject, User).join(User, col(User.id) == LiteProject.owner_id)
    query = query.where(col(LiteProject.sent_at).is_not(None)).order_by(col(LiteProject.sent_at).desc())
    return [ReceivedCard(**_received(*row)) for row in session.exec(query).all()]


def get_received(session: Session, project_id: str) -> ReceivedRead:
    project = session.get(LiteProject, project_id)
    if project is None or project.sent_at is None:
        raise ServiceError(404, GONE)
    return ReceivedRead(**_received(project, session.get(User, project.owner_id)))


def _received(project: LiteProject, owner: User) -> dict:
    sender = Sender(name=owner.name, email=owner.email, company=owner.company)
    return project.sent | {"id": project.id, "sent_at": project.sent_at, "sender": sender}


def get_rates(session: Session) -> Rates:
    row = session.get(LiteRates, 1)
    return Rates(**row.values) if row else Rates()


def rates_saved_at(session: Session) -> float | None:
    row = session.get(LiteRates, 1)
    return row.updated_at if row else None


@transactional
def save_rates(session: Session, admin: UserRead, rates: Rates) -> None:
    row = session.get(LiteRates, 1) or LiteRates(values={})
    row.values, row.updated_at, row.updated_by = rates.model_dump(mode="json"), time.time(), admin.id
    session.add(row)
