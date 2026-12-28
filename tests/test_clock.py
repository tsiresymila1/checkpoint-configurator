from datetime import UTC, date, datetime

from backend.core import clock


def test_the_evening_is_still_today_for_the_office(monkeypatch):
    class Evening(datetime):
        @classmethod
        def now(cls, zone):
            return datetime(2026, 12, 29, 1, 0, tzinfo=UTC).astimezone(zone)

    monkeypatch.setattr(clock, "datetime", Evening)
    assert clock.today() == date(2026, 12, 28)
