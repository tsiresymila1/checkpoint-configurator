"""Send a 3D model of a project to the client portal (cpg-portal), so the client sees it in the project's 3D tab.

The portal token stays on the server: the browser sends the file here, and this route forwards it.
Set PORTAL_URL (for example https://cpg-portal.miladev.site) and PORTAL_API_TOKEN (the portal's STUDIO_API_TOKEN)."""

import os
import re
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, File, Form, UploadFile

from backend.core.errors import ServiceError
from backend.features.auth.dependencies import UserDep, configurator_access

router = APIRouter(
    prefix="/portal", tags=["portal"], dependencies=[Depends(configurator_access)]
)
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
        raise ServiceError(502, "The client portal refused the access key. Ask an administrator to check PORTAL_API_TOKEN.")
    if reply.status_code in (400, 413):
        raise ServiceError(reply.status_code, body.get("error") or "The portal refused the file.")
    raise ServiceError(502, "The client portal could not store the file.")


@router.get("/status")
def status():
    return {"configured": bool(portal_settings()[0])}


@router.post("/models")
async def send_model(
    user: UserDep,
    deal: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
    name: Annotated[str, Form()] = "",
    publish: Annotated[bool, Form()] = False,
):
    url, token = portal_settings()
    if not url:
        raise ServiceError(503, "The link with the client portal is not set up (PORTAL_URL and PORTAL_API_TOKEN).")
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
