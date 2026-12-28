from sqlmodel import Session, col, or_, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.designs.schemas import DesignChoice, DesignRead
from backend.features.projects.models import Project, ProjectMember
from backend.features.projects.permissions import require_project
from backend.features.users.schemas import UserRead


def _own_designs(user_id: str):
    """The query of the ids of the designs this person can open."""
    shared = select(ProjectMember.project_id).where(ProjectMember.user_id == user_id)
    return select(Project.id).where(or_(Project.owner_id == user_id, col(Project.id).in_(shared)))


def list_designs(session: Session, user_id: str, job_id: str) -> list[DesignRead]:
    own = set(session.exec(_own_designs(user_id)))
    query = select(Project.id, Project.name).where(Project.job_id == job_id).order_by(Project.name)
    return [DesignRead(id=id, name=name, can_open=id in own) for id, name in session.exec(query)]


def list_choices(session: Session, user_id: str) -> list[DesignChoice]:
    """The designs this person can attach: theirs, and not attached yet."""
    query = select(Project.id, Project.name).where(col(Project.id).in_(_own_designs(user_id)))
    free = query.where(col(Project.job_id).is_(None)).order_by(Project.name)
    return [DesignChoice(id=id, name=name) for id, name in session.exec(free)]


@transactional(immediate=True)
def attach_design(session: Session, job_id: str, design_id: str) -> None:
    design = require_project(session, design_id)
    if design.job_id not in (None, job_id):
        raise ServiceError(409, "This design is already attached to another project.")
    design.job_id = job_id
    session.add(design)


@transactional(immediate=True)
def detach_design(session: Session, user: UserRead, job_id: str, design_id: str) -> None:
    """The design itself is kept. An administrator can detach a design they cannot open."""
    if user.role != "admin":
        require_project(session, design_id)
    design = session.get(Project, design_id)
    if design is None or design.job_id != job_id:
        raise ServiceError(404, "Design not found.")
    design.job_id = None
    session.add(design)
