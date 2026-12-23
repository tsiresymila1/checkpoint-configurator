from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414 - register the shared pytest fixture

from backend.features.need_reading.router import NeedFindings, clean

HEADERS = {"X-Requested-With": "checkpoint"}


def test_reading_a_need_needs_a_signed_in_account(workspace):
    _, client = workspace
    assert client.get("/api/need-reading/models").status_code == 401
    assert client.post("/api/need-reading", json={"text": "4 levels"}, headers=HEADERS).status_code == 401


def test_only_possible_figures_are_passed_on():
    found = clean(
        NeedFindings(
            clear_height_in=5,
            aisle_in=144,
            levels=40,
            positions=600,
            pallet_length_in=48,
            pallet_weight_lb=-3,
            floor_pallets=False,
            understood=["x" * 500] * 30,
        )
    )
    assert found.clear_height_in is None and found.levels is None and found.pallet_weight_lb is None
    assert found.aisle_in == 144 and found.positions == 600 and found.pallet_length_in == 48
    assert found.floor_pallets is False
    assert len(found.understood) == 12 and len(found.understood[0]) == 200


def test_the_model_answer_is_returned_without_storing_the_text(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    seen = []

    async def read_need(config, text):
        seen.append((config["model"], text))
        return NeedFindings(levels=4, positions=600, aisle_in=144, understood=["4 niveaux"])

    monkeypatch.setattr("backend.features.need_reading.router.read_need", read_need)
    assert client.get("/api/need-reading/models").json()["default"] == "test-model"
    answer = client.post("/api/need-reading", json={"text": "quatre niveaux, 600 positions"}, headers=HEADERS)
    assert answer.status_code == 200
    assert answer.json()["levels"] == 4 and answer.json()["positions"] == 600
    assert seen == [("test-model", "quatre niveaux, 600 positions")]
    assert client.post("/api/need-reading", json={"text": ""}, headers=HEADERS).status_code == 422
    assert client.post("/api/need-reading", json={"text": "x" * 4001}, headers=HEADERS).status_code == 422
    assert client.post("/api/need-reading", json={"text": "ok", "model": "other"}, headers=HEADERS).status_code == 403


def test_a_failing_model_gives_a_plain_error(workspace, monkeypatch):
    _, client = workspace
    setup(client)
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")

    async def read_need(config, text):
        raise RuntimeError("sk-secret leaked in a provider message")

    monkeypatch.setattr("backend.features.need_reading.router.read_need", read_need)
    answer = client.post("/api/need-reading", json={"text": "4 levels"}, headers=HEADERS)
    assert answer.status_code == 502 and "sk-secret" not in answer.text
