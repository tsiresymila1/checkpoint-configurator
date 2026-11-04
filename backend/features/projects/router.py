from typing import Annotated

from fastapi import APIRouter, Depends, Request

from backend.core.database import SessionDep, SettingsDep
from backend.features.auth.dependencies import (
    UserDep,
    configurator_access,
    current_user,
)
from backend.features.projects import handler
from backend.features.projects.schemas import (
    ProjectCreate,
    ProjectRead,
    ProjectUpdate,
    ShareInput,
    ToolSettingsUpdate,
    WorkspaceRename,
)
from backend.features.users.schemas import UserRead

router = APIRouter(
    prefix="/projects", tags=["projects"], dependencies=[Depends(current_user)]
)


@router.post("", response_model=ProjectRead)
async def create_project(
    request: Request,
    session: SessionDep,
    user: UserDep,
    payload: ProjectCreate | None = None,
):
    from backend.features.projects.zoho import ZohoReader
    from backend.features.projects.zoho_router import zoho_access

    payload = payload or ProjectCreate()
    link = None
    if payload.zoho:
        zoho_access(user)
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
        link = await reader.snapshot(payload.zoho)
    name = link["name"] if link and payload.name == "Untitled project" else payload.name
    return handler.create(session, name, link)


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project_id: str, session: SessionDep):
    return handler.retrieve(session, project_id)


@router.put("/{project_id}", response_model=ProjectRead)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    session: SessionDep,
    access: Annotated[UserRead, Depends(configurator_access)],
):
    return handler.update(session, project_id, payload)


@router.post("/{project_id}/sample", response_model=ProjectRead)
def sample(
    project_id: str,
    session: SessionDep,
    access: Annotated[UserRead, Depends(configurator_access)],
):
    return handler.sample(session, project_id)


@router.get("", response_model=list[ProjectRead])
def list_projects(session: SessionDep):
    from backend.features.projects.service import list_projects

    return list_projects(session)


@router.put("/{project_id}/tools/{tool}", response_model=ProjectRead)
def save_tool(
    project_id: str,
    tool: str,
    payload: ToolSettingsUpdate,
    session: SessionDep,
    user: UserDep,
):
    from backend.core.errors import ServiceError

    permission = "pallet" if tool == "pallet" else "configurator"
    if user.role != "admin" and permission not in user.tools:
        raise ServiceError(403, "Tool access is not assigned to your account.")
    return handler.save_tool(session, project_id, tool, payload)


@router.patch("/{project_id}", response_model=ProjectRead)
def rename(project_id: str, payload: WorkspaceRename, session: SessionDep):
    return handler.rename(session, project_id, payload)


@router.post("/{project_id}/members", response_model=ProjectRead)
def share(project_id: str, payload: ShareInput, session: SessionDep):
    return handler.share(session, project_id, payload)


@router.delete("/{project_id}/members/{user_id}", response_model=ProjectRead)
def unshare(project_id: str, user_id: str, session: SessionDep):
    return handler.unshare(session, project_id, user_id)


@router.delete("/{project_id}", status_code=204)
def delete_workspace(project_id: str, session: SessionDep, settings: SettingsDep):
    handler.delete(session, settings, project_id)
