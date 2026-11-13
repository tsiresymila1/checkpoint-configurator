"""Places around the map (restaurants, hotels, fuel, warehouses...) from OpenStreetMap, asked by the server.

The public Overpass service is shared: the server asks one query at a time, only for a city-sized area,
and keeps each answer for an hour. Nothing typed by the user reaches the query: the category is looked up
in a fixed table and the area is made of numbers.
"""

import asyncio
import re
import time
from typing import Annotated

import httpx
from fastapi import APIRouter, Query

from backend.core.errors import ServiceError
from backend.features.geo.upstream import post
from backend.features.projects.zoho_router import ZohoUser

router = APIRouter(prefix="/places", tags=["geo"])

# Public Overpass servers are often at capacity: the next one is tried when one is busy or silent.
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
ATTEMPT_SECONDS = (30, 12, 12)  # the main server is slow when busy: it gets the longest wait
BUSY = (429, 500, 502, 503, 504)
MAX_PLACES = 80
MAX_LAT_SPAN = 0.2
MAX_LNG_SPAN = 0.3
PLACE_SECONDS = 3600
MAX_CACHED = 300

# category -> (label, [(OSM key, regular expression for its values)])
CATEGORIES: dict[str, tuple[str, list[tuple[str, str]]]] = {
    "restaurant": ("Restaurant", [("amenity", "restaurant|fast_food|food_court")]),
    "cafe": ("Café", [("amenity", "cafe")]),
    "bar": ("Bar / pub", [("amenity", "bar|pub")]),
    "hotel": ("Hotel", [("tourism", "hotel|motel|hostel|guest_house")]),
    "fuel": ("Fuel station", [("amenity", "fuel|charging_station")]),
    "warehouse": (
        "Warehouse / industrial",
        [("building", "warehouse"), ("industrial", "warehouse|logistics"), ("office", "logistics")],
    ),
    "shop": ("Supermarket / shop", [("shop", "supermarket|convenience|mall|department_store")]),
    "bank": ("Bank / ATM", [("amenity", "bank|atm")]),
    "health": ("Pharmacy / health", [("amenity", "pharmacy|hospital|clinic")]),
}

_gate = asyncio.Lock()
_cache: dict[tuple, tuple[float, list[dict]]] = {}


def query_for(category: str, south: float, west: float, north: float, east: float) -> str:
    box = f"({south:.5f},{west:.5f},{north:.5f},{east:.5f})"
    parts = "".join(
        f'nwr["{key}"~"^({values})$"]{box};' for key, values in CATEGORIES[category][1]
    )
    return f"[out:json][timeout:25];({parts});out center {MAX_PLACES};"


def web_address(value: str) -> str:
    value = value.strip()
    if re.match(r"^https?://", value, re.IGNORECASE):
        return value[:300]
    return f"https://{value[:290]}" if re.match(r"^[\w.-]+\.[a-z]{2,}(/\S*)?$", value, re.IGNORECASE) else ""


def place_from(element: dict, category: str) -> dict | None:
    tags = element.get("tags") or {}
    center = element.get("center") or element
    try:
        lat, lng = float(center["lat"]), float(center["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    label = CATEGORIES[category][0]
    name = str(tags.get("name") or tags.get("brand") or tags.get("operator") or label)[:200]
    street = " ".join(
        str(tags[key]) for key in ("addr:housenumber", "addr:street") if tags.get(key)
    )
    address = ", ".join(
        part
        for part in (street, tags.get("addr:city"), tags.get("addr:state") or tags.get("addr:province"), tags.get("addr:postcode"))
        if part
    )[:300]
    kind = element.get("type", "node")
    return {
        "id": f"osm-{kind}-{element.get('id')}",
        "name": name,
        "category": label,
        "lat": lat,
        "lng": lng,
        "address": address,
        "phone": str(tags.get("phone") or tags.get("contact:phone") or "")[:60],
        "website": web_address(str(tags.get("website") or tags.get("contact:website") or "")),
        "hours": str(tags.get("opening_hours") or "")[:200],
        "details": " · ".join(
            str(tags[key]).replace(";", ", ").replace("_", " ")[:80]
            for key in ("cuisine", "brand", "operator")
            if tags.get(key) and tags.get(key) != name
        ),
        "osm_url": f"https://www.openstreetmap.org/{kind}/{element.get('id')}",
    }


@router.get("")
async def places(
    user: ZohoUser,
    category: Annotated[str, Query(max_length=30)],
    south: Annotated[float, Query(ge=-90, le=90)],
    north: Annotated[float, Query(ge=-90, le=90)],
    west: Annotated[float, Query(ge=-180, le=180)],
    east: Annotated[float, Query(ge=-180, le=180)],
):
    """Places of one category inside the visible area: [{id, name, category, lat, lng, address, phone,
    website, hours, details, osm_url}]."""
    if category not in CATEGORIES:
        raise ServiceError(422, "Unknown place category.")
    if north <= south or east <= west:
        raise ServiceError(422, "The map area is not valid.")
    if north - south > MAX_LAT_SPAN or east - west > MAX_LNG_SPAN:
        raise ServiceError(422, "Zoom in to a city to see places.")
    key = (category, round(south, 3), round(west, 3), round(north, 3), round(east, 3))
    known = _cache.get(key)
    if known and time.time() - known[0] < PLACE_SECONDS:
        return known[1]
    data = {"data": query_for(category, south, west, north, east)}
    answer = None
    async with _gate:
        for url, wait in zip(OVERPASS_URLS, ATTEMPT_SECONDS, strict=True):
            try:
                answer = await post(url, data, wait)
            except httpx.HTTPError:
                continue
            if answer.status_code not in BUSY:
                break
    if answer is None or answer.status_code in BUSY:
        raise ServiceError(503, "The places service is busy. Try again in a minute.")
    if answer.status_code != 200:
        raise ServiceError(502, f"The places service refused the request ({answer.status_code}).")
    try:
        elements = answer.json().get("elements", [])
    except ValueError:
        raise ServiceError(502, "The places service sent an answer that could not be read.") from None
    found, seen = [], set()
    for element in elements:
        place = place_from(element, category) if isinstance(element, dict) else None
        if place and place["id"] not in seen:
            seen.add(place["id"])
            found.append(place)
    found = found[:MAX_PLACES]
    if len(_cache) >= MAX_CACHED:
        _cache.clear()
    _cache[key] = (time.time(), found)
    return found
