"""Map tiles and address lookups for GeoView, asked by the server.

OpenStreetMap's public services block clients that do not identify themselves or ask too much, and
a browser can be one of them (the map then shows "Access blocked"). The server asks instead: with a
clear User-Agent, one address lookup per second at most, and the tiles kept on disk for a week.
"""

import asyncio
import time
from pathlib import Path
from typing import Annotated

import httpx
from fastapi import APIRouter, Query, Request, Response
from fastapi import Path as PathParam

from backend.core.errors import ServiceError
from backend.features.geo.geocode import router as geocode_router
from backend.features.geo.places import router as places_router
from backend.features.geo.repair import router as repair_router
from backend.features.geo.routes import router as routes_router
from backend.features.geo.routing import router as routing_router
from backend.features.geo.upstream import user_agent
from backend.features.geo.visits import router as visits_router
from backend.features.projects.zoho_router import ZohoUser

router = APIRouter(prefix="/geo", tags=["geo"])
router.include_router(geocode_router)
router.include_router(repair_router)
router.include_router(places_router)
router.include_router(routing_router)
router.include_router(routes_router)
router.include_router(visits_router)

TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
SEARCH_URL = "https://nominatim.openstreetmap.org/search"
MAX_ZOOM = 19
TILE_SECONDS = 7 * 24 * 3600
MAX_TILE_BYTES = 300_000
SEARCH_GAP = 1.1  # the public address service allows one request per second
SEARCH_SECONDS = 24 * 3600
MAX_SEARCHES = 500

_tiles = asyncio.Semaphore(2)  # the tile policy asks for at most two connections
_search_gate = asyncio.Lock()
_search_last = 0.0
_searches: dict[tuple[str, int], tuple[float, list[dict]]] = {}


async def upstream(url: str, params: dict | None = None) -> httpx.Response:
    async with httpx.AsyncClient(
        timeout=10, headers={"User-Agent": user_agent()}, follow_redirects=False
    ) as client:
        return await client.get(url, params=params)


def tile_path(request: Request, z: int, x: int, y: int) -> Path:
    # Integers only: nothing the user typed ends up in the path.
    return (
        request.app.state.settings.data_dir
        / "tile-cache"
        / str(z)
        / str(x)
        / f"{y}.png"
    )


@router.get("/tiles/{z}/{x}/{y}.png")
async def tile(
    request: Request,
    user: ZohoUser,
    z: Annotated[int, PathParam(ge=0, le=MAX_ZOOM)],
    x: Annotated[int, PathParam(ge=0)],
    y: Annotated[int, PathParam(ge=0)],
):
    if x >= 2**z or y >= 2**z:
        raise ServiceError(404, "This tile does not exist.")
    path = tile_path(request, z, x, y)
    headers = {
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
    }
    cached = path.read_bytes() if path.is_file() else None
    if cached and time.time() - path.stat().st_mtime < TILE_SECONDS:
        return Response(cached, media_type="image/png", headers=headers)
    try:
        async with _tiles:
            answer = await upstream(TILE_URL.format(z=z, x=x, y=y))
        body = answer.content
        if (
            answer.status_code != 200
            or not answer.headers.get("content-type", "").startswith("image/png")
            or len(body) > MAX_TILE_BYTES
        ):
            raise ServiceError(
                502, f"The map server refused the tile ({answer.status_code})."
            )
    except (httpx.HTTPError, ServiceError):
        if cached:  # An old tile is better than a hole in the map.
            return Response(cached, media_type="image/png", headers=headers)
        raise
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(body)
    temporary.replace(path)
    return Response(body, media_type="image/png", headers=headers)


async def spaced() -> None:
    global _search_last
    async with _search_gate:
        wait = _search_last + SEARCH_GAP - time.monotonic()
        if wait > 0:
            await asyncio.sleep(wait)
        _search_last = time.monotonic()


async def find(q: str, limit: int = 5) -> list[dict]:
    """Places for an address or a name from OpenStreetMap's address service: [{lat, lng, label}].
    One request a second at most; answers are kept for a day."""
    key = (" ".join(q.split()).lower(), limit)
    known = _searches.get(key)
    if known and time.time() - known[0] < SEARCH_SECONDS:
        return known[1]
    await spaced()
    try:
        answer = await upstream(
            SEARCH_URL, {"format": "jsonv2", "limit": limit, "q": q}
        )
    except httpx.HTTPError:
        raise ServiceError(502, "The address service could not be reached.") from None
    if answer.status_code == 429:
        raise ServiceError(503, "The address service is busy. Try again in a minute.")
    if answer.status_code != 200:
        raise ServiceError(
            502, f"The address service refused the request ({answer.status_code})."
        )
    hits = []
    for row in answer.json():
        try:
            hits.append(
                {
                    "lat": float(row["lat"]),
                    "lng": float(row["lon"]),
                    "label": str(row.get("display_name") or q)[:300],
                }
            )
        except (KeyError, TypeError, ValueError):
            continue
    if len(_searches) >= MAX_SEARCHES:
        _searches.clear()
    _searches[key] = (time.time(), hits)
    return hits


@router.get("/search")
async def search(
    user: ZohoUser,
    q: Annotated[str, Query(min_length=3, max_length=200)],
    limit: Annotated[int, Query(ge=1, le=5)] = 5,
):
    """Places for an address or a name: [{lat, lng, label}]. Sent when the user validates, never
    while typing (the public service forbids search-as-you-type)."""
    return await find(q, limit)
