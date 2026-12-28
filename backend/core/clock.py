"""The day it is for Checkpoint. The server runs in UTC, where the evening is already tomorrow."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

OFFICE = ZoneInfo("America/Toronto")


def today() -> date:
    return datetime.now(OFFICE).date()
