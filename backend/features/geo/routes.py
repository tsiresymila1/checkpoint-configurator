"""Saved GeoView routes: a start, stops and options, kept per user and shareable with the team."""

import time

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator
from sqlmodel import or_, select

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.geo.models import GeoRoute
from backend.features.projects.zoho_router import ZohoUser
from backend.features.users.models import User

router = APIRouter(prefix="/routes", tags=["geo"])

MAX_ROUTES_PER_USER = 50


class RoutePoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    label: str = Field(default="", max_length=120)


class RouteStop(RoutePoint):
    key: str = Field(min_length=1, max_length=120)
    name: str = Field(max_length=300)
    address: str = Field(default="", max_length=300)


class RouteData(BaseModel):
    start: RoutePoint | None = None
    stops: list[RouteStop] = Field(max_length=24)
    roundtrip: bool = False
    optimize: bool = True


class RouteSummary(BaseModel):
    distance_m: int = Field(ge=0, le=100_000_000)
    duration_s: int = Field(ge=0, le=10_000_000)


class RouteIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    data: RouteData
    summary: RouteSummary | None = None
    shared: bool = False

    @field_validator("name")
    @classmethod
    def trimmed(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("A route needs a name.")
        return value


def listing(route: GeoRoute, user_id: str, owners: dict[str, str]) -> dict:
    return {
        "id": route.id,
        "name": route.name,
        "owner": owners.get(route.owner_id, ""),
        "mine": route.owner_id == user_id,
        "shared": route.shared,
        "stops": len(route.data.get("stops", [])),
        "summary": route.summary or None,
        "updated_at": route.updated_at,
    }


def readable(session, route_id: str, user_id: str) -> GeoRoute:
    route = session.get(GeoRoute, route_id)
    if not route or (route.owner_id != user_id and not route.shared):
        raise ServiceError(404, "This route does not exist.")
    return route


def owned(session, route_id: str, user_id: str) -> GeoRoute:
    route = readable(session, route_id, user_id)
    if route.owner_id != user_id:
        raise ServiceError(403, "Only the owner of a route can change it. Save a copy instead.")
    return route


@router.get("")
def list_routes(user: ZohoUser, session: SessionDep):
    """The user's routes and the routes the team shares, most recent first (without their stops)."""
    rows = session.exec(
        select(GeoRoute)
        .where(or_(GeoRoute.owner_id == user.id, GeoRoute.shared.is_(True)))
        .order_by(GeoRoute.updated_at.desc())
    ).all()
    owners = {
        u.id: u.name
        for u in session.exec(select(User).where(User.id.in_({r.owner_id for r in rows}))).all()
    }
    return [listing(row, user.id, owners) for row in rows]


@router.get("/{route_id}")
def read_route(route_id: str, user: ZohoUser, session: SessionDep):
    route = readable(session, route_id, user.id)
    return {**listing(route, user.id, {}), "data": route.data}


@router.post("")
def create_route(body: RouteIn, user: ZohoUser, session: SessionDep):
    count = len(session.exec(select(GeoRoute.id).where(GeoRoute.owner_id == user.id)).all())
    if count >= MAX_ROUTES_PER_USER:
        raise ServiceError(409, f"You can keep {MAX_ROUTES_PER_USER} routes: delete one first.")
    route = GeoRoute(
        owner_id=user.id,
        name=body.name,
        data=body.data.model_dump(),
        summary=body.summary.model_dump() if body.summary else {},
        shared=body.shared,
    )
    session.add(route)
    session.commit()
    return listing(route, user.id, {user.id: user.name})


@router.put("/{route_id}")
def update_route(route_id: str, body: RouteIn, user: ZohoUser, session: SessionDep):
    route = owned(session, route_id, user.id)
    route.name = body.name
    route.data = body.data.model_dump()
    route.summary = body.summary.model_dump() if body.summary else {}
    route.shared = body.shared
    route.updated_at = time.time()
    session.add(route)
    session.commit()
    return listing(route, user.id, {user.id: user.name})


@router.delete("/{route_id}", status_code=204)
def delete_route(route_id: str, user: ZohoUser, session: SessionDep):
    session.delete(owned(session, route_id, user.id))
    session.commit()
