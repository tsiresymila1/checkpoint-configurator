from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import UserDep
from backend.features.projects.permissions import require_project
from backend.features.projects.schemas import ZohoSelection
from backend.features.projects.zoho import ZohoReader
from backend.features.users.schemas import UserRead

router = APIRouter(prefix="/projects", tags=["projects"])


def zoho_access(user: UserDep):
    if user.role != "admin" and "chat" not in user.tools:
        raise ServiceError(
            403, "Zoho MCP access requires Chat permission on your account."
        )
    return user


ZohoUser = Annotated[UserRead, Depends(zoho_access)]


@router.get("/sources/zoho/capabilities")
async def capabilities(request: Request, user: ZohoUser, fresh: bool = False):
    try:
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id, fresh)
        return reader.capabilities()
    except ServiceError as exc:
        return {
            "configured": exc.status_code != 404,
            "ready": False,
            "supported": {},
            "missing": [],
            "error": "Zoho MCP is unavailable. Ask an administrator to check the connection.",
        }


@router.get("/sources/zoho/portals")
async def portals(request: Request, user: ZohoUser):
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    return await reader.listing("portals")


@router.get("/sources/zoho/projects")
async def projects(
    request: Request,
    user: ZohoUser,
    portal_id: Annotated[str, Query(pattern=r"^\d{1,40}$")],
    page: Annotated[int, Query(ge=1, le=2000)] = 1,
):
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    return await reader.listing("projects", {"portal_id": portal_id}, page)


@router.get("/{project_id}/zoho")
def context(project_id: str, session: SessionDep, user: UserDep):
    return require_project(session, project_id).zoho_link


@router.post("/{project_id}/zoho/refresh")
async def refresh(
    project_id: str, request: Request, session: SessionDep, user: ZohoUser
):
    original = require_project(session, project_id).zoho_link
    if not original:
        raise ServiceError(409, "This is an independent project.")
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    selection = ZohoSelection(
        portal_id=original["portal_id"], project_id=original["project_id"]
    )
    updated = await reader.snapshot(selection, fresh=True)
    # Keep the last verified references if an optional integration is temporarily unavailable.
    for field, prefix in (
        ("crm_deals", "Get CRM deals"),
        ("workdrive_folders", "Get project team folder"),
    ):
        if any(issue.startswith(prefix) for issue in updated["issues"]):
            updated[field] = original.get(field, [])
    session.expire_all()
    project = require_project(session, project_id)
    project.zoho_link = updated
    session.add(project)
    session.commit()
    return updated


@router.get("/{project_id}/zoho/files")
async def files(
    project_id: str,
    request: Request,
    session: SessionDep,
    user: ZohoUser,
    folder_id: Annotated[str, Query(min_length=1, max_length=100)],
    page: Annotated[int, Query(ge=1, le=2000)] = 1,
    fresh: bool = False,
):
    link = require_project(session, project_id).zoho_link
    if not link or folder_id not in {
        v["id"] for v in link.get("workdrive_folders", [])
    }:
        raise ServiceError(404, "This WorkDrive folder is not linked to the project.")
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    result = await reader.listing(
        "files", {"folder_id": folder_id, "resource_id": folder_id}, page, fresh=fresh
    )
    session.expire_all()
    require_project(session, project_id)
    return result
