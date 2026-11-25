import asyncio
import logging
import mimetypes
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, Field

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import AdminDep, UserDep, analysis_access
from backend.features.projects import geoview_all, workdrive
from backend.features.projects import geoview_photos as geoview_photos_module
from backend.features.projects.permissions import require_project
from backend.features.projects.schemas import ZohoSelection
from backend.features.projects.zoho import DEAL_LOOKUP, ZohoReader
from backend.features.users.schemas import UserRead

logger = logging.getLogger("checkpoint.zoho")
router = APIRouter(prefix="/projects", tags=["projects"])


def zoho_access(user: UserDep):
    if user.role != "admin" and "chat" not in user.tools:
        raise ServiceError(
            403, "Zoho MCP access requires Chat permission on your account."
        )
    return user


ZohoUser = Annotated[UserRead, Depends(zoho_access)]
# Client Data (scan, preview, download) is the Data Analysis tool: it has its own assignment.
AnalysisUser = Annotated[UserRead, Depends(analysis_access)]


@router.get("/sources/zoho/capabilities")
async def capabilities(request: Request, user: ZohoUser, fresh: bool = False):
    def unavailable(configured, reason):
        return {
            "configured": configured,
            "ready": False,
            "supported": {},
            "missing": [],
            "error": f"Zoho MCP is unavailable: {reason}",
        }

    try:
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id, fresh)
        if reader.crm_modules()["Deals"]:
            # The deal numbers take a moment to read: start now, the list of deals will wait for them.
            asyncio.ensure_future(reader.project_numbers())
        return reader.capabilities()
    except ServiceError as exc:
        # Curated messages: safe to show, and they say what to fix.
        return unavailable(exc.status_code != 404, exc.detail)
    except Exception as exc:  # Never a bare 500 while the modal is opening.
        logger.exception("Zoho capabilities failed")
        return unavailable(
            True, f"unexpected {type(exc).__name__}; the details are in the server log."
        )


@router.get("/sources/zoho/deals")
async def deal_choices(
    request: Request,
    user: ZohoUser,
    response: Response,
    page: Annotated[int, Query(ge=1, le=500)] = 1,
    search: Annotated[str, Query(max_length=100)] = "",
    fresh: bool = False,
):
    """CRM deals to make a project from: {items: [{id, name, account_name, deal_number, project_name,
    stage, ...}], page, has_more}. The number and project name come from the deal's Zoho project."""
    response.headers["Cache-Control"] = "no-store"
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id, fresh)
    return await reader.deal_choices(page=page, search=search, fresh=fresh)


@router.get("/sources/zoho/geoview")
async def geoview_config(
    request: Request,
    session: SessionDep,
    user: ZohoUser,
    response: Response,
    fresh: bool = False,
):
    response.headers["Cache-Control"] = "no-store"
    modules = {"Accounts": False, "Deals": False, "Vendors": False}
    error = ""
    try:
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id, fresh)
        modules = reader.crm_modules()
        config = workdrive.get_config(session)
        if config and reader.tool("team_folders"):
            # The photo folders of the panels are read now, while the records load, not when a panel opens.
            asyncio.ensure_future(geoview_photos_module.warm(reader, config["team_id"]))
    except ServiceError as exc:
        error = exc.detail
    return {
        "tile_url": request.app.state.settings.geoview_tile_url,
        "tile_attribution": request.app.state.settings.geoview_tile_attribution,
        "google_maps_key": request.app.state.settings.geoview_google_maps_key,
        "modules": modules,
        "zoho_error": error,
    }


@router.get("/sources/zoho/geoview/records")
async def geoview_records(
    request: Request,
    user: ZohoUser,
    response: Response,
    module: Annotated[str, Query(pattern=r"^(Accounts|Deals|Vendors)$")],
    page: Annotated[int, Query(ge=1, le=500)] = 1,
    fresh: bool = False,
    search: Annotated[str, Query(max_length=100)] = "",
    location: Annotated[str, Query(max_length=100)] = "",
    industry: Annotated[str, Query(max_length=100)] = "",
    storage_type: Annotated[str, Query(max_length=100)] = "",
):
    response.headers["Cache-Control"] = "no-store"
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id, fresh)
    return await reader.crm_records(
        module,
        page=page,
        fresh=fresh,
        search=search,
        location=location,
        industry=industry,
        storage_type=storage_type,
    )


