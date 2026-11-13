"""GeoView's map tiles and address lookups go through the server, which asks OpenStreetMap properly."""

import os
import time

import httpx
from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.features.geo import router as geo


class Answer:
    def __init__(self, status=200, body=b"png", kind="image/png", rows=None):
        self.status_code, self.content, self.headers = (
            status,
            body,
            {"content-type": kind},
        )
        self.rows = rows

    def json(self):
        return self.rows


def fake(monkeypatch, *answers):
    calls = []
    queue = list(answers)

    async def upstream(url, params=None):
        calls.append((url, params, time.monotonic()))
        answer = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(geo, "upstream", upstream)
    geo._searches.clear()
    geo._search_last = 0.0
    return calls


def test_a_tile_is_fetched_once_kept_on_disk_and_only_for_signed_in_users(
    workspace, monkeypatch
):
    app, client = workspace
    setup(client)
    calls = fake(monkeypatch, Answer(body=b"\x89PNG-tile"))
    first = client.get("/api/geo/tiles/3/2/1.png")
    assert first.status_code == 200 and first.content == b"\x89PNG-tile"
    assert first.headers["content-type"] == "image/png"
    assert "private" in first.headers["cache-control"]
    assert calls[0][0] == "https://tile.openstreetmap.org/3/2/1.png"
    assert (app.state.settings.data_dir / "tile-cache" / "3" / "2" / "1.png").is_file()
    # The second request is answered from the disk: OpenStreetMap is not asked again.
    assert client.get("/api/geo/tiles/3/2/1.png").content == b"\x89PNG-tile"
    assert len(calls) == 1
    # Nobody gets tiles without signing in.
    with client.__class__(app) as stranger:
        assert stranger.get("/api/geo/tiles/3/2/1.png").status_code == 401


def test_only_real_tiles_are_asked_and_refusals_are_not_kept(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    calls = fake(monkeypatch, Answer(status=403, body=b"blocked", kind="text/html"))
    for bad in ("20/0/0", "3/8/0", "3/0/8", "-1/0/0", "3/a/0"):
        assert client.get(f"/api/geo/tiles/{bad}.png").status_code in (404, 422)
    assert not calls
    refused = client.get("/api/geo/tiles/3/1/1.png")
    assert refused.status_code == 502 and "refused" in refused.json()["detail"]
    assert not (
        app.state.settings.data_dir / "tile-cache" / "3" / "1" / "1.png"
    ).exists()
    # An old tile still serves when the map server fails: better than a hole in the map.
    old = app.state.settings.data_dir / "tile-cache" / "3" / "4" / "4.png"
    old.parent.mkdir(parents=True)
    old.write_bytes(b"old-tile")
    week = time.time() - geo.TILE_SECONDS - 60
    os.utime(old, (week, week))
    monkeypatch.setattr(
        geo,
        "upstream",
        lambda *a, **k: (_ for _ in ()).throw(httpx.ConnectError("down")),
    )
    assert client.get("/api/geo/tiles/3/4/4.png").content == b"old-tile"


def test_the_server_identifies_itself_to_openstreetmap(monkeypatch):
    monkeypatch.delenv("GEOVIEW_CONTACT", raising=False)
    assert geo.user_agent() == "CPG-Studio-GeoView/1.0"
    monkeypatch.setenv("GEOVIEW_CONTACT", "https://example.com")
    assert geo.user_agent() == "CPG-Studio-GeoView/1.0 (https://example.com)"


def test_address_search_is_cached_spaced_and_validated(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0.3)
    rows = [
        {"lat": "45.5", "lon": "-73.57", "display_name": "Montréal, Québec, Canada"},
        {"lat": "bad", "lon": "0", "display_name": "ignored"},
    ]
    calls = fake(monkeypatch, Answer(kind="application/json", rows=rows))
    found = client.get("/api/geo/search", params={"q": "Montreal"}).json()
    assert found == [{"lat": 45.5, "lng": -73.57, "label": "Montréal, Québec, Canada"}]
    assert calls[0][0] == "https://nominatim.openstreetmap.org/search"
    assert calls[0][1] == {"format": "jsonv2", "limit": 5, "q": "Montreal"}
    # The same question is not asked twice.
    assert client.get("/api/geo/search", params={"q": " montreal "}).json() == found
    assert len(calls) == 1
    # A different one waits for the allowed gap since the previous request.
    client.get("/api/geo/search", params={"q": "Laval Quebec"})
    assert len(calls) == 2 and calls[1][2] - calls[0][2] >= 0.29
    assert client.get("/api/geo/search", params={"q": "ab"}).status_code == 422
    assert client.get("/api/geo/search", params={"q": "x" * 201}).status_code == 422


def test_a_busy_or_failing_address_service_is_reported_plainly(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    fake(monkeypatch, Answer(status=429, kind="text/html"))
    busy = client.get("/api/geo/search", params={"q": "Montreal"})
    assert busy.status_code == 503 and "busy" in busy.json()["detail"]
    fake(monkeypatch, httpx.ConnectError("down"))
    assert client.get("/api/geo/search", params={"q": "Laval"}).status_code == 502
