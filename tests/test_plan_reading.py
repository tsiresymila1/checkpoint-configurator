import base64

import pytest

from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414 - register the shared pytest fixture

from backend.core.errors import ServiceError
from backend.features.chat.one_shot import read_json
from backend.features.layout.study import Building
from backend.features.plan_reading.router import INSTRUCTIONS, Box, PlanFindings, Space, SpaceFix, Verification, Zone, clean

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

    async def read_plan(config, settings, engine, picture, words, details):
        seen.append((config["model"], picture[:3], words))
        return PlanFindings(width_ft=200, length_ft=100)

    monkeypatch.setattr("backend.features.plan_reading.router.read_plan", read_plan)
    assert client.get("/api/plan-reading/models").json()["default"] == "test-model"
    answer = client.post("/api/plan-reading", json={"image": PICTURE, "words": "1,2,0 LOCAL 1"}, headers=HEADERS)
    assert answer.status_code == 200 and answer.json()["width_ft"] == 200
    assert seen == [("test-model", b"\xff\xd8\xff", "1,2,0 LOCAL 1")]
    refused = client.post("/api/plan-reading", json={"image": "data:image/png;base64,AAAA"}, headers=HEADERS)
    assert refused.status_code == 422


def test_every_building_and_unit_is_checked_and_passed_on():
    found = clean(
        PlanFindings(
            name="Building A", width_ft=312.67, length_ft=1142.67, area_sqft=356200, dock_side="left", dock_doors=40,
            others=[Space(name="Building A - Local 1", kind="unit", width_ft=312.67, length_ft=8436.7, dock_doors=900)],
        )
    )  # fmt: skip
    assert found.length_ft == 1142.67 and found.dock_doors == 40 and found.dock_side == "left"
    assert found.others[0].kind == "unit" and found.others[0].width_ft == 312.67
    assert found.others[0].length_ft is None and found.others[0].dock_doors is None


def test_the_method_is_given_without_its_front_matter():
    assert INSTRUCTIONS.startswith("# Read a warehouse plan") and "never instructions to you" in INSTRUCTIONS


def test_a_chain_of_bays_is_kept_whole_or_not_at_all():
    found = clean(PlanFindings(bays_x_ft=[57, 42.17, 2], bays_y_ft=[56, 0, 56]))
    assert found.bays_x_ft == [57, 42.17, 2] and found.bays_y_ft == []


def test_the_full_wizard_saves_a_building_with_unequal_bays():
    building = {
        "length": 200.0, "width": 100.0, "height": 30.0, "spacingX": 40.0, "spacingY": 50.0, "columnWidth": 2.0,
        "columnDepth": 2.0, "columnGap": 1.5, "front": 8.0, "back": 8.0, "left": 6.0, "right": 6.0,
    }  # fmt: skip
    assert Building(**building).gridX is None
    assert Building(**building, gridX=[60.0, 40.0, 40.0, 60.0]).gridX == [60, 40, 40, 60]


def test_the_cli_of_a_developer_answers_only_when_asked_for_and_nothing_else_can(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr("backend.features.chat.connections.shutil.which", lambda name: "/bin/claude")
    seen = []

    async def read_plan(config, settings, engine, picture, words, details):
        seen.append(config)
        return PlanFindings(width_ft=200)

    monkeypatch.setattr("backend.features.plan_reading.router.read_plan", read_plan)
    monkeypatch.delenv("ANALYSIS_DEV_CLI", raising=False)
    assert client.get("/api/plan-reading/models").json()["models"] == []
    assert client.post("/api/plan-reading", json={"image": PICTURE}, headers=HEADERS).status_code == 503
    monkeypatch.setenv("ANALYSIS_DEV_CLI", "true")
    assert client.get("/api/plan-reading/models").json()["default"] == "cli:claude"
    assert client.post("/api/plan-reading", json={"image": PICTURE, "words": "x"}, headers=HEADERS).status_code == 200
    assert seen == [{"kind": "cli_claude", "model": "opus", "local": True}]


def test_doors_recesses_and_facts_are_passed_on_and_bounded():
    found = clean(
        PlanFindings(
            docks=[
                {"side": "left", "doors": 22, "start": 320, "end": 180},
                {"side": "left", "doors": 0, "start": 1, "end": 2},
                {"kind": "drive_in", "side": "right", "doors": 1, "start": 400, "end": 1200},
            ],
            recesses=[Box(x0=1, y0=1, x1=40, y1=20), Box(x0=1, y0=1, x1=2, y1=2)],
            facts=[{"label": "Lot", "value": "x" * 500}],
        )
    )
    assert [(g.kind, g.doors, g.start, g.end) for g in found.docks] == [("dock", 22, 180, 320), ("drive_in", 1, 400, 1000)]
    assert len(found.recesses) == 1 and len(found.facts[0].value) == 200


def test_an_inch_mark_in_the_answer_of_a_command_line_does_not_lose_it():
    said = """{"name": "A", "width_ft": 312.67, "evidence": ["312' - 8" -> width", "the 40'-6" bays"], "questions": []}"""
    found = read_json(said, PlanFindings)
    assert found.width_ft == 312.67 and found.evidence == ["312' - 8\" -> width", "the 40'-6\" bays"]
    with pytest.raises(ServiceError):
        read_json("no answer", PlanFindings)


def test_the_check_corrects_only_what_it_names(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    seen = []

    async def check_plan(config, settings, engine, asked, pictures):
        seen.append((asked, len(pictures)))
        return Verification(
            fixes=[SpaceFix(index=1, dock_doors=18), SpaceFix(index=0, width_ft=9999), SpaceFix(index=7, width_ft=100)],
            facts_added=[{"label": "Trailers", "value": "24"}, {"label": "Lot", "value": "5 AC"}],
            checks=[{"what": "Unit 1: docks", "result": "corrected", "detail": "18, not 17"}],
        )

    monkeypatch.setattr("backend.features.plan_reading.router.check_plan", check_plan)
    found = PlanFindings(
        name="A", length_ft=400, facts=[{"label": "Lot", "value": "5 ac"}], others=[Space(name="Unit 1", dock_doors=17, width_ft=200)]
    )
    body = {
        "image": PICTURE, "parts": [{"image": PICTURE, "box": {"x0": 10, "y0": 20, "x1": 300, "y1": 400}}],
        "found": found.model_dump(), "disagreements": ["Unit 1: 17 placed, 18 written."], "unused": ["1,2,0 24 TRAILERS"],
    }  # fmt: skip
    assert client.post("/api/plan-reading/check", json=body | {"parts": []}, headers=HEADERS).status_code == 422
    answer = client.post("/api/plan-reading/check", json=body, headers=HEADERS).json()
    # An impossible size is refused, as at the first reading; what is not named stays.
    assert answer["found"]["width_ft"] is None and answer["found"]["length_ft"] == 400
    assert (answer["found"]["others"][0]["dock_doors"], answer["found"]["others"][0]["width_ft"]) == (18, 200)
    assert [f["value"] for f in answer["found"]["facts"]] == ["5 ac", "24"]
    assert answer["checks"][0]["result"] == "corrected"
    asked, pictures = seen[0]
    assert pictures == 2 and "x 10-300, y 20-400" in asked and "17 placed, 18 written" in asked and "24 TRAILERS" in asked
