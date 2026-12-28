"""The client portal (cpg-portal) seen from CPG Studio: the projects open to clients, and the 3D models sent to them.

The portal token stays on the server: the browser only talks to these routes, and they call the portal.
Set PORTAL_URL (for example https://cpg-portal.miladev.site) and PORTAL_API_TOKEN (the portal's STUDIO_API_TOKEN)."""

import os
import re
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, File, Form, UploadFile

from backend.core.errors import ServiceError
from backend.features.auth.dependencies import AdminDep, UserDep, configurator_access

router = APIRouter(prefix="/portal", tags=["portal"])
NOT_LINKED = "The link with the client portal is not set up (PORTAL_URL and PORTAL_API_TOKEN)."
BAD_KEY = "The client portal refused the access key. Ask an administrator to check PORTAL_API_TOKEN."
MAX_BYTES = 200 * 1024 * 1024
DEAL = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$")


def portal_settings() -> tuple[str, str]:
    url = os.getenv("PORTAL_URL", "").strip().rstrip("/")
    token = os.getenv("PORTAL_API_TOKEN", "").strip()
    return (url, token) if url.startswith("https://") and len(token) >= 24 else ("", "")


async def deliver(url: str, token: str, deal: str, name: str, publish: bool, upload: UploadFile) -> dict:
    """The portal's answer, or a ServiceError that says what to do."""
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(120, connect=10)) as client:
            reply = await client.post(
                f"{url}/api/studio/models",
                headers={"Authorization": f"Bearer {token}"},
                data={"deal": deal, "name": name, "publish": "true" if publish else "false"},
                files={"file": (upload.filename or "model.glb", upload.file, upload.content_type or "application/octet-stream")},
            )
    except httpx.HTTPError as exc:
        raise ServiceError(502, "The client portal cannot be reached. Try again later.") from exc
    body = reply.json() if reply.headers.get("content-type", "").startswith("application/json") else {}
    if reply.status_code in (200, 201):
        return body
    if reply.status_code == 404 and body.get("error"):
        raise ServiceError(404, body["error"])
    if reply.status_code == 404:
        raise ServiceError(502, BAD_KEY)
    if reply.status_code in (400, 413):
        raise ServiceError(reply.status_code, body.get("error") or "The portal refused the file.")
    raise ServiceError(502, "The client portal could not store the file.")


async def fetch_projects(url: str, token: str) -> list[dict]:
    """The projects open in the portal, or a ServiceError that says what to do."""
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(20, connect=10)) as client:
            reply = await client.get(f"{url}/api/studio/projects", headers={"Authorization": f"Bearer {token}"})
    except httpx.HTTPError as exc:
        raise ServiceError(502, "The client portal cannot be reached. Try again later.") from exc
    if reply.status_code == 404:
        raise ServiceError(502, BAD_KEY)
    try:
        rows = reply.json()["projects"] if reply.status_code == 200 else None
    except (ValueError, KeyError, TypeError):
        rows = None
    if not isinstance(rows, list):
        raise ServiceError(502, "The client portal could not list its projects.")
    # Only links to the portal itself are kept: the page shows them as buttons.
    return [row for row in rows if isinstance(row, dict) and str(row.get("url", "")).startswith(f"{url}/")]


@router.get("/projects")
async def list_projects(user: AdminDep):
    """Administrators only: the list crosses every client."""
    url, token = portal_settings()
    if not url:
        raise ServiceError(503, NOT_LINKED)
    return {"url": url, "projects": await fetch_projects(url, token)}


@router.get("/status", dependencies=[Depends(configurator_access)])
def status():
    return {"configured": bool(portal_settings()[0])}


@router.post("/models", dependencies=[Depends(configurator_access)])
async def send_model(
    user: UserDep,
    deal: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
    name: Annotated[str, Form()] = "",
    publish: Annotated[bool, Form()] = False,
):
    url, token = portal_settings()
    if not url:
        raise ServiceError(503, NOT_LINKED)
    deal = deal.strip()
    if not DEAL.fullmatch(deal):
        raise ServiceError(422, "Enter the deal number of the project, for example D-0570.")
    if not (file.filename or "").lower().endswith((".glb", ".gltf", ".png", ".jpg", ".jpeg", ".webp")):
        raise ServiceError(422, "Send a .glb or .gltf model, or a .png, .jpg or .webp render.")
    file.file.seek(0, 2)
    size = file.file.tell()
    file.file.seek(0)
    if size == 0 or size > MAX_BYTES:
        raise ServiceError(413 if size else 422, "The file is empty." if not size else "The file is larger than 200 MB.")
    result = await deliver(url, token, deal, name.strip()[:200], publish, file)
    return {"ok": True, "deal": result.get("project", deal), "status": result.get("status"), "replaced": bool(result.get("replaced"))}
