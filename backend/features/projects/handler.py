from sqlmodel import Session

from backend.features.projects import service
from backend.features.projects.schemas import ProjectUpdate


def create(session: Session):
    return service.create_project(session)


def retrieve(session: Session, project_id: str):
    return service.get_project(session, project_id)


def update(session: Session, project_id: str, payload: ProjectUpdate):
    return service.update_project(session, project_id, payload)


def sample(session: Session, project_id: str):
    return service.load_sample(session, project_id)


def save_tool(session, project_id, tool, payload):
    return service.save_tool(session, project_id, tool, payload)


def rename(session, project_id, payload):
    return service.rename(session, project_id, payload)


def share(session, project_id, payload):
    return service.share(session, project_id, payload)


def unshare(session, project_id, user_id):
    return service.unshare(session, project_id, user_id)
