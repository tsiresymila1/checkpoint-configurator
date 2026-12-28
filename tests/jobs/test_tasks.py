from datetime import timedelta

import pytest

from backend.core.clock import today


@pytest.fixture
def job(new_job):
    return f"/api/jobs/{new_job()['id']}"


def test_a_task_is_added_changed_and_deleted(admin, job):
    task = admin.post(f"{job}/tasks", json={"title": " Order the beams "}).json()[0]
    assert (task["title"], task["status"], task["assignee"]) == ("Order the beams", "todo", None)
    change = {"title": "Order the beams", "status": "done"}
    assert admin.put(f"{job}/tasks/{task['id']}", json=change).json()[0]["status"] == "done"
    assert admin.delete(f"{job}/tasks/{task['id']}").json() == []


def test_the_most_urgent_open_task_is_first(admin, job):
    yesterday, tomorrow = (str(today() + timedelta(days=n)) for n in (-1, 1))
    for title, status, due in (
        ("No date", "todo", None),
        ("Finished", "done", yesterday),
        ("Tomorrow", "todo", tomorrow),
        ("Late", "doing", yesterday),
    ):
        answer = admin.post(f"{job}/tasks", json={"title": title, "status": status, "due_on": due})
    tasks = answer.json()
    assert [task["title"] for task in tasks] == ["Late", "Tomorrow", "No date", "Finished"]
    assert [task["title"] for task in tasks if task["late"]] == ["Late"]


def test_a_task_goes_only_to_someone_who_can_open_the_job(admin, sign_in, job):
    user_id, _ = sign_in("member")
    task = {"title": "Check the drawing", "assignee_id": user_id}
    assert admin.post(f"{job}/tasks", json=task).status_code == 409
    admin.put(f"{job}/team/{user_id}")
    assert [person["name"] for person in admin.get(f"{job}/tasks/assignees").json()] == ["Admin", "member"]
    created = admin.post(f"{job}/tasks", json=task).json()[0]
    assert created["assignee"] == {"id": user_id, "name": "member"}
    admin.delete(f"{job}/team/{user_id}")
    assert admin.put(f"{job}/tasks/{created['id']}", json=task | {"status": "done"}).status_code == 200


def test_a_task_is_kept_when_its_stage_or_its_person_is_deleted(admin, sign_in, job):
    user_id, _ = sign_in("member")
    admin.put(f"{job}/team/{user_id}")
    stage = admin.post(f"{job}/stages/standard").json()[0]["id"]
    admin.post(f"{job}/tasks", json={"title": "Draw", "stage_id": stage, "assignee_id": user_id})
    assert admin.delete(f"{job}/stages/{stage}").status_code == 200
    assert admin.post("/api/users/bulk-delete", json={"ids": [user_id]}).status_code == 204
    task = admin.get(job).json()["tasks"][0]
    assert (task["title"], task["stage_id"], task["assignee"]) == ("Draw", None, None)


def test_a_task_never_uses_the_stage_of_another_job(admin, job, new_job):
    other = f"/api/jobs/{new_job('D-2')['id']}"
    stage = admin.post(f"{other}/stages/standard").json()[0]["id"]
    assert admin.post(f"{job}/tasks", json={"title": "Draw", "stage_id": stage}).status_code == 404
