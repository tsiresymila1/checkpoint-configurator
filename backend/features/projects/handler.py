from sqlmodel import Session
from backend.features.projects.schemas import ProjectUpdate
from backend.features.projects import service


def create(session: Session):
    return service.create_project(session)


def retrieve(session: Session, project_id: str):
    return service.get_project(session, project_id)


def update(session: Session, project_id: str, payload: ProjectUpdate):
    return service.update_project(session, project_id, payload)


def sample(session: Session, project_id: str):
    return service.load_sample(session, project_id)
