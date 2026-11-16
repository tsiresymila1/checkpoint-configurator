"""Routes between CRM addresses for GeoView, calculated by OSRM (OpenStreetMap road data, no key).

The public OSRM server is a shared demo: the server sends at most one request at a time, spaced out,
for at most 25 points, and keeps each answer for an hour. A route is only a planning aid (car profile,
usual speeds, no traffic).
"""

import asyncio
import time

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, Field

from backend.core.errors import ServiceError
from backend.features.geo.upstream import get
from backend.features.projects.zoho_router import ZohoUser

router = APIRouter(prefix="/route", tags=["geo"])

OSRM_URL = "https://router.project-osrm.org"
MAX_POINTS = 25
MAX_PATH_POINTS = 1500
ROUTE_SECONDS = 3600
MAX_CACHED = 200
GAP = 1.0

_gate = asyncio.Lock()
_last = 0.0
_cache: dict[tuple, tuple[float, dict]] = {}


class Point(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class RouteRequest(BaseModel):
    points: list[Point] = Field(min_length=2, max_length=MAX_POINTS)
    optimize: bool = True
    roundtrip: bool = False


def thin(path: list[list[float]]) -> list[list[float]]:
    if len(path) <= MAX_PATH_POINTS:
        return path
    step = len(path) / MAX_PATH_POINTS
    kept = [path[int(i * step)] for i in range(MAX_PATH_POINTS)]
    return kept[:-1] + [path[-1]]


def clean(trip: dict, order: list[int]) -> dict:
    coordinates = trip.get("geometry", {}).get("coordinates", [])
    return {
        "order": order,
        "distance_m": round(float(trip.get("distance", 0))),
        "duration_s": round(float(trip.get("duration", 0))),
        "legs": [
            {
                "distance_m": round(float(leg.get("distance", 0))),
                "duration_s": round(float(leg.get("duration", 0))),
            }
            for leg in trip.get("legs", [])
        ],
        # GeoJSON is [lng, lat]; the map wants [lat, lng].
        "path": thin([[c[1], c[0]] for c in coordinates if len(c) >= 2]),
    }


@router.post("")
async def plan(body: RouteRequest, user: ZohoUser):
    """The road route through the points, in the best order when `optimize` is set (the first point
    stays the start; with `roundtrip` the route comes back to it, otherwise the last point stays the
    end). Returns {order, distance_m, duration_s, legs, path}: `order` lists the input points in
    travel order."""
    global _last
    points = [(round(p.lat, 5), round(p.lng, 5)) for p in body.points]
    key = (tuple(points), body.optimize, body.roundtrip)
    known = _cache.get(key)
    if known and time.time() - known[0] < ROUTE_SECONDS:
        return known[1]
    coordinates = ";".join(f"{lng},{lat}" for lat, lng in points)
    common = {"overview": "full", "geometries": "geojson", "steps": "false"}
    if body.optimize:
        url = f"{OSRM_URL}/trip/v1/driving/{coordinates}"
        params = {**common, "source": "first", "roundtrip": str(body.roundtrip).lower()}
        if not body.roundtrip:
            params["destination"] = "last"
    else:
        # The order is kept; a round trip simply goes back to the first point.
        if body.roundtrip:
            coordinates += f";{points[0][1]},{points[0][0]}"
        url = f"{OSRM_URL}/route/v1/driving/{coordinates}"
        params = common
    async with _gate:
        wait = _last + GAP - time.monotonic()
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            answer = await get(url, params, timeout=25)
        except httpx.HTTPError:
            raise ServiceError(503, "The route service could not be reached. Try again in a minute.") from None
        finally:
            _last = time.monotonic()
    if answer.status_code == 429 or answer.status_code >= 500:
        raise ServiceError(503, "The route service is busy. Try again in a minute.")
    try:
        data = answer.json()
    except ValueError:
        raise ServiceError(502, "The route service sent an answer that could not be read.") from None
    if answer.status_code != 200 or data.get("code") != "Ok":
        raise ServiceError(
            422,
            "No road route links these points (one may be far from any road, or on an island).",
        )
    if body.optimize:
        trips = data.get("trips") or []
        waypoints = data.get("waypoints") or []
        if not trips or len(waypoints) != len(points):
            raise ServiceError(502, "The route service sent an unexpected answer.")
        order = sorted(range(len(points)), key=lambda i: waypoints[i].get("waypoint_index", i))
        result = clean(trips[0], order)
    else:
        routes = data.get("routes") or []
        if not routes:
            raise ServiceError(502, "The route service sent an unexpected answer.")
        result = clean(routes[0], list(range(len(points))))
    if len(_cache) >= MAX_CACHED:
        _cache.clear()
    _cache[key] = (time.time(), result)
    return result