@router.get("/sources/zoho/geoview/record")
async def geoview_record(
    request: Request,
    user: ZohoUser,
    response: Response,
    module: Annotated[str, Query(pattern=r"^(Accounts|Deals|Vendors)$")],
    id: Annotated[str, Query(pattern=r"^\d{1,40}$")],
):
    """More of one record, for its panel on the map: {facts: [{label, value, kind}], project}."""
    response.headers["Cache-Control"] = "no-store"
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    return await reader.record_detail(module, id)


@router.get("/sources/zoho/geoview/photos")
async def geoview_photos(
    request: Request,
    session: SessionDep,
    user: ZohoUser,
    response: Response,
    module: Annotated[str, Query(pattern=r"^(Accounts|Deals)$")],
    account: Annotated[str, Query(max_length=200)] = "",
    numbers: Annotated[str, Query(max_length=600)] = "",
    pipeline: Annotated[str, Query(max_length=100)] = "",
):
    """The WorkDrive photo folders of a deal (its number) or of an account (its deals' numbers, its name):
    {folders: [{id, name, pipeline, url, match, count, more, photos: [{id, name}]}]}."""
    response.headers["Cache-Control"] = "no-store"
    config = workdrive.get_config(session)
    if not config:
        raise ServiceError(409, "An administrator must set the All project folder in Connections.")
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    return await geoview_photos_module.find(
        reader,
        config["team_id"],
        [n.strip() for n in numbers.split(",") if n.strip()][:60],
        account.strip(),
        pipeline.strip(),
        own_deal=module == "Deals",
    )


@router.get("/sources/zoho/geoview/photo")
async def geoview_photo(
    request: Request,
    user: ZohoUser,
    id: Annotated[str, Query(pattern=r"^[A-Za-z0-9]{10,80}$")],
    size: Annotated[str, Query(pattern=r"^(thumb|large)$")] = "thumb",
):
    """One listed photo, shrunk to a JPEG ('thumb' for the grid, 'large' to look at it)."""
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    data = await geoview_photos_module.photo(
        reader, request.app.state.settings.data_dir / "geoview-photos", id, size
    )
    return Response(
        data,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/sources/zoho/geoview/all")
async def geoview_all_records(
    request: Request,
    user: ZohoUser,
    response: Response,
    module: Annotated[str, Query(pattern=r"^(Accounts|Deals|Vendors)$")],
    fresh: bool = False,
    since: Annotated[int, Query(ge=0)] = 0,
):
    """Every record of the module, read once and kept for a while. {status: loading | ready | error,
    loaded, items, truncated, error, refreshing}: ask again while it is `loading`. While loading, `items` are
    the records read after the first `since` ones (`offset` repeats `since`); when ready, they are all of them."""
    response.headers["Cache-Control"] = "no-store"
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id, fresh)
    if not reader.crm_modules()[module]:
        raise ServiceError(
            503,
            f"Zoho MCP does not expose a read-only records tool for {module}. Enable the CRM get records tool.",
        )
    return await geoview_all.answer(reader, module, user.id, fresh, since)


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
    search: Annotated[str, Query(max_length=100)] = "",
):
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    return await reader.listing(
        "projects", {"portal_id": portal_id}, page, search=search
    )


@router.get("/{project_id}/zoho")
def context(project_id: str, session: SessionDep, user: UserDep):
    return require_project(session, project_id).zoho_link


async def refreshed_link(session, project_id, reader):
    """Read the project again in Zoho and save its link (deal, folders), keeping what could not refresh."""
    original = require_project(session, project_id).zoho_link
    if not original:
        raise ServiceError(409, "This is an independent project.")
    selection = (
        ZohoSelection(deal_id=original["deal_id"])
        if original.get("deal_id")
        else ZohoSelection(
            portal_id=original["portal_id"], project_id=original["project_id"]
        )
    )
    updated = await reader.snapshot(selection, fresh=True)
    # Keep the last verified references if an optional integration is temporarily unavailable.
    for field, prefix in (
        ("crm_deals", "Get CRM deals"),
        ("workdrive_folders", "Get project team folder"),
    ):
        if any(issue.startswith(prefix) for issue in updated["issues"]):
            updated[field] = original.get(field, [])
    for field, prefix in (("deal", "CRM deal lookup"),):
        if any(issue.startswith(prefix) for issue in updated["issues"]):
            updated[field] = original.get(field)
    if original.get("client_data"):
        updated["client_data"] = original["client_data"]
    session.expire_all()
    project = require_project(session, project_id)
    project.zoho_link = updated
    session.add(project)
    session.commit()
    return updated


