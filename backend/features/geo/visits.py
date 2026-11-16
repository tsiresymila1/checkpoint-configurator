"""The log of field visits: planned from a route or a record, then checked in with an outcome and a note.

The CRM connection is read-only, so the log lives here. The team can read every visit (to see who was
at a customer and when); only the author changes or deletes one.
"""

import time
from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlmodel import select

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.geo.models import GeoVisit
from backend.features.projects.zoho_router import ZohoUser
from backend.features.users.models import User

router = APIRouter(prefix="/visits", tags=["geo"])

DATE = r"^(\d{4}-\d{2}-\d{2})?$"
OUTCOMES = ("", "visited", "no_answer", "follow_up", "not_interested")
Outcome = Literal["", "visited", "no_answer", "follow_up", "not_interested"]
MAX_LISTED = 200


class CheckIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class VisitIn(BaseModel):
    record_key: str = Field(min_length=1, max_length=120)
    module: Literal["Accounts", "Deals", "Vendors"]
    record_name: str = Field(min_length=1, max_length=300)
    address: str = Field(default="", max_length=300)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    planned_for: str = Field(default="", pattern=DATE)
    route_id: str | None = Field(default=None, max_length=60)
    status: Literal["planned", "done"] = "planned"
    outcome: Outcome = ""
    note: str = Field(default="", max_length=2000)
    check_in: CheckIn | None = None


class VisitBatch(BaseModel):
    items: list[VisitIn] = Field(min_length=1, max_length=30)


class VisitPatch(BaseModel):
    status: Literal["planned", "done"] | None = None
    outcome: Outcome | None = None
    note: str | None = Field(default=None, max_length=2000)
    planned_for: str | None = Field(default=None, pattern=DATE)
    check_in: CheckIn | None = None


def finish(visit: GeoVisit, check_in: CheckIn | None) -> None:
    """A visit marked done is checked in now, where the browser says the visit happened."""
    if visit.status == "done" and visit.checked_in_at is None:
        visit.checked_in_at = time.time()
    if check_in and visit.status == "done":
        visit.check_in_lat, visit.check_in_lng = check_in.lat, check_in.lng


def present(visit: GeoVisit, user_id: str, owners: dict[str, str]) -> dict:
    return {
        **visit.model_dump(),
        "owner": owners.get(visit.owner_id, ""),
        "mine": visit.owner_id == user_id,
    }


def owners_of(session, visits: list[GeoVisit]) -> dict[str, str]:
    ids = {v.owner_id for v in visits}
    return {u.id: u.name for u in session.exec(select(User).where(User.id.in_(ids))).all()} if ids else {}


def mine(session, visit_id: str, user_id: str) -> GeoVisit:
    visit = session.get(GeoVisit, visit_id)
    if not visit:
        raise ServiceError(404, "This visit does not exist.")
    if visit.owner_id != user_id:
        raise ServiceError(403, "Only the author of a visit can change it.")
    return visit


def build(item: VisitIn, user_id: str) -> GeoVisit:
    visit = GeoVisit(
        owner_id=user_id,
        record_key=item.record_key,
        module=item.module,
        record_name=item.record_name,
        address=item.address,
        lat=item.lat,
        lng=item.lng,
        planned_for=item.planned_for,
        route_id=item.route_id,
        status=item.status,
        outcome=item.outcome,
        note=item.note.strip(),
    )
    finish(visit, item.check_in)
    return visit


@router.get("")
def list_visits(
    user: ZohoUser,
    session: SessionDep,
    record_key: Annotated[str | None, Query(max_length=120)] = None,
    status: Literal["planned", "done"] | None = None,
    only_mine: bool = False,
):
    """Visits, planned ones first (soonest date), then done ones (latest first). Optionally one record's."""
    query = select(GeoVisit)
    if record_key:
        query = query.where(GeoVisit.record_key == record_key)
    if status:
        query = query.where(GeoVisit.status == status)
    if only_mine:
        query = query.where(GeoVisit.owner_id == user.id)
    rows = session.exec(query.order_by(GeoVisit.updated_at.desc()).limit(MAX_LISTED * 2)).all()
    planned = sorted((v for v in rows if v.status == "planned"), key=lambda v: (v.planned_for or "9999", v.created_at))
    done = [v for v in rows if v.status != "planned"]
    ordered = (planned + done)[:MAX_LISTED]
    owners = owners_of(session, ordered)
    return [present(v, user.id, owners) for v in ordered]


@router.post("")
def create_visits(body: VisitBatch, user: ZohoUser, session: SessionDep):
    """Plan or log one or several visits at once (a route's stops, or one check-in)."""
    created = [build(item, user.id) for item in body.items]
    session.add_all(created)
    session.commit()
    for visit in created:
        session.refresh(visit)  # a committed row is expired: reload it before it is written out
    return [present(v, user.id, {user.id: user.name}) for v in created]


@router.patch("/{visit_id}")
def update_visit(visit_id: str, body: VisitPatch, user: ZohoUser, session: SessionDep):
    visit = mine(session, visit_id, user.id)
    for field in ("status", "outcome", "planned_for"):
        value = getattr(body, field)
        if value is not None:
            setattr(visit, field, value)
    if body.note is not None:
        visit.note = body.note.strip()
    finish(visit, body.check_in)
    visit.updated_at = time.time()
    session.add(visit)
    session.commit()
    session.refresh(visit)
    return present(visit, user.id, {user.id: user.name})


@router.delete("/{visit_id}", status_code=204)
def delete_visit(visit_id: str, user: ZohoUser, session: SessionDep):
    session.delete(mine(session, visit_id, user.id))
    session.commit()
