import math
from sqlmodel import Session, select
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.projects.models import Project
from backend.features.projects.schemas import ProjectUpdate
from backend.features.documents.models import Document


def require_project(session: Session, project_id: str) -> Project:
    project = session.get(Project, project_id)
    principal = session.info.get("principal")
    if principal is None:
        raise ServiceError(401, "Please sign in.")
    if project is None or project.owner_id != principal.id:
        raise ServiceError(404, "Project not found.")
    return project


def get_project(session: Session, project_id: str):
    project = require_project(session, project_id)
    docs = session.exec(select(Document).where(Document.project_id == project_id)).all()
    return {
        **project.model_dump(),
        "documents": [d.model_dump(exclude={"project_id", "extracted"}) for d in docs],
    }


@transactional
def create_project(session: Session):
    project = Project(owner_id=session.info["principal"].id)
    session.add(project)
    session.flush()
    return get_project(session, project.id)


@transactional
def update_project(session: Session, project_id: str, payload: ProjectUpdate):
    project = require_project(session, project_id)
    keys = [r.key for r in payload.requirements]
    if len(keys) != len(set(keys)):
        raise ServiceError(422, "Each requirement must have a unique key.")
    if any(
        r.value is not None and (not math.isfinite(r.value) or r.value <= 0)
        for r in payload.requirements
    ):
        raise ServiceError(422, "Requirement values must be positive finite numbers.")
    project.name, project.brief = payload.name, payload.brief
    project.requirements = [r.model_dump() for r in payload.requirements]
    session.add(project)
    session.flush()
    return get_project(session, project_id)


@transactional
def load_sample(session: Session, project_id: str):
    project = require_project(session, project_id)
    values = [
        ("length", 48),
        ("width", 32),
        ("height", 9),
        ("target", 1500),
        ("aisle", 3.2),
        ("levels", 4),
    ]
    project.name = "North Logistics Hub"
    project.brief = "Design a pallet-racking layout for a 48 m long × 32 m wide warehouse with 9 m clear height. Target 1,500 pallet positions, 3.2 m aisles and 4 storage levels. Keep access clear at both ends. Confirm columns and doors before engineering review."
    project.requirements = [
        dict(
            key=k,
            value=v,
            source="Sample brief",
            page=None,
            evidence=f"Sample project assumption: {k} = {v}",
            confirmed=False,
        )
        for k, v in values
    ]
    session.add(project)
    session.flush()
    return get_project(session, project_id)


def list_projects(session: Session):
    projects = session.exec(
        select(Project).where(Project.owner_id == session.info["principal"].id)
    ).all()
    return [get_project(session, p.id) for p in projects]
