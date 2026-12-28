"""The emails: invitations and forgotten passwords. Nothing leaves the computer during the tests."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from backend.core import mail

PASSWORD = "My own password 1"
SERVER = {"smtp_host": "mail.example.com", "smtp_user": "portal", "smtp_password": "x", "mail_from": "portal@example.com"}


@pytest.fixture
def sent(app, monkeypatch):
    """The letters a mail server would have received."""
    letters = []

    class Server:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def login(self, *_):
            pass

        def send_message(self, message):
            letters.append(message)

    monkeypatch.setattr(mail, "_connect", lambda settings: Server())
    app.state.settings = replace(app.state.settings, app_url="https://studio.example.com", **SERVER)
    return letters


def token_in(letter) -> str:
    text = letter.get_body(("plain",)).get_content()
    return text.split("https://studio.example.com/welcome#")[1].split()[0]


def test_an_invitation_is_emailed(admin, sent):
    payload = {"name": "Sam", "email": "sam@example.com", "role": "supplier"}
    link = admin.post("/api/accounts", json=payload).json()
    assert link["emailed"] is True
    assert sent[0]["To"] == "sam@example.com"
    assert token_in(sent[0]) == link["token"]


def test_a_forgotten_password(app, sent, sign_in):
    sign_in("client_user")
    browser = TestClient(app, headers={"X-Requested-With": "checkpoint"})
    ask = lambda email: browser.post("/api/invitations/forgotten", json={"email": email}).status_code  # noqa: E731
    assert ask("nobody@example.com") == ask("client_user@example.com") == 204
    assert [letter["To"] for letter in sent] == ["client_user@example.com"]
    choice = {"token": token_in(sent[0]), "password": PASSWORD}
    assert browser.post("/api/invitations/password", json=choice).status_code == 204
    login = {"email": "client_user@example.com", "password": PASSWORD}
    assert browser.post("/api/auth/login", json=login).status_code == 200


def test_without_a_mail_server_the_link_is_copied(admin):
    payload = {"name": "Sam", "email": "sam@example.com", "role": "supplier"}
    assert admin.post("/api/accounts", json=payload).json()["emailed"] is False
    assert admin.get("/api/auth/status").json()["mail_enabled"] is False
    assert admin.post("/api/invitations/forgotten", json={"email": "sam@example.com"}).status_code == 409


def test_a_refusal_of_the_mail_server_does_not_stop_the_invitation(admin, sent, monkeypatch):
    def refuse(settings):
        raise OSError

    monkeypatch.setattr(mail, "_connect", refuse)
    link = admin.post("/api/accounts", json={"name": "Sam", "email": "sam@example.com", "role": "supplier"}).json()
    assert link["emailed"] is False and link["token"]