@router.post("/{project_id}/zoho/refresh")
async def refresh(
    project_id: str, request: Request, session: SessionDep, user: ZohoUser
):
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    return await refreshed_link(session, project_id, reader)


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


class WorkdriveLink(BaseModel):
    link: str = Field(min_length=1, max_length=2000)


@router.get("/sources/zoho/workdrive")
def workdrive_config(session: SessionDep, admin: AdminDep):
    return workdrive.get_config(session) or {}


@router.put("/sources/zoho/workdrive")
def save_workdrive_config(payload: WorkdriveLink, session: SessionDep, admin: AdminDep):
    return workdrive.save_config(session, workdrive.parse_root(payload.link))


@router.post("/sources/zoho/workdrive/test")
async def test_workdrive(request: Request, session: SessionDep, admin: AdminDep):
    config = workdrive.get_config(session)
    if not config:
        raise ServiceError(409, "Save the All project folder link first.")
    reader = await ZohoReader.load(request.app.state.chat_mcp, admin.id)
    scanner = workdrive.Scanner(reader, config["root_id"], fresh=True)
    return {"ok": True, "pipelines": [p["name"] for p in await scanner.pipelines()]}


def linked_project(session, project_id):
    link = require_project(session, project_id).zoho_link
    if not link:
        raise ServiceError(409, "This is an independent project.")
    return link


@router.get("/{project_id}/zoho/client-data")
def client_data(project_id: str, session: SessionDep, user: AnalysisUser):
    return linked_project(session, project_id).get("client_data")


@router.post("/{project_id}/zoho/client-data/refresh")
async def scan_client_data(
    project_id: str, request: Request, session: SessionDep, user: AnalysisUser
):
    link = linked_project(session, project_id)
    config = workdrive.get_config(session)
    if not config:
        raise ServiceError(
            409, "An administrator must set the All project folder in Connections."
        )
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    deal = link.get("deal")
    if not deal:
        # Projects linked before the deal lookup existed: look it up now instead of asking for a reload.
        link = await refreshed_link(session, project_id, reader)
        deal = link.get("deal")
    if not deal:
        reason = next(
            (i for i in link.get("issues", []) if i.startswith(DEAL_LOOKUP)), ""
        )
        raise ServiceError(
            409,
            "No CRM deal is linked to this project, so its folder is unknown."
            + (" " + reason if reason else ""),
        )
    scan = await workdrive.Scanner(reader, config["root_id"], fresh=True).scan(
        link["name"], deal
    )
    session.expire_all()
    project = require_project(session, project_id)
    project.zoho_link = {**(project.zoho_link or {}), "client_data": scan}
    session.add(project)
    session.commit()
    return scan


def listed_file(session, project_id, file_id):
    scan = linked_project(session, project_id).get("client_data") or {}
    item = next((f for f in scan.get("files", []) if f["id"] == file_id), None)
    if not item:
        raise ServiceError(404, "This file is not part of the project's Client Data.")
    return item


@router.get("/{project_id}/zoho/client-data/files/{file_id}/preview")
async def preview_file(
    project_id: str,
    file_id: str,
    request: Request,
    session: SessionDep,
    user: AnalysisUser,
):
    item = listed_file(session, project_id, file_id)
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    data = await reader.download(item["id"])
    return workdrive.preview(item["name"], data)


@router.get("/{project_id}/zoho/client-data/files/{file_id}/download")
async def download_file(
    project_id: str,
    file_id: str,
    request: Request,
    session: SessionDep,
    user: AnalysisUser,
):
    item = listed_file(session, project_id, file_id)
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    data = await reader.download(item["id"])
    media = mimetypes.guess_type(item["name"])[0] or "application/octet-stream"
    if media in ("text/html", "image/svg+xml") or media.endswith("xml"):
        media = "application/octet-stream"
    return Response(
        data,
        media_type=media,
        headers={
            "Content-Disposition": "attachment; filename*=UTF-8''"
            + quote(item["name"]),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )
