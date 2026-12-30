import base64

from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414 - register the shared pytest fixture

from backend.features.plan_reading.router import Box, PlanFindings, Zone, clean

PICTURE = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff\xe0plan").decode()
HEADERS = {"X-Requested-With": "checkpoint"}


def test_reading_a_plan_needs_a_signed_in_account(workspace):
    _, client = workspace
    assert client.get("/api/plan-reading/models").status_code == 401
    assert client.post("/api/plan-reading", json={"image": PICTURE}, headers=HEADERS).status_code == 401


def test_only_possible_figures_are_passed_on():
    found = clean(
        PlanFindings(
            building=Box(x0=900, y0=-5, x1=100, y1=800),
            width_ft=5,
            length_ft=300,
            zones=[Zone(kind="office", label="x" * 200, box=Box(x0=1, y0=1, x1=1, y1=1))],
        )
    )
    assert found.building == Box(x0=100, y0=0, x1=900, y1=800)
    assert found.width_ft is None and found.length_ft == 300
    assert found.zones == []


def test_the_model_answer_is_returned_without_storing_the_plan(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    seen = []

    async def read_plan(config, settings, engine, picture):
        seen.append((config["model"], picture[:3]))
        return PlanFindings(width_ft=200, length_ft=100)

    monkeypatch.setattr("backend.features.plan_reading.router.read_plan", read_plan)
    assert client.get("/api/plan-reading/models").json()["default"] == "test-model"
    answer = client.post("/api/plan-reading", json={"image": PICTURE}, headers=HEADERS)
    assert answer.status_code == 200 and answer.json()["width_ft"] == 200
    assert seen == [("test-model", b"\xff\xd8\xff")]
    refused = client.post("/api/plan-reading", json={"image": "data:image/png;base64,AAAA"}, headers=HEADERS)
    assert refused.status_code == 422
