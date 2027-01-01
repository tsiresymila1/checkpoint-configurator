"""What each level of account can do: one line of features.json moves a function, for the screens and the server alike."""

import pytest
from test_lite import QUANTITIES, STUDY

from backend.features.lite import access


def test_every_function_has_a_level():
    assert set(access.FEATURES.values()) <= set(access.LEVELS)


@pytest.mark.parametrize("feature", ["budget", "ask_ai", "plan_reading", "send"])
def test_a_function_of_a_higher_level_is_refused_by_the_server(admin, sign_in, monkeypatch, feature):
    agent = sign_in("lite_user")[1]
    made = [browser.post("/api/lite/projects", json=STUDY).json()["id"] for browser in (agent, admin)]
    asked = {
        "budget": lambda i: ("/api/lite/estimate", QUANTITIES | {"new_building": True}),
        "ask_ai": lambda i: ("/api/lite/ask", {}),
        "plan_reading": lambda i: ("/api/plan-reading", {}),
        "send": lambda i: (f"/api/lite/projects/{made[i]}/send", {}),
    }[feature]
    say = lambda browser, i: browser.post(asked(i)[0], json=asked(i)[1]).status_code  # noqa: E731
    assert say(agent, 0) != 403
    monkeypatch.setitem(access.FEATURES, feature, "advanced")
    assert say(agent, 0) == 403 and say(admin, 1) != 403
    if feature == "plan_reading":
        assert agent.get("/api/plan-reading/models").json()["models"] == []
