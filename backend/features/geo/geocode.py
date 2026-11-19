"""Where CRM addresses are, kept on the server for everybody.

The browser asks for a batch of addresses. Known ones are answered from the database at once; unknown
ones are looked up in OpenStreetMap's address service (one a second, with simpler versions of the
address when the whole one is not found), or by the browser itself when it has a Google Maps key
(then the answers are sent back to be kept). A request never lasts long: what could not be done in
time is returned as `pending` and the browser asks again.
"""

import asyncio
import logging
import time
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.geo.models import Geocode
from backend.features.projects.zoho_router import ZohoUser

logger = logging.getLogger("checkpoint.geocode")
router = APIRouter(prefix="/geocode", tags=["geo"])

BUDGET_SECONDS = 9.0
NOT_FOUND_SECONDS = 7 * 24 * 3600
MAX_VARIANTS = 3
MAX_QUEUE = 8000


def normalize(address: str) -> str:
    return " ".join(address.lower().split())[:300]


def variants(address: str) -> list[tuple[str, str]]:
    """The address, then simpler versions: without the street, then only the last three parts
    (usually state or province, postal code and country). A part repeated in the address (a postal
    code typed twice) is kept once."""
    parts: list[str] = []
    for part in (p.strip() for p in address.split(",")):
        if part and part.lower() not in (p.lower() for p in parts):
            parts.append(part)
    found = [(", ".join(parts) or " ".join(address.split()), "address")]
    if len(parts) >= 3:
        found.append((", ".join(parts[1:]), "area"))
    if len(parts) >= 4:
        found.append((", ".join(parts[-3:]), "area"))
    unique: list[tuple[str, str]] = []
    for text, precision in found:
        if all(text.lower() != other.lower() for other, _ in unique):
            unique.append((text, precision))
    return unique[:MAX_VARIANTS]


def answer(row: Geocode) -> dict | None:
    if not row.found or row.lat is None or row.lng is None:
        return None
    return {"lat": row.lat, "lng": row.lng, "label": row.label, "precision": row.precision}


async def resolve(address: str) -> tuple[dict, str] | None:
    # Imported here: the router module includes this one.
    from backend.features.geo.router import find

    for text, precision in variants(address):
        hits = await find(text, 1)
        if hits:
            return hits[0], precision
    return None


class Lookup(BaseModel):
    addresses: list[str] = Field(min_length=1, max_length=12)
    # False = only what the server already knows (the browser resolves the rest, e.g. with Google).
    resolve: bool = True


@router.post("")
async def geocode(body: Lookup, user: ZohoUser, session: SessionDep):
    """{results: {address: {lat, lng, label, precision} | null}, pending: [address], error}. `null`
    means the address is known not to be found; `pending` was not done yet (ask again)."""
    results: dict[str, dict | None] = {}
    pending: list[str] = []
    error = ""
    deadline = time.monotonic() + BUDGET_SECONDS
    for address in dict.fromkeys(a.strip()[:300] for a in body.addresses):
        key = normalize(address)
        if len(key) < 3:
            results[address] = None
            continue
        row = session.get(Geocode, key)
        if row and (row.found or time.time() - row.created_at < NOT_FOUND_SECONDS):
            results[address] = answer(row)
            continue
        if not body.resolve or error or time.monotonic() > deadline:
            pending.append(address)
            continue
        try:
            outcome = await resolve(address)
        except ServiceError as exc:
            error = str(exc.detail)
            pending.append(address)
            continue
        results[address] = answer(remember(session, key, outcome))
    if error and not results:
        raise ServiceError(503, error)
    return {"results": results, "pending": pending, "error": error}


class Stored(BaseModel):
    address: str = Field(min_length=3, max_length=300)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    label: str = Field(default="", max_length=300)
    precision: Literal["address", "area"] = "address"


class Store(BaseModel):
    items: list[Stored] = Field(min_length=1, max_length=100)


@router.post("/store")
def store(body: Store, user: ZohoUser, session: SessionDep):
    """Keep addresses the browser located with Google Maps, so nobody asks for them again."""
    saved = 0
    for item in body.items:
        key = normalize(item.address)
        found = item.lat is not None and item.lng is not None
        old = session.get(Geocode, key)
        if old and old.found and not found:
            continue  # never replace a known place by "not found"
        session.merge(
            Geocode(
                key=key, found=found, lat=item.lat, lng=item.lng, label=item.label,
                precision=item.precision, source="google",
            )
        )
        saved += 1
    session.commit()
    return {"saved": saved}


