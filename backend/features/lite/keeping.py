"""How long Lite keeps things. The days are in keeping.json, which the screens read to tell people.

A project goes when nobody has opened it for a long time, later when it was sent to Checkpoint; never without a letter
to its owner first. Without a mail server nobody can be warned, so no project is deleted."""

import asyncio
import json
import logging
import time
from html import escape
from itertools import groupby
from pathlib import Path

from sqlmodel import Session, col, delete, select

from backend.core import mail
from backend.core.config import Settings
from backend.features.lite.models import LiteProblem, LiteProject
from backend.features.users.models import User

DAY = 86_400
DAYS: dict[str, int] = json.loads(Path(__file__).with_name("keeping.json").read_text(encoding="utf-8"))


def ends_at(project: LiteProject) -> float:
    sent = project.sent_at + DAYS["sent_days"] * DAY if project.sent_at else 0
    return max(project.opened_at + DAYS["idle_days"] * DAY, sent)


def write_warning(settings: Settings, owner: User, names: list[str]) -> mail.Letter:
    days, address = DAYS["notice_days"], f"{settings.app_url}/wizard-lite"
    listed = ", ".join(names)
    paragraphs = [
        f"Hello / Bonjour {owner.name},",
        f"These Warehouse Wizard Lite projects have not been opened for a long time: {listed}. They will be deleted in "
        f"{days} days. To keep one, open it.",
        f"Ces projets de Warehouse Wizard Lite n’ont pas été ouverts depuis longtemps : {listed}. Ils seront supprimés "
        f"dans {days} jours. Pour en garder un, ouvrez-le.",
        address,
        "Checkpoint Group",
    ]
    body = "".join(f"<p>{escape(paragraph)}</p>" for paragraph in paragraphs)
    subject = "Your projects will be deleted / Vos projets seront supprimés"
    return mail.Letter(owner.email, subject, "\n\n".join(paragraphs), f'<div style="font:15px/1.5 Arial,sans-serif">{body}</div>')


def tidy(session: Session, settings: Settings, now: float | None = None) -> None:
    now, notice = now or time.time(), DAYS["notice_days"] * DAY
    session.exec(delete(LiteProblem).where(col(LiteProblem.at) < now - DAYS["problem_days"] * DAY))
    session.commit()
    oldest = now + notice - DAYS["idle_days"] * DAY
    query = select(LiteProject).where(LiteProject.opened_at < oldest).order_by(LiteProject.owner_id)
    ending = [p for p in session.exec(query).all() if ends_at(p) < now + notice]
    for project in ending:
        if project.warned_at and project.warned_at + notice < now and ends_at(project) < now:
            # Asked again of the database: its owner may have opened it a moment ago.
            session.exec(delete(LiteProject).where(LiteProject.id == project.id, LiteProject.warned_at == project.warned_at))
    session.commit()
    unwarned = [(p.owner_id, p.id, p.name) for p in session.exec(query).all() if ends_at(p) < now + notice and not p.warned_at]
    for owner_id, projects in groupby(unwarned, key=lambda one: one[0]):
        told, owner = list(projects), session.get(User, owner_id)
        letter = write_warning(settings, owner, [name for _, _, name in told])
        # Nothing is held in the database while the mail server answers.
        session.rollback()
        if mail.send(settings, letter):
            for project in session.exec(select(LiteProject).where(col(LiteProject.id).in_([id_ for _, id_, _ in told]))).all():
                project.warned_at = now
                session.add(project)
            session.commit()


async def every_day(engine, settings: Settings) -> None:
    def once():
        with Session(engine) as session:
            tidy(session, settings)

    while True:
        try:
            await asyncio.to_thread(once)
        except Exception as problem:  # noqa: BLE001 -- tomorrow is another try.
            logging.getLogger(__name__).error("Old Lite projects were not looked at: %s", type(problem).__name__)
        await asyncio.sleep(DAY)
