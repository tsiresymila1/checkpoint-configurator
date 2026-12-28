import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from backend.app import create_app
from backend.core.config import Settings
from backend.features.auth.security import passwords
from backend.features.users.models import User

PASSWORD = "Test password 123!"


@pytest.fixture
def app(tmp_path):
    return create_app(Settings(tmp_path, f"sqlite:///{(tmp_path / 'studio.sqlite').as_posix()}"))


@pytest.fixture
def admin(app):
    with TestClient(app, headers={"X-Requested-With": "checkpoint"}) as browser:
        account = {"name": "Admin", "email": "admin@example.com", "password": PASSWORD}
        assert browser.post("/api/auth/setup", json=account).status_code == 200
        yield browser


@pytest.fixture
def sign_in(app, admin):
    """Creates an account with this role and answers (its id, its own browser)."""

    def create(role: str):
        email = f"{role}@example.com"
        with Session(app.state.engine) as session:
            user = User(email=email, name=role, password_hash=passwords.hash(PASSWORD), role=role)
            session.add(user)
            session.commit()
            user_id = user.id
        browser = TestClient(app, headers={"X-Requested-With": "checkpoint"})
        login = browser.post("/api/auth/login", json={"email": email, "password": PASSWORD})
        assert login.status_code == 200
        return user_id, browser

    return create


@pytest.fixture
def new_job(admin):
    def create(deal="D-0001", name="Racking", client="Example Foods"):
        client_id = admin.post("/api/clients", json={"name": client}).json()["id"]
        answer = admin.post("/api/jobs", json={"client_id": client_id, "deal": deal, "name": name})
        assert answer.status_code == 201, answer.text
        return answer.json()

    return create
