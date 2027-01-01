"""Old projects are deleted, never without a letter to their owner first."""

import time

import pytest
from sqlmodel import Session, select
from test_lite import STUDY

from backend.core import mail
from backend.features.lite import keeping
from backend.features.lite.models import LiteProblem, LiteProject

DAY = 86_400


@pytest.fixture
def agent(sign_in):
    return sign_in("lite_user")[1]


@pytest.fixture
def letters(monkeypatch):
    sent = []
    monkeypatch.setattr(mail, "send", lambda settings, letter: sent.append(letter) or True)
    return sent


@pytest.fixture
def tidy(app):
    def run(days_later: float):
        with Session(app.state.engine) as session:
            keeping.tidy(session, app.state.settings, time.time() + days_later * DAY)

    return run


def names(browser):
    return [one["name"] for one in browser.get("/api/lite/projects").json()]


def test_a_forgotten_project_goes_after_its_letter(agent, letters, tidy):
    agent.post("/api/lite/projects", json=STUDY)
    agent.post("/api/lite/projects", json=STUDY | {"name": "South <building>"})
    tidy(600)
    assert letters == []
    # The server was off for years: the letter first, and its thirty days, all the same.
    tidy(2000)
    [letter] = letters
    assert letter.to == "lite_user@example.com" and "North building" in letter.text and "South &lt;building&gt;" in letter.html
    tidy(2001)
    assert len(letters) == 1 and len(names(agent)) == 2
    tidy(2031)
    assert names(agent) == []


def test_opening_a_project_keeps_it(agent, letters, tidy, app):
    made = agent.post("/api/lite/projects", json=STUDY).json()["id"]
    tidy(720)
    assert agent.get("/api/lite/projects").json()[0]["warned_at"]
    assert agent.get(f"/api/lite/projects/{made}").json()["warned_at"] is None
    tidy(699)
    assert names(agent) == ["North building"] and len(letters) == 1


def test_a_project_sent_is_kept_longer(agent, letters, tidy):
    made = agent.post("/api/lite/projects", json=STUDY).json()["id"]
    agent.post(f"/api/lite/projects/{made}/send")
    tidy(1000)
    assert letters == []
    tidy(1070)
    tidy(1101)
    assert names(agent) == [] and len(letters) == 1


def test_without_a_mail_server_nothing_is_deleted(agent, tidy):
    agent.post("/api/lite/projects", json=STUDY)
    tidy(5000)
    tidy(6000)
    assert names(agent) == ["North building"]


def test_a_problem_is_forgotten_too(agent, tidy, app):
    made = agent.post("/api/lite/projects", json=STUDY).json()["id"]
    agent.post(f"/api/lite/projects/{made}/problem", json={"text": "The plan stays empty"})
    tidy(731)
    with Session(app.state.engine) as session:
        assert session.exec(select(LiteProblem)).all() == [] and session.get(LiteProject, made)
