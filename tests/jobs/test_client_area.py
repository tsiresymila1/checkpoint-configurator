"""What each kind of external account sees: its own projects, and only what the team has published."""

import pytest
from sqlmodel import Session

from backend.features.jobs.files.models import JobFile
from backend.features.jobs.models import JobAccess
from backend.features.users.models import User


@pytest.fixture
def world(app, admin, new_job):
    """Two companies, three projects, and files of three kinds in the first project."""
    first = new_job("D-0001", "Freezer", "Example Foods")
    second = new_job("D-0002", "Dock", "Other Company")
    third = admin.post(
        "/api/jobs", json={"client_id": first["client"]["id"], "deal": "D-0003", "name": "Mezzanine"}
    ).json()
    with Session(app.state.engine) as session:
        for name, category, status in (
            ("Plan.pdf", "As-built drawings", "published"),
            ("Model.glb", "3D models", "published"),
            ("Invoice.pdf", "Invoices", "published"),
            ("Draft.pdf", "As-built drawings", "hidden"),
            ("Sent.pdf", "As-built drawings", "pending"),
        ):
            file = JobFile(
                id=name.split(".")[0], job_id=first["id"], name=name, category=category, bytes=1, added_by="A", status=status
            )
            session.add(file)
            path = app.state.settings.data_dir / "job-files" / file.id
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(name.encode())
        session.commit()
    return {"first": first, "second": second, "third": third}


@pytest.fixture
def person(app, sign_in, world):
    """Signs in with this role. A client belongs to Example Foods; `opened` are the projects given one by one."""

    def create(role, *opened):
        user_id, browser = sign_in(role)
        with Session(app.state.engine) as session:
            if role.startswith("client"):
                session.get(User, user_id).client_id = world["first"]["client"]["id"]
            session.add_all(JobAccess(job_id=world[name]["id"], user_id=user_id) for name in opened)
            session.commit()
        return browser

    return create


def seen(browser):
    area = browser.get("/api/my").json()
    return {job["name"] for job in area["jobs"]}, {file["name"] for file in area["files"]}


ALL_FILES = {"Plan.pdf", "Model.glb", "Invoice.pdf"}


@pytest.mark.parametrize(
    ("role", "opened", "jobs", "files"),
    [
        ("client_admin", (), {"Freezer", "Mezzanine"}, ALL_FILES),
        ("client_user", (), set(), set()),
        ("client_user", ("first",), {"Freezer"}, ALL_FILES),
        ("client_user", ("second",), set(), set()),  # never another company, even by mistake
        ("supplier", ("first", "second"), {"Freezer", "Dock"}, {"Plan.pdf", "Model.glb"}),
        ("subcontractor", ("first",), {"Freezer"}, {"Plan.pdf"}),
    ],
)
def test_each_role_sees_its_part(person, role, opened, jobs, files):
    assert seen(person(role, *opened)) == (jobs, files)


def test_a_client_without_a_company_sees_nothing(sign_in, world):
    assert seen(sign_in("client_admin")[1]) == (set(), set())


def test_a_project_shows_nothing_internal(admin, person, world):
    job = f"/api/jobs/{world['first']['id']}"
    admin.post(f"{job}/stages", json={"name": "Installation", "planned_on": "2020-01-01"})
    admin.post(f"{job}/tasks", json={"title": "Call the lawyer"})
    admin.post(f"{job}/tasks", json={"title": "Visit the site", "note": "Ask the price", "shared": True})
    admin.post(f"{job}/notes", json={"title": "Draft", "text": "Not ready"})
    area = person("client_admin").get("/api/my").json()
    page = next(row for row in area["jobs"] if row["name"] == "Freezer")
    assert set(page) == {
        "id", "deal", "name", "client", "city", "description", "picture", "delivered", "delivered_on", "by_order",
        "stages", "systems", "tasks",
    }  # fmt: skip
    assert set(page["stages"][0]) == {"id", "name", "detail", "planned_on", "done_on", "state"}
    assert [set(task) for task in page["tasks"]] == [{"id", "title", "status", "due_on", "stage_id"}]
    assert page["tasks"][0]["title"] == "Visit the site"
    assert area["notes"] == []
    assert "added_by" not in area["files"][0]


@pytest.mark.parametrize(
    ("role", "allowed"),
    [("client_admin", {"Plan", "Model", "Invoice"}), ("supplier", {"Plan", "Model"}), ("subcontractor", {"Plan"})],
)
def test_only_the_files_shown_can_be_opened(person, role, allowed):
    browser = person(role, *(() if role == "client_admin" else ("first",)))
    answers = {id: browser.get(f"/api/my/files/{id}/content") for id in ("Plan", "Model", "Invoice", "Draft", "Sent")}
    assert {id for id, answer in answers.items() if answer.status_code == 200} == allowed
    assert answers["Plan"].content == b"Plan.pdf"
    assert {answer.status_code for answer in answers.values()} <= {200, 404}


def test_the_team_does_not_use_the_client_area(admin, sign_in):
    assert admin.get("/api/my").status_code == 403
    assert sign_in("member")[1].get("/api/my").status_code == 403


def test_an_external_account_manages_only_itself(sign_in):
    _, browser = sign_in("supplier")
    assert browser.get("/api/auth/me").json()["role"] == "supplier"
    changed = browser.patch("/api/auth/me", json={"name": "New name"}).json()
    assert (changed["name"], changed["role"]) == ("New name", "supplier")
