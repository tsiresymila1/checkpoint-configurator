from fastapi import Depends
from backend.features.auth.dependencies import current_user
from fastapi import APIRouter
from backend.core.database import SessionDep
from backend.features.projects import handler
from backend.features.projects.schemas import ProjectRead, ProjectUpdate

router = APIRouter(
    prefix="/projects", tags=["projects"], dependencies=[Depends(current_user)]
)


@router.post("", response_model=ProjectRead)
def create_project(session: SessionDep):
    return handler.create(session)


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project_id: str, session: SessionDep):
    return handler.retrieve(session, project_id)


@router.put("/{project_id}", response_model=ProjectRead)
def update_project(project_id: str, payload: ProjectUpdate, session: SessionDep):
    return handler.update(session, project_id, payload)


@router.post("/{project_id}/sample", response_model=ProjectRead)
def sample(project_id: str, session: SessionDep):
    return handler.sample(session, project_id)


@router.get("", response_model=list[ProjectRead])
def list_projects(session: SessionDep):
    from backend.features.projects.service import list_projects

    return list_projects(session)
