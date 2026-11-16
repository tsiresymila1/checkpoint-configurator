import time
from uuid import uuid4

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class Geocode(SQLModel, table=True):
    """Where an address is, kept for everybody: an address is asked to a map service only once.

    `found` is False when no service knew the address (kept for a week so it is not asked again at
    once). `precision` is "address" when the whole address was found and "area" when only a
    simpler version (without the street) was, so the point is approximate."""

    __tablename__ = "geocodes"
    key: str = Field(primary_key=True, max_length=300)
    found: bool = True
    lat: float | None = None
    lng: float | None = None
    label: str = ""
    precision: str = "address"
    source: str = "osm"
    created_at: float = Field(default_factory=time.time)


class GeoRoute(SQLModel, table=True):
    """A route planned in GeoView: a start, stops and options. Shared routes can be read (and copied)
    by the whole team; only the owner changes or deletes one."""

    __tablename__ = "geo_routes"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    owner_id: str = Field(index=True, foreign_key="users.id")
    name: str
    data: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    summary: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    shared: bool = False
    created_at: float = Field(default_factory=time.time)
    updated_at: float = Field(default_factory=time.time)


class GeoVisit(SQLModel, table=True):
    """A field visit to a CRM record: planned, then checked in with an outcome and a note. The log
    lives here (the CRM connection is read-only); the team can read it, only its author changes it."""

    __tablename__ = "geo_visits"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    owner_id: str = Field(index=True, foreign_key="users.id")
    record_key: str = Field(index=True)  # "<module>-<CRM record id>"
    module: str
    record_name: str
    address: str = ""
    lat: float | None = None
    lng: float | None = None
    status: str = Field(default="planned", index=True)  # planned | done
    planned_for: str = ""  # YYYY-MM-DD or ""
    route_id: str | None = None
    outcome: str = ""
    note: str = ""
    checked_in_at: float | None = None
    check_in_lat: float | None = None
    check_in_lng: float | None = None
    created_at: float = Field(default_factory=time.time)
    updated_at: float = Field(default_factory=time.time)
