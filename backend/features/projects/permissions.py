from functools import wraps

from sqlmodel import Session

from backend.core.errors import ServiceError
from backend.features.projects.models import Project, ProjectMember


def require_project(session: Session, project_id: str) -> Project:
    project = session.get(Project, project_id)
    principal = session.info.get("principal")
    if principal is None:
        raise ServiceError(401, "Please sign in.")
    if project is None or (
        project.owner_id != principal.id
        and session.get(ProjectMember, (project_id, principal.id)) is None
    ):
        raise ServiceError(404, "Project not found.")
    return project


def require_owner(session, project_id):
    project = require_project(session, project_id)
    if project.owner_id != session.info["principal"].id:
        raise ServiceError(403, "Only the workspace owner can perform this action.")
    return project


def owner_required(function):
    """Run after @transactional so permission checks and writes share a transaction."""

    @wraps(function)
    def checked(session, project_id, *args, **kwargs):
        require_owner(session, project_id)
        return function(session, project_id, *args, **kwargs)

    return checked
