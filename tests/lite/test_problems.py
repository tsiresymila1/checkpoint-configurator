"""The day of the prices, and what people report from a Lite project."""

import time

import pytest

STUDY = {"name": "North building", "customer": "Example Foods", "location": "Laval", "state": {"v": 2, "study": {"zones": []}}}
QUANTITIES = {"system": "Single Selective", "positions": 1000, "truck": "single", "trucks": 2, "sqft": 50000, "doors": 5}


@pytest.fixture
def agent(sign_in):
    return sign_in("lite_user")[1]


def test_a_range_says_the_day_of_its_prices(admin, agent):
    ask = lambda: agent.post("/api/lite/estimate", json=QUANTITIES | {"new_building": False}).json()["priced_at"]  # noqa: E731
    assert ask() is None
    before = time.time()
    admin.put("/api/lite/rates", json={"racking": {"Single Selective": 100}})
    assert before <= ask() <= time.time()


def test_a_problem_reaches_the_team_with_its_project_and_not_the_study(admin, agent):
    address = f"/api/lite/projects/{agent.post('/api/lite/projects', json=STUDY).json()['id']}/problem"
    assert agent.post(address, json={"text": " "}).status_code == 422
    assert admin.post(address, json={"text": "Not mine"}).status_code == 404
    assert agent.post(address, json={"text": "The plan stays empty"}).status_code == 204
    [problem] = admin.get("/api/lite/problems").json()
    assert (problem["text"], problem["project"], problem["email"]) == ("The plan stays empty", "North building", "lite_user@example.com")
    assert problem["project_id"] in address and "state" not in problem
    assert agent.get("/api/lite/problems").status_code == 403
    assert admin.get("/api/lite/received").json() == []