# ---------------------------------------------------------------------------------------------------
# Many addresses at once (the whole CRM on the map): looked up in the database, the rest located in the
# background, one at a time, by a worker that goes on whether or not a browser is open.

MAX_ATTEMPTS = 4  # a busy service is tried again this many times before the address is left for later
RETRY_SECONDS = 30

_queue: dict[str, str] = {}  # normalized address -> address, in the order it was asked for
_attempts: dict[str, int] = {}
_worker: asyncio.Task | None = None


def is_known(row: Geocode | None) -> bool:
    return row is not None and (row.found or time.time() - row.created_at < NOT_FOUND_SECONDS)


def remember(session, key: str, outcome: tuple[dict, str] | None) -> Geocode:
    if outcome:
        hit, precision = outcome
        row = Geocode(
            key=key, found=True, lat=hit["lat"], lng=hit["lng"],
            label=hit["label"], precision=precision, source="osm",
        )
    else:
        row = Geocode(key=key, found=False, source="osm")
    session.merge(row)
    session.commit()
    return row


def rows_for(session, keys: list[str]) -> dict[str, Geocode]:
    found: dict[str, Geocode] = {}
    for start in range(0, len(keys), 400):
        chunk = keys[start : start + 400]
        for row in session.exec(select(Geocode).where(Geocode.key.in_(chunk))).all():
            found[row.key] = row
    return found


async def work(engine) -> None:
    global _worker
    try:
        while _queue:
            key = next(iter(_queue))
            address = _queue[key]
            with Session(engine) as session:
                if is_known(session.get(Geocode, key)):
                    _queue.pop(key, None)
                    continue
                try:
                    outcome = await resolve(address)
                except ServiceError:
                    _attempts[key] = _attempts.get(key, 0) + 1
                    if _attempts[key] >= MAX_ATTEMPTS:
                        _queue.pop(key, None)
                        _attempts.pop(key, None)
                    else:
                        await asyncio.sleep(RETRY_SECONDS)
                    continue
                remember(session, key, outcome)
            _queue.pop(key, None)
            _attempts.pop(key, None)
    except Exception:  # The worker is started again by the next request.
        logger.exception("Address worker stopped")
    finally:
        _worker = None


def start_worker(engine) -> None:
    global _worker
    if _queue and (_worker is None or _worker.done()):
        _worker = asyncio.create_task(work(engine))


class Many(BaseModel):
    addresses: list[str] = Field(min_length=1, max_length=600)


class Everything(BaseModel):
    addresses: list[str] = Field(min_length=1, max_length=6000)


@router.post("/lookup")
def lookup(body: Many, user: ZohoUser, session: SessionDep):
    """What the database already knows about these addresses (no lookup is started):
    {results: {address: {lat, lng, label, precision} | null}, queued}. An address that is missing from
    `results` is not known yet; `null` means it is known not to be found."""
    keys = {a: normalize(a) for a in dict.fromkeys(a.strip()[:300] for a in body.addresses)}
    rows = rows_for(session, [k for k in set(keys.values()) if len(k) >= 3])
    results: dict[str, dict | None] = {}
    for address, key in keys.items():
        if len(key) < 3:
            results[address] = None
        elif is_known(rows.get(key)):
            results[address] = answer(rows[key])
    return {"results": results, "queued": len(_queue)}


@router.post("/queue")
async def queue(body: Everything, user: ZohoUser, session: SessionDep, request: Request):
    """Has the unknown addresses located in the background (one a second, the way they were asked for).
    {queued, known}: how many are waiting in all, and how many of these were already known."""
    keys = {normalize(a): a.strip()[:300] for a in body.addresses}
    rows = rows_for(session, [k for k in keys if len(k) >= 3])
    known = 0
    for key, address in keys.items():
        if len(key) < 3 or is_known(rows.get(key)):
            known += 1
        elif key not in _queue and len(_queue) < MAX_QUEUE:
            _queue[key] = address
    start_worker(request.app.state.engine)
    return {"queued": len(_queue), "known": known}
