"""Clients and the team share one application: a client account must be refused everywhere but in the client area."""

import pytest

# Reached without being a member of the team. A new address goes here only on purpose.
OPEN = {
    "/api/health",
    "/api/ready",
    "/api/auth/status",
    "/api/auth/setup",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/me",
    "/api/auth/password",
    "/api/auth/back",
    "/api/invitations/open",
    "/api/invitations/forgotten",
    "/api/invitations/password",
    "/api/my",
    "/api/scans/{code}",
    "/api/my/files/{file_id}/content",
    "/api/my/events/{event_id}/photo",
    "/api/my/issues/{issue_id}/photo",
    "/api/my/issues/{issue_id}/messages",
    "/api/my/orders/{order_id}/confirm",
    "/api/my/uploads/{upload_id}",
    "/api/my/jobs/{job_id}/files",
    "/api/my/jobs/{job_id}/issues",
    "/api/my/jobs/{job_id}/memo",
    "/api/my/team",
    "/api/my/team/{user_id}",
    "/api/my/team/{user_id}/link",
}


def team_routes(app):
    """Every (method, address) of the API that is kept for the team."""
    for path, methods in app.openapi()["paths"].items():
        if path.startswith("/api/") and path not in OPEN:
            yield from ((method.upper(), path) for method in methods)


def test_a_lite_account_only_opens_wizard_lite(app, sign_in):
    _, browser = sign_in("lite_user")
    area = [(method.upper(), path) for path, methods in app.openapi()["paths"].items() if path.startswith("/api/my") for method in methods]
    kept = ("/api/lite/projects", "/api/lite/estimate", "/api/lite/ask", "/api/plan-reading")
    routes = area + [route for route in team_routes(app) if not route[1].startswith(kept)]
    assert [route for route in routes if browser.request(*route).status_code != 403] == []
    assert browser.get("/api/lite/projects").json() == []


@pytest.mark.parametrize("role", ["client_admin", "client_user", "supplier", "subcontractor"])
def test_an_external_account_is_refused_everywhere(app, sign_in, role):
    _, browser = sign_in(role)
    routes = list(team_routes(app))
    assert len(routes) > 100
    opened = [route for route in routes if browser.request(*route).status_code != 403]
    assert opened == []


def test_a_client_never_becomes_staff_from_the_users_page(admin, sign_in):
    user_id, _ = sign_in("client_admin")
    change = {"name": "Client", "role": "admin", "is_active": True}
    assert admin.patch(f"/api/users/{user_id}", json=change).status_code == 404
    assert user_id not in [user["id"] for user in admin.get("/api/users").json()]
