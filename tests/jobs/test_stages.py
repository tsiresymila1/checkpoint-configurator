from datetime import date, timedelta

import pytest

PAST = (date.today() - timedelta(days=3)).isoformat()


@pytest.fixture
def stages(admin, new_job):
    """The address of the stages of a new job that already has the standard ones."""
    url = f"/api/jobs/{new_job()['id']}/stages"
    assert admin.post(f"{url}/standard").status_code == 201
    return url


def names(answer):
    return [stage["name"] for stage in answer.json()]


def test_standard_stages_are_added_once(admin, stages):
    assert admin.post(f"{stages}/standard").status_code == 409


def test_the_first_unfinished_stage_is_the_current_one(admin, stages):
    first = admin.post(stages, json={"name": "Extra"}).json()[0]
    done = {"name": first["name"], "done_on": PAST}
    answer = admin.put(f"{stages}/{first['id']}", json=done).json()
    assert [stage["state"] for stage in answer[:3]] == ["done", "current", "next"]


def test_an_unfinished_stage_past_its_date_is_late(admin, stages):
    first = admin.post(stages, json={"name": "Extra"}).json()[0]
    late = admin.put(f"{stages}/{first['id']}", json={"name": "Design", "planned_on": PAST})
    assert late.json()[0]["late"] is True
    done = {"name": "Design", "planned_on": PAST, "done_on": PAST}
    assert admin.put(f"{stages}/{first['id']}", json=done).json()[0]["late"] is False


def test_stages_move_and_stop_at_the_ends(admin, stages):
    before = admin.post(stages, json={"name": "Extra"})
    second = before.json()[1]["id"]
    moved = admin.post(f"{stages}/{second}/move", json={"direction": "up"})
    assert names(moved)[:2] == names(before)[1::-1]
    again = admin.post(f"{stages}/{second}/move", json={"direction": "up"})
    assert names(again) == names(moved)


def test_a_stage_belongs_to_one_job(admin, stages, new_job):
    stage = admin.post(stages, json={"name": "Extra"}).json()[0]["id"]
    other = f"/api/jobs/{new_job('D-0002')['id']}/stages/{stage}"
    assert admin.delete(other).status_code == 404
    assert len(admin.delete(f"{stages}/{stage}").json()) == 6
