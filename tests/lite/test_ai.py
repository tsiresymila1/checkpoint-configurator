"""The AI of Warehouse Wizard Lite: open to its accounts, with a number of calls a day, and it only proposes."""

import base64

import pytest

from backend.features.chat.allowance import DAY, Allowance
from backend.features.lite import ask_ai
from backend.features.plan_reading import router as plans

def picture(page="plan"):
    return "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff\xe0" + page.encode()).decode()


NOW = {
    "building": "new", "length_ft": 300, "width_ft": 200, "clear_height_ft": 32, "positions": 3000,
    "pallet_width_in": 40, "pallet_length_in": 48, "pallet_height_in": 60,
}  # fmt: skip


@pytest.fixture
def model(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    monkeypatch.setattr(ask_ai, "allowance", Allowance(2, DAY, "Enough for today."))
    monkeypatch.setattr(plans, "LITE", Allowance(2, DAY, "Enough for today."))
    monkeypatch.setattr(plans, "_read", {})
    seen = []

    async def read_plan(config, settings, engine, picture, words, details):
        seen.append(config["model"])
        return plans.PlanFindings(width_ft=200)

    async def rewrite(config, settings, engine, text, now):
        seen.append((text, now.positions))
        return ask_ai.Rewritten(phrases=["10 dock doors"] * 30, not_possible=["paint"])

    monkeypatch.setattr(plans, "read_plan", read_plan)
    monkeypatch.setattr(ask_ai, "rewrite", rewrite)
    return seen


def test_a_lite_account_reads_plans_without_choosing_the_model(sign_in, model):
    agent = sign_in("lite_user")[1]
    assert agent.get("/api/plan-reading/models").json()["models"] == [{"value": "checkpoint", "label": "Checkpoint"}]
    read = lambda page: agent.post("/api/plan-reading", json={"image": picture(page), "model": "checkpoint"})  # noqa: E731
    assert read("1").json()["width_ft"] == 200 and read("2").status_code == 200
    # A page already read costs nothing; another one is over the number of a day.
    assert read("1").json()["width_ft"] == 200 and read("3").status_code == 429
    assert model == ["test-model"] * 2


def test_a_request_is_rewritten_and_bounded(sign_in, model):
    agent = sign_in("lite_user")[1]
    ask = lambda body: agent.post("/api/lite/ask", json=body)  # noqa: E731
    answer = ask({"text": "deux quais de plus", "now": NOW}).json()
    assert len(answer["phrases"]) == 20 and answer["not_possible"] == ["paint"]
    assert model == [("deux quais de plus", 3000)]
    assert ask({"text": "x", "now": NOW | {"customer": "Example Foods"}}).status_code == 422
    assert ask({"text": "x", "now": NOW}).status_code == 200
    assert ask({"text": "x", "now": NOW}).status_code == 429


def test_the_ai_stays_closed_to_the_others(app, sign_in, model):
    from fastapi.testclient import TestClient

    visitor, client = TestClient(app, headers={"X-Requested-With": "checkpoint"}), sign_in("client_user")[1]
    for person, status in ((visitor, 401), (client, 403)):
        assert person.get("/api/plan-reading/models").status_code == status
        assert person.post("/api/plan-reading", json={"image": picture()}).status_code == status
        assert person.post("/api/lite/ask", json={"text": "x", "now": NOW}).status_code == status
    assert model == []


def test_without_a_shared_model_the_screen_is_told(sign_in, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    agent = sign_in("lite_user")[1]
    assert agent.get("/api/plan-reading/models").json() == {"default": "", "models": []}
    assert agent.post("/api/lite/ask", json={"text": "x", "now": NOW}).status_code == 503
