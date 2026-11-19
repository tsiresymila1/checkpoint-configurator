"""GeoView repairs the addresses no map service could place with the Claude Code CLI of a saved
connection: the CLI corrects the address, the map service places it, and the point is kept only when it
lies near the city the CLI named."""

import json
import sys
import time

import pytest
from sqlmodel import Session
from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.core.errors import ServiceError
from backend.features.geo import repair
from backend.features.geo import router as geo
from backend.features.geo.models import Geocode

LOGIN = {"claudeAiOauth": {"accessToken": "a", "refreshToken": "r"}}
TYPO = "966 pantera drive, mississauga, ontaro, l5w 1b8, canada"
UNKNOWN = "somewhere, nowhere"
FAR = "12 rue du port, montreal, qc, canada"
ASKED = ["asked", TYPO, UNKNOWN, FAR]

# Stands in for `claude -p`: keeps the prompt it was given and answers with the CLI's JSON envelope.
FAKE_CLAUDE = """
import json, sys
prompt = sys.stdin.read()
open(sys.argv[0] + ".prompt", "w", encoding="utf-8").write(prompt)
answers = [
    {"n": 1, "address": "966 Pantera Drive, Mississauga, ON L4W 1B8, Canada", "city": "Mississauga",
     "region": "Ontario", "country": "Canada", "confidence": "high", "note": "typo in the province"},
    {"n": 2, "address": "", "confidence": "low", "note": "no way to know"},
    {"n": 3, "address": "12 Rue du Port, Lyon, France", "city": "Montreal", "region": "Quebec",
     "country": "Canada", "confidence": "medium", "note": "wrong city"},
]
print(json.dumps({"type": "result", "is_error": False, "result": "Here you go:\\n" + json.dumps(answers)}))
"""


@pytest.fixture(autouse=True)
def fresh_job():
    """The repair's progress lives in the process: every test starts from nothing."""
    repair.job.update(state="idle", total=0, done=0, repaired=0, failed=0, error="")
    repair._task = None


def seed(app, *keys):
    with Session(app.state.engine) as session:
        for key in keys:
            session.add(Geocode(key=key, found=False))
        session.commit()


def connect(client, tmp_path, monkeypatch):
    script = tmp_path / "fake_claude.py"
    script.write_text(FAKE_CLAUDE)
    monkeypatch.setattr(repair, "find_cli", lambda name="claude": name)  # not installed on every machine
    monkeypatch.setattr(repair, "command", lambda cli, model: [sys.executable, str(script)])
    return client.post(
        "/api/chat/providers",
        json={
            "name": "Team Claude",
            "kind": "cli_claude",
            "models": ["sonnet"],
            "default_model": "sonnet",
            "shared": True,
            "auth_file": json.dumps(LOGIN),
        },
    ).json()


def places(monkeypatch):
    """The map service: the corrected Mississauga address is found; Lyon is far from Montreal."""

    async def find(text, limit=1):
        if "Mississauga" in text:
            return [{"lat": 43.6, "lng": -79.6, "label": "Mississauga, Ontario, Canada"}]
        if "Lyon" in text:
            return [{"lat": 45.76, "lng": 4.84, "label": "Lyon, France"}]
        if "Montreal" in text:
            return [{"lat": 45.5, "lng": -73.6, "label": "Montreal, Quebec, Canada"}]
        return []

    async def resolve(address):
        hits = await find(address)
        return (hits[0], "address") if hits else None

    monkeypatch.setattr(geo, "find", find)
    monkeypatch.setattr(repair, "resolve", resolve)


def wait(client):
    for _ in range(100):
        state = client.get("/api/geo/geocode/repair").json()
        if state["state"] != "running":
            return state
        time.sleep(0.1)
    raise AssertionError("the repair never ended")


def test_the_cli_corrects_addresses_and_only_a_point_near_the_city_is_kept(
    workspace, tmp_path, monkeypatch
):
    app, client = workspace
    setup(client)
    seed(app, TYPO, UNKNOWN, FAR)
    connect(client, tmp_path, monkeypatch)
    places(monkeypatch)
    items = [
        {"address": TYPO, "name": "Gold Peak"},
        {"address": UNKNOWN},
        {"address": FAR, "name": "Far Co"},
    ]
    started = client.post("/api/geo/geocode/repair", json={"items": items}).json()
    assert started == {"started": True, "queued": 3, "skipped": 0}
    done = wait(client)
    assert done["state"] == "done" and done["total"] == 3 and done["done"] == 3
    assert done["repaired"] == 1 and done["failed"] == 2
    looked = client.post(
        "/api/geo/geocode/lookup", json={"addresses": [TYPO, UNKNOWN, FAR]}
    ).json()["results"]
    assert looked[TYPO]["lat"] == 43.6 and looked[TYPO]["precision"] == "address"
    assert looked[UNKNOWN] is None and looked[FAR] is None  # not repaired: still not found
    prompt = (tmp_path / "fake_claude.py.prompt").read_text(encoding="utf-8")
    assert TYPO in prompt and "company: Gold Peak" in prompt
    # What the CLI already tried is not asked again.
    again = client.post("/api/geo/geocode/repair", json={"items": items}).json()
    assert again == {"started": False, "queued": 0, "skipped": 3}


def test_a_repair_needs_a_claude_connection(workspace):
    _, client = workspace
    setup(client)
    refused = client.post("/api/geo/geocode/repair", json={"items": [{"address": TYPO}]})
    assert refused.status_code == 503 and "Connections" in refused.json()["detail"]
    assert client.get("/api/geo/geocode/repair").json()["state"] == "idle"
    assert client.post("/api/geo/geocode/repair", json={"items": []}).status_code == 422


def test_the_reply_of_the_cli_is_read_from_its_envelope():
    reply = json.dumps({"is_error": False, "result": 'Sure.\n[{"n": 1, "address": "x"}]\nDone.'})
    assert repair.parse(reply) == [{"n": 1, "address": "x"}]
    for bad in ("not json", json.dumps({"result": "no list here"}), json.dumps({"result": "[oops"})):
        with pytest.raises(ServiceError):
            repair.parse(bad)
    with pytest.raises(ServiceError, match="boom"):
        repair.parse(json.dumps({"is_error": True, "result": "boom"}))


def test_distances_between_points():
    paris, lyon = {"lat": 48.857, "lng": 2.352}, {"lat": 45.76, "lng": 4.84}
    assert 390 < repair.km(paris, lyon) < 400 and repair.km(paris, paris) < 0.01
