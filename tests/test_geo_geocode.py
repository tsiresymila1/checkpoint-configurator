"""GeoView keeps where addresses are: known ones come from the database, unknown ones are looked up
once (with simpler versions of the address), and a request never lasts long."""

import time

import httpx
from test_auth import HEADERS, setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_geo import Answer, fake

from backend.features.geo import geocode as gc
from backend.features.geo import router as geo

FULL = "2600 Avenue Marie-Curie, Saint-laurent, Quebec, H4S 2C3, Canada"
HIT = [{"lat": "45.5", "lon": "-73.7", "display_name": "Saint-Laurent, Montréal, Québec, Canada"}]


def rows(*lists):
    return [Answer(kind="application/json", rows=r) for r in lists]


def ask(client, *addresses, resolve=True):
    return client.post(
        "/api/geo/geocode", json={"addresses": list(addresses), "resolve": resolve}, headers=HEADERS
    )


def test_an_address_is_looked_up_once_then_answered_from_the_database(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    calls = fake(monkeypatch, *rows(HIT))
    first = ask(client, FULL).json()
    assert first["pending"] == [] and first["error"] == ""
    assert first["results"][FULL] == {
        "lat": 45.5, "lng": -73.7, "label": "Saint-Laurent, Montréal, Québec, Canada", "precision": "address",
    }
    assert len(calls) == 1 and calls[0][1]["q"] == FULL
    # Even with the service's own memory emptied, the database answers (spelling and spacing do not matter).
    geo._searches.clear()
    again = ask(client, "  2600 avenue marie-curie,  Saint-laurent, QUEBEC, H4S 2C3, Canada").json()
    assert next(iter(again["results"].values()))["lat"] == 45.5 and len(calls) == 1


def test_a_simpler_address_is_tried_and_the_point_is_marked_approximate(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    calls = fake(monkeypatch, *rows([], HIT))
    found = ask(client, FULL).json()["results"][FULL]
    assert found["precision"] == "area" and found["lat"] == 45.5
    assert [c[1]["q"] for c in calls] == [FULL, "Saint-laurent, Quebec, H4S 2C3, Canada"]


def test_an_unknown_address_is_remembered_as_not_found_for_a_week(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    calls = fake(monkeypatch, *rows([]))
    assert ask(client, FULL).json()["results"][FULL] is None
    asked = len(calls)
    assert asked == 3  # the whole address, without the street, then the last three parts
    assert ask(client, FULL).json()["results"][FULL] is None and len(calls) == asked


def test_only_what_is_known_is_returned_when_the_browser_resolves_the_rest(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    calls = fake(monkeypatch, *rows(HIT))
    answer = ask(client, FULL, resolve=False).json()
    assert answer["results"] == {} and answer["pending"] == [FULL] and not calls


def test_a_busy_service_or_a_short_budget_leaves_the_rest_pending(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    fake(monkeypatch, *rows(HIT))
    ask(client, FULL)  # kept
    fake(monkeypatch, Answer(status=429, kind="text/html"))
    partial = ask(client, FULL, "1 Main Street, Laval, Quebec, Canada", "2 Main Street, Laval, Quebec, Canada").json()
    assert FULL in partial["results"] and len(partial["pending"]) == 2 and "busy" in partial["error"]
    alone = ask(client, "3 Main Street, Laval, Quebec, Canada")
    assert alone.status_code == 503
    fake(monkeypatch, httpx.ConnectError("down"))
    assert ask(client, "4 Main Street, Laval, Quebec, Canada").status_code == 503
    monkeypatch.setattr(gc, "BUDGET_SECONDS", -1)
    fake(monkeypatch, *rows(HIT))
    late = ask(client, "5 Main Street, Laval, Quebec, Canada").json()
    assert late["results"] == {} and len(late["pending"]) == 1


def test_google_answers_are_kept_and_never_replaced_by_not_found(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    saved = client.post(
        "/api/geo/geocode/store",
        json={"items": [{"address": FULL, "lat": 45.51, "lng": -73.71, "label": "Google", "precision": "address"}]},
        headers=HEADERS,
    )
    assert saved.json() == {"saved": 1}
    calls = fake(monkeypatch, *rows(HIT))
    assert ask(client, FULL).json()["results"][FULL]["lat"] == 45.51 and not calls
    client.post("/api/geo/geocode/store", json={"items": [{"address": FULL}]}, headers=HEADERS)
    assert ask(client, FULL).json()["results"][FULL]["lat"] == 45.51
    for bad in (
        {"items": []},
        {"items": [{"address": "ab", "lat": 1, "lng": 1}]},
        {"items": [{"address": FULL, "lat": 95, "lng": 1}]},
        {"items": [{"address": FULL, "lat": 1, "lng": 1, "precision": "exact"}]},
    ):
        assert client.post("/api/geo/geocode/store", json=bad, headers=HEADERS).status_code == 422
    with client.__class__(app) as stranger:
        assert stranger.post("/api/geo/geocode", json={"addresses": [FULL]}, headers=HEADERS).status_code == 401
        assert stranger.post("/api/geo/geocode/store", json={"items": [{"address": FULL}]}, headers=HEADERS).status_code == 401


def test_simpler_versions_of_an_address():
    assert gc.variants(FULL) == [
        (FULL, "address"),
        ("Saint-laurent, Quebec, H4S 2C3, Canada", "area"),
        ("Quebec, H4S 2C3, Canada", "area"),
    ]
    assert gc.variants("Ontario, Canada") == [("Ontario, Canada", "address")]
    assert gc.variants("A, B, C") == [("A, B, C", "address"), ("B, C", "area")]


def lookup(client, *addresses):
    return client.post("/api/geo/geocode/lookup", json={"addresses": list(addresses)}, headers=HEADERS)


def queue(client, *addresses):
    return client.post("/api/geo/geocode/queue", json={"addresses": list(addresses)}, headers=HEADERS)


def wait_for(client, address, tries=100):
    for _ in range(tries):
        got = lookup(client, address).json()["results"]
        if address in got:
            return got[address]
        time.sleep(0.05)
    raise AssertionError("the worker did not locate " + address)


def test_lookup_only_reads_the_database_and_never_starts_a_search(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    calls = fake(monkeypatch, *rows(HIT))
    ask(client, FULL)  # kept by the database
    before = len(calls)
    answer = lookup(client, FULL, "9 Unknown Street, Laval, Quebec, Canada", "ab").json()
    assert answer["results"][FULL]["lat"] == 45.5
    assert "9 Unknown Street, Laval, Quebec, Canada" not in answer["results"]  # not known yet
    assert answer["results"]["ab"] is None  # too short to be an address
    assert len(calls) == before


def test_queued_addresses_are_located_in_the_background_and_kept(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    gc._queue.clear()
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    calls = fake(monkeypatch, *rows(HIT))
    ask(client, FULL)
    before = len(calls)
    one, two = "1 Main Street, Laval, Quebec, Canada", "2 Main Street, Laval, Quebec, Canada"
    answer = queue(client, FULL, one, two, one.upper()).json()
    assert answer["known"] == 1  # FULL was already known; the upper-case spelling is the same address as `one`
    assert wait_for(client, one)["lat"] == 45.5 and wait_for(client, two)["lat"] == 45.5
    assert len(calls) - before == 2  # each address asked once
    assert queue(client, one, two).json()["known"] == 2  # now known: nothing is queued again


def test_a_busy_service_is_waited_for_then_the_address_is_left_for_a_later_request(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    gc._queue.clear()
    gc._attempts.clear()
    monkeypatch.setattr(geo, "SEARCH_GAP", 0)
    monkeypatch.setattr(gc, "RETRY_SECONDS", 0.01)
    fake(monkeypatch, Answer(status=429, kind="text/html"))
    address = "7 Main Street, Laval, Quebec, Canada"
    assert queue(client, address).json()["queued"] >= 1
    for _ in range(100):
        if not gc._queue:
            break
        time.sleep(0.05)
    assert not gc._queue  # given up after a few tries, not kept forever
    assert address not in lookup(client, address).json()["results"]  # never wrongly stored as "not found"


def test_only_signed_in_users_use_the_address_queue(workspace):
    app, client = workspace
    setup(client)
    with client.__class__(app) as stranger:
        assert stranger.post("/api/geo/geocode/lookup", json={"addresses": [FULL]}, headers=HEADERS).status_code == 401
        assert stranger.post("/api/geo/geocode/queue", json={"addresses": [FULL]}, headers=HEADERS).status_code == 401
    assert lookup(client).status_code == 422  # at least one address


def test_a_part_typed_twice_is_kept_once_before_the_address_is_looked_up():
    assert gc.variants("1255 rang double, rougemont, j0l 1m0, J0L 1M0, canada") == [
        ("1255 rang double, rougemont, j0l 1m0, canada", "address"),
        ("rougemont, j0l 1m0, canada", "area"),
    ]
