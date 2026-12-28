"""Keeps the client work easy to read. The rules are explained in docs/architecture.md."""

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MAX_LINES = 150
SERVER = (
    "backend/features/clients",
    "backend/features/jobs",
    "backend/features/client_area",
    "backend/features/accounts",
    "backend/features/activity",
    "backend/features/lite",
)
SCREEN = (
    "src/features/clients",
    "src/features/jobs",
    "src/features/client-area",
    "src/features/accounts",
    "src/features/activity",
    "src/features/welcome",
)
TESTS = ("tests/jobs", "tests/lite")


def sources(*folders: str):
    files = [f for folder in folders for f in (ROOT / folder).rglob("*") if f.suffix in {".py", ".ts", ".tsx"}]
    return [pytest.param(f, id=f.relative_to(ROOT).as_posix()) for f in files]


@pytest.mark.parametrize("file", sources(*SERVER, *SCREEN, *TESTS))
def test_a_file_stays_short(file):
    assert len(file.read_text("utf-8").splitlines()) <= MAX_LINES


@pytest.mark.parametrize("file", sources(*SERVER))
def test_only_services_and_access_rules_read_the_database(file):
    if file.name in {"router.py", "schemas.py", "progress.py", "prices.py"}:
        text = file.read_text("utf-8")
        assert "select(" not in text and "session.exec" not in text
