"""What the emails say, in both languages: the server does not know the one of the person yet."""

from html import escape

from backend.core.config import Settings
from backend.core.mail import Letter
from backend.features.users.models import User

INVITATION = (
    "Your access to the Checkpoint client portal / Votre accès au portail client Checkpoint",
    "Checkpoint Group has opened your access to the client portal: documents, videos and instructions of your projects. "
    "Choose your password with this link. It works once, for 14 days.",
    "Checkpoint Group vous a ouvert un accès au portail client : documents, vidéos et consignes de vos projets. "
    "Choisissez votre mot de passe avec ce lien. Il fonctionne une seule fois, pendant 14 jours.",
)
LITE_INVITATION = (
    "Your access to Warehouse Wizard Lite / Votre accès à Warehouse Wizard Lite",
    "Checkpoint Group has opened your access to Warehouse Wizard Lite, to study a warehouse and its storage. "
    "Choose your password with this link. It works once, for 14 days.",
    "Checkpoint Group vous a ouvert un accès à Warehouse Wizard Lite, pour étudier un entrepôt et son entreposage. "
    "Choisissez votre mot de passe avec ce lien. Il fonctionne une seule fois, pendant 14 jours.",
)
FORGOTTEN = (
    "Choose a new password / Choisissez un nouveau mot de passe",
    "Choose a new password with this link. It works once. If you did not ask for it, ignore this message: "
    "your password stays the same.",
    "Choisissez un nouveau mot de passe avec ce lien. Il fonctionne une seule fois. Si vous n’avez rien demandé, "
    "ignorez ce message : votre mot de passe reste le même.",
)


def write_link(settings: Settings, user: User, page: str, token: str, first: bool) -> Letter:
    invitation = LITE_INVITATION if user.role == "lite_user" else INVITATION
    subject, english, french = invitation if first else FORGOTTEN
    address = f"{settings.app_url}{page}#{token}"
    paragraphs = [f"Hello / Bonjour {user.name},", english, french]
    body = "".join(f"<p>{escape(paragraph)}</p>" for paragraph in paragraphs)
    link = f'<p><a href="{escape(address)}">{escape(address)}</a></p><p>Checkpoint Group</p>'
    text = "\n\n".join([*paragraphs, address, "Checkpoint Group"])
    return Letter(user.email, subject, text, f'<div style="font:15px/1.5 Arial,sans-serif">{body}{link}</div>')
