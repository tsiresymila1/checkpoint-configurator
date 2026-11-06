"""An unexpected failure is logged with its traceback and named in the response, without its message."""

import logging

from test_auth import workspace as workspace  # noqa: PLC0414


def test_unexpected_errors_are_logged_and_named_but_not_leaked(workspace, caplog):
    app, _ = workspace

    def boom():
        raise KeyError("secret-token-value")

    app.add_api_route("/api/boom", boom)
    # The web build, when present, is mounted at "/" and would answer first.
    app.router.routes.insert(0, app.router.routes.pop())

    with workspace[1].__class__(app, raise_server_exceptions=False) as client:
        with caplog.at_level(logging.ERROR, logger="checkpoint.errors"):
            response = client.get("/api/boom")
    assert response.status_code == 500
    detail = response.json()["detail"]
    assert "KeyError" in detail and "secret-token-value" not in detail
    record = next(r for r in caplog.records if r.name == "checkpoint.errors")
    assert "/api/boom" in record.getMessage() and record.exc_info
