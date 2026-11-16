"""GeoView routes: the server asks OSRM, keeps the order and the road path, and refuses bad input."""

import httpx
from test_auth import HEADERS, setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.features.geo import routing

A, B, C = {"lat": 45.5, "lng": -73.6}, {"lat": 45.6, "lng": -73.5}, {"lat": 45.4, "lng": -73.7}
GEOMETRY = {"coordinates": [[-73.6, 45.5], [-73.7, 45.4], [-73.5, 45.6]]}


class Answer:
    def __init__(self, status=200, body=None):
        self.status_code, self.body = status, body or {}

    def json(self):
        if self.body is None:
            raise ValueError("no json")
        return self.body


def fake(monkeypatch, *answers):
    calls, queue = [], list(answers)

    async def get(url, params=None, timeout=20):
        calls.append((url, params))
        current = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(current, Exception):
            raise current
        return current

    monkeypatch.setattr(routing, "get", get)
    monkeypatch.setattr(routing, "GAP", 0)
    routing._cache.clear()
    return calls


def post(client, **body):
    return client.post("/api/geo/route", json=body, headers=HEADERS)


TRIP = {
    "code": "Ok",
    "waypoints": [{"waypoint_index": 0}, {"waypoint_index": 2}, {"waypoint_index": 1}],
    "trips": [
        {
            "distance": 41234.6,
            "duration": 2710.2,
            "geometry": GEOMETRY,
            "legs": [{"distance": 20000.4, "duration": 1300}, {"distance": 21234.2, "duration": 1410.2}],
        }
    ],
}


def test_a_trip_is_optimised_with_a_fixed_start_and_end_and_kept_an_hour(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    calls = fake(monkeypatch, Answer(body=TRIP))
    result = post(client, points=[A, B, C]).json()
    # Point 2 (index 1) is visited last: its waypoint_index is 2.
    assert result["order"] == [0, 2, 1]
    assert result["distance_m"] == 41235 and result["duration_s"] == 2710
    assert result["legs"][0] == {"distance_m": 20000, "duration_s": 1300}
    assert result["path"][0] == [45.5, -73.6]  # [lat, lng], not GeoJSON's [lng, lat]
    url, params = calls[0]
    assert url == "https://router.project-osrm.org/trip/v1/driving/-73.6,45.5;-73.5,45.6;-73.7,45.4"
    assert params["source"] == "first" and params["destination"] == "last"
    assert params["roundtrip"] == "false" and params["geometries"] == "geojson"
    assert post(client, points=[A, B, C]).json() == result and len(calls) == 1


def test_a_round_trip_comes_back_to_the_start_and_a_fixed_order_is_kept(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    calls = fake(monkeypatch, Answer(body=TRIP))
    post(client, points=[A, B, C], roundtrip=True)
    assert calls[0][1]["roundtrip"] == "true" and "destination" not in calls[0][1]
    route = {"code": "Ok", "routes": [{"distance": 1000, "duration": 100, "geometry": GEOMETRY, "legs": []}]}
    calls = fake(monkeypatch, Answer(body=route))
    result = post(client, points=[A, B, C], optimize=False, roundtrip=True).json()
    assert result["order"] == [0, 1, 2]
    # The fixed route goes through the points as given, then back to the first one.
    assert calls[0][0].endswith("/route/v1/driving/-73.6,45.5;-73.5,45.6;-73.7,45.4;-73.6,45.5")


def test_bad_requests_and_strangers_never_reach_the_route_service(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    calls = fake(monkeypatch, Answer(body=TRIP))
    many = [{"lat": 45 + i / 100, "lng": -73} for i in range(26)]
    for body in (
        {"points": [A]},
        {"points": many},
        {"points": [A, {"lat": 91, "lng": 0}]},
        {"points": [A, {"lat": "x", "lng": 0}]},
        {},
    ):
        assert post(client, **body).status_code == 422
    assert not calls
    with client.__class__(app) as stranger:
        assert stranger.post("/api/geo/route", json={"points": [A, B]}, headers=HEADERS).status_code == 401


def test_route_service_problems_are_reported_plainly(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    fake(monkeypatch, Answer(status=200, body={"code": "NoRoute"}))
    refused = post(client, points=[A, B])
    assert refused.status_code == 422 and "No road route" in refused.json()["detail"]
    fake(monkeypatch, Answer(status=429, body={}))
    assert "busy" in post(client, points=[A, B]).json()["detail"]
    fake(monkeypatch, httpx.ConnectError("down"))
    assert post(client, points=[A, B]).status_code == 503
    fake(monkeypatch, Answer(status=200, body={"code": "Ok", "trips": [], "waypoints": []}))
    assert post(client, points=[A, B]).status_code == 502
