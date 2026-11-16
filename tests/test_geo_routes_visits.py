"""Saved routes and the visit log: per user, readable by the team when shared, changed only by the author."""

from test_auth import ADMIN, HEADERS, MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414

START = {"lat": 45.5, "lng": -73.6, "label": "Office"}
STOPS = [
    {"key": "Accounts-1", "name": "Redstone Foods", "address": "1 Main St", "lat": 45.6, "lng": -73.7},
    {"key": "Accounts-2", "name": "Bartell Global", "address": "2 Main St", "lat": 45.4, "lng": -73.5},
]
ROUTE = {
    "name": "  Monday   round ",
    "data": {"start": START, "stops": STOPS, "roundtrip": True, "optimize": True},
    "summary": {"distance_m": 41235, "duration_s": 2710},
}
VISIT = {
    "record_key": "Accounts-1",
    "module": "Accounts",
    "record_name": "Redstone Foods",
    "address": "1 Main St",
    "lat": 45.6,
    "lng": -73.7,
    "planned_for": "2026-11-17",
}


def second_user(client):
    """An admin creates a member who may use Zoho tools, then the member signs in (the admin signs out)."""
    assert client.post("/api/users", json={**MEMBER, "tools": ["chat"]}).status_code == 200
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json=MEMBER).status_code == 200


def sign_in_admin(client):
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]}).status_code == 200


def test_a_route_is_saved_listed_loaded_changed_and_deleted_by_its_owner(workspace):
    _, client = workspace
    setup(client)
    saved = client.post("/api/geo/routes", json=ROUTE).json()
    assert saved["name"] == "Monday round" and saved["mine"] and not saved["shared"] and saved["stops"] == 2
    listed = client.get("/api/geo/routes").json()
    assert [r["id"] for r in listed] == [saved["id"]] and "data" not in listed[0]
    full = client.get(f"/api/geo/routes/{saved['id']}").json()
    assert full["data"]["stops"][0]["name"] == "Redstone Foods" and full["data"]["roundtrip"] is True
    changed = client.put(f"/api/geo/routes/{saved['id']}", json={**ROUTE, "name": "Tuesday", "shared": True}).json()
    assert changed["name"] == "Tuesday" and changed["shared"]
    assert client.delete(f"/api/geo/routes/{saved['id']}").status_code == 204
    assert client.get("/api/geo/routes").json() == []
    assert client.get(f"/api/geo/routes/{saved['id']}").status_code == 404


def test_a_shared_route_is_readable_by_the_team_but_only_changed_by_its_owner(workspace):
    _, client = workspace
    setup(client)
    private = client.post("/api/geo/routes", json=ROUTE).json()
    shared = client.post("/api/geo/routes", json={**ROUTE, "name": "Team route", "shared": True}).json()
    second_user(client)
    visible = {r["id"]: r for r in client.get("/api/geo/routes").json()}
    assert set(visible) == {shared["id"]} and visible[shared["id"]]["mine"] is False
    assert visible[shared["id"]]["owner"] == ADMIN["name"]
    assert client.get(f"/api/geo/routes/{shared['id']}").json()["data"]["stops"]
    assert client.get(f"/api/geo/routes/{private['id']}").status_code == 404
    assert client.put(f"/api/geo/routes/{shared['id']}", json=ROUTE).status_code == 403
    assert client.delete(f"/api/geo/routes/{shared['id']}").status_code == 403
    assert client.put(f"/api/geo/routes/{private['id']}", json=ROUTE).status_code == 404
    # The member keeps their own copy.
    copy = client.post("/api/geo/routes", json={**ROUTE, "name": "My copy"}).json()
    assert copy["mine"] and len(client.get("/api/geo/routes").json()) == 2


