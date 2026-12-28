"""Sends an email through the mail server of the company. Without a mail server, nothing is sent."""

import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

from backend.core.config import Settings

TIMEOUT = 15
IMPLICIT_TLS = 465


@dataclass(frozen=True)
class Letter:
    to: str
    subject: str
    text: str
    html: str


def send(settings: Settings, letter: Letter) -> bool:
    """Says if the mail server took the letter. A refusal is written in the logs, without the letter."""
    if not settings.mail_enabled:
        return False
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.mail_from, letter.to, letter.subject
    message.set_content(letter.text)
    message.add_alternative(letter.html, subtype="html")
    try:
        with _connect(settings) as server:
            server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        logging.getLogger(__name__).warning("The mail server refused a letter: %s", type(error).__name__)
        return False
    return True


def _connect(settings: Settings) -> smtplib.SMTP:
    """The connection is always encrypted."""
    if settings.smtp_port == IMPLICIT_TLS:
        return smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=TIMEOUT)
    server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=TIMEOUT)
    server.starttls()
    return server
