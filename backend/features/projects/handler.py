from sqlmodel import Session

from backend.features.projects import service
from backend.features.projects.schemas import ProjectUpdate


def create(session: Session, name="Untitled project", zoho_link=None):
    return service.create_project(session, name, zoho_link)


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


def delete(session, settings, project_id):
    import logging

    document_ids = service.delete_workspace(session, project_id)
    root = settings.data_dir.resolve()
    for document_id in document_ids:
        path = (root / document_id).resolve()
        if path.parent != root:
            logging.getLogger(__name__).warning(
                "Skipped document cleanup outside data directory"
            )
            continue
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logging.getLogger(__name__).exception(
                "Could not clean up deleted workspace document"
            )