def test_bad_routes_are_refused(workspace):
    _, client = workspace
    setup(client)
    many = [{**STOPS[0], "key": f"Accounts-{i}"} for i in range(25)]
    for bad in (
        {**ROUTE, "name": "   "},
        {**ROUTE, "name": "x" * 121},
        {**ROUTE, "data": {**ROUTE["data"], "stops": many}},
        {**ROUTE, "data": {**ROUTE["data"], "stops": [{**STOPS[0], "lat": 95}]}},
        {**ROUTE, "summary": {"distance_m": -1, "duration_s": 5}},
        {"name": "No data"},
    ):
        assert client.post("/api/geo/routes", json=bad).status_code == 422
    for i in range(50):
        assert client.post("/api/geo/routes", json={**ROUTE, "name": f"Route {i}"}).status_code == 200
    assert client.post("/api/geo/routes", json=ROUTE).status_code == 409


def test_visits_are_planned_checked_in_and_read_by_the_team(workspace):
    _, client = workspace
    setup(client)
    planned = client.post("/api/geo/visits", json={"items": [VISIT, {**VISIT, "record_key": "Accounts-2", "record_name": "Bartell", "planned_for": "2026-11-16"}]}).json()
    assert [v["status"] for v in planned] == ["planned", "planned"] and planned[0]["mine"]
    # Planned visits come soonest first.
    assert [v["record_key"] for v in client.get("/api/geo/visits").json()] == ["Accounts-2", "Accounts-1"]
    visit_id = planned[0]["id"]
    done = client.patch(
        f"/api/geo/visits/{visit_id}",
        json={"status": "done", "outcome": "visited", "note": "  Met the manager.  ", "check_in": {"lat": 45.61, "lng": -73.71}},
    ).json()
    assert done["status"] == "done" and done["outcome"] == "visited" and done["note"] == "Met the manager."
    assert done["checked_in_at"] and done["check_in_lat"] == 45.61
    by_record = client.get("/api/geo/visits", params={"record_key": "Accounts-1"}).json()
    assert [v["id"] for v in by_record] == [visit_id]
    assert [v["status"] for v in client.get("/api/geo/visits", params={"status": "planned"}).json()] == ["planned"]
    # Logging a visit straight away (no plan) works too.
    logged = client.post("/api/geo/visits", json={"items": [{**VISIT, "planned_for": "", "status": "done", "outcome": "no_answer"}]}).json()[0]
    assert logged["checked_in_at"] and logged["status"] == "done"
    second_user(client)
    seen = client.get("/api/geo/visits").json()
    assert len(seen) == 3 and all(not v["mine"] for v in seen) and seen[0]["owner"] == ADMIN["name"]
    assert client.patch(f"/api/geo/visits/{visit_id}", json={"note": "hijack"}).status_code == 403
    assert client.delete(f"/api/geo/visits/{visit_id}").status_code == 403
    assert client.get("/api/geo/visits", params={"only_mine": True}).json() == []
    sign_in_admin(client)
    assert client.delete(f"/api/geo/visits/{visit_id}").status_code == 204
    assert client.patch(f"/api/geo/visits/{visit_id}", json={"note": "gone"}).status_code == 404


def test_bad_visits_are_refused_and_strangers_see_nothing(workspace):
    app, client = workspace
    setup(client)
    for bad in (
        {"items": []},
        {"items": [{**VISIT, "module": "Contacts"}]},
        {"items": [{**VISIT, "planned_for": "tomorrow"}]},
        {"items": [{**VISIT, "outcome": "great"}]},
        {"items": [{**VISIT, "note": "x" * 2001}]},
        {"items": [{**VISIT, "lat": 120}]},
        {"items": [{**VISIT}] * 31},
    ):
        assert client.post("/api/geo/visits", json=bad).status_code == 422
    with client.__class__(app) as stranger:
        assert stranger.get("/api/geo/visits").status_code == 401
        assert stranger.get("/api/geo/routes").status_code == 401
        assert stranger.post("/api/geo/routes", json=ROUTE, headers=HEADERS).status_code == 401
