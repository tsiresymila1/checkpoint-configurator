"""Where the media of a product are: links to WorkDrive files and videos on YouTube or Vimeo.

An image must be a WorkDrive file (the server reads it, see projects/images.py). A video is embedded when it is a
YouTube or Vimeo link, else it is a link to open. A document or a 3D model is a link to open (WorkDrive or any
web page).
"""

import re
from urllib.parse import parse_qs, urlsplit

from backend.core.errors import ServiceError

WORKDRIVE = re.compile(r"^workdrive\.zoho(?:external)?\.[a-z.]{2,12}$", re.IGNORECASE)
FILE = re.compile(r"/files?/([A-Za-z0-9]{10,80})(?:[/?#]|$)")
FOLDER = re.compile(r"/(?:folders?|ws)/([A-Za-z0-9]{10,80})(?:[/?#]|$)")
YOUTUBE = re.compile(r"^(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com)$", re.IGNORECASE)
VIMEO = re.compile(r"^(?:www\.)?vimeo\.com$", re.IGNORECASE)
KINDS = ("image", "video", "document", "model3d")
EXAMPLE_IMAGE = re.compile(r"/examples/(?:images/[a-z0-9-]{1,60}\.svg|photos/[a-z0-9-]{1,60}\.jpg)")
EXAMPLE_MODEL = re.compile(r"/examples/[a-z0-9-]{1,60}\.(?:stl|glb)")


def _split(link: str):
    link = (link or "").strip()
    try:
        parts = urlsplit(link)
    except ValueError:
        raise ServiceError(422, "This link is not valid.") from None
    if parts.scheme != "https" or not parts.hostname:
        raise ServiceError(422, "A link must start with https://.")
    return link, parts


def folder_id(link: str) -> str:
    """The id of a WorkDrive folder from its link."""
    _, parts = _split(link)
    match = FOLDER.search(parts.path)
    if not WORKDRIVE.match(parts.hostname or "") or not match:
        raise ServiceError(422, "Paste the link of a WorkDrive folder (workdrive.zoho.com/folder/...).")
    return match.group(1)


def file_link(file_id: str) -> str:
    return f"https://workdrive.zoho.com/file/{file_id}"


def parse(kind: str, link: str) -> dict:
    """{link, source, file_id, embed} for a media link of this kind; a 422 that says what to paste when it is wrong."""
    if kind not in KINDS:
        raise ServiceError(422, "A media is an image, a video, a document or a 3D model.")
    if kind == "image" and EXAMPLE_IMAGE.fullmatch((link or "").strip()):
        # A drawing the application ships with (public/examples/images): its own address, no WorkDrive needed. The path
        # stands for the file id, so the image is the cover of the product like any other.
        return {"link": link.strip(), "source": "url", "file_id": link.strip(), "embed": ""}
    if kind == "model3d" and EXAMPLE_MODEL.fullmatch((link or "").strip()):
        # A model the application ships with (the examples): its own address, no sign-in needed.
        return {"link": link.strip(), "source": "url", "file_id": "", "embed": ""}
    link, parts = _split(link)
    host, found = parts.hostname or "", {"link": link, "source": "url", "file_id": "", "embed": ""}
    if WORKDRIVE.match(host):
        match = FILE.search(parts.path)
        if match:
            found.update(source="workdrive", file_id=match.group(1), link=file_link(match.group(1)))
        elif kind == "image":
            raise ServiceError(
                422, "Paste the link of an image file in WorkDrive (workdrive.zoho.com/file/...), or import a folder."
            )
        else:
            found["source"] = "workdrive"
    elif kind == "image":
        raise ServiceError(422, "Images come from WorkDrive: paste the link of the image file there.")
    elif kind == "video":
        if YOUTUBE.match(host):
            video = (parse_qs(parts.query).get("v") or [""])[0] or parts.path.rstrip("/").rsplit("/", 1)[-1]
            if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video):
                raise ServiceError(422, "This YouTube link has no video in it.")
            found.update(source="youtube", embed=f"https://www.youtube-nocookie.com/embed/{video}")
        elif host.lower() == "youtu.be":
            video = parts.path.strip("/")
            if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video):
                raise ServiceError(422, "This YouTube link has no video in it.")
            found.update(source="youtube", embed=f"https://www.youtube-nocookie.com/embed/{video}")
        elif VIMEO.match(host):
            video = parts.path.strip("/").split("/")[0]
            if not video.isdigit():
                raise ServiceError(422, "This Vimeo link has no video in it.")
            found.update(source="vimeo", embed=f"https://player.vimeo.com/video/{video}")
    return found
