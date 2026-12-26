"""The CEO dashboard: five Zoho Books reports, read by the server and shown in Studio or in a Zoho Books web tab.

Two ways in:
- a Studio user who was given the "finance" right (administrators too: these figures are given person by person);
- a Zoho Books web tab, whose users are chosen in Books: Books sends a signed token (JWT) that is checked here.
Read only: the Zoho key needs the scope ZohoBooks.reports.READ and nothing else."""

import asyncio
import base64
import binascii
import hashlib
import hmac
import json
import os
import re
import time

import httpx
from fastapi import APIRouter, Request, Response

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.security import COOKIE_NAME
from backend.features.auth.service import authenticate

router = APIRouter(prefix="/finance", tags=["finance"])
REPORTS = {"profitandloss", "cashflow", "budgetvsactuals", "aragingsummary", "apagingsummary"}
QUERY = {
    "is_new_flow", "is_response_new_flow", "filter_by", "from_date", "to_date",
    "compare_with", "previous_periods", "budget_id",
}
VALUE = re.compile(r"[A-Za-z0-9._-]{1,60}")
DOMAIN = re.compile(r"com|ca|eu|in|com\.au|jp|sa")
KEEP = 600  # seconds a report is kept, so that opening the page again does not use up the calls Zoho allows


def zoho_settings() -> dict | None:
    names = ("CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN", "ORG_ID")
    found = {n: os.getenv(f"ZOHO_BOOKS_{n}", "").strip() for n in names}
    found["DC"] = os.getenv("ZOHO_BOOKS_DC", "").strip() or "com"
    return found if all(found.values()) and DOMAIN.fullmatch(found["DC"]) else None


def tab_token(token: str, now: float | None = None) -> bool:
    """Checks the token Zoho Books gives to its web tab: HS256, our secret, our organization, not expired."""
    secret = os.getenv("BOOKS_TAB_SECRET", "").strip()
    organization = os.getenv("ZOHO_BOOKS_ORG_ID", "").strip()
    if len(secret) < 32 or not organization or len(token) > 4096 or not token.isascii():
        return False

    def part(text: str) -> bytes:
        return base64.b64decode(text + "=" * (-len(text) % 4), altchars=b"-_", validate=True)

    try:
        head, body, signature = token.split(".")
        expected = hmac.new(secret.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, part(signature)):
            return False
        header, claims = json.loads(part(head)), json.loads(part(body))
        return (
            header["alg"] == "HS256"
            and claims["token_type"] == "access"
            and str(claims["organization_id"]) == organization
            and float(claims["exp"]) > (now or time.time())
        )
    except (ValueError, KeyError, TypeError, binascii.Error):
        return False


def allow(request: Request, session) -> None:
    kind, _, token = request.headers.get("authorization", "").partition(" ")
    if kind.lower() == "bearer":
        if not tab_token(token.strip()):
            raise ServiceError(401, "This Zoho Books session has expired. Open the tab again.")
        return
    user = authenticate(session, request.cookies.get(COOKIE_NAME, ""))
    if "finance" not in user.tools:
        raise ServiceError(403, "The CEO dashboard is not assigned to your account.")


class Books:
    """The access token (one hour) and the reports of the last minutes."""

    def __init__(self):
        self.clear()

    def clear(self):
        self.token, self.until, self.reports, self.lock = "", 0.0, {}, asyncio.Lock()

    async def access(self, client: httpx.AsyncClient, s: dict, refused: str = "") -> str:
        async with self.lock:  # the page asks five reports at once: one token for all
            if self.token and self.token != refused and time.time() < self.until:
                return self.token
            reply = await client.post(
                f"https://accounts.zoho.{s['DC']}/oauth/v2/token",
                data={
                    "grant_type": "refresh_token",
                    "client_id": s["CLIENT_ID"],
                    "client_secret": s["CLIENT_SECRET"],
                    "refresh_token": s["REFRESH_TOKEN"],
                },
            )
            token = reply.json().get("access_token") if reply.status_code == 200 else None
            if not token:
                raise ServiceError(502, "Zoho refused the key of the CEO dashboard. Ask an administrator to renew it.")
            self.token, self.until = token, time.time() + 3000
            return token

    async def report(self, s: dict, name: str, query: dict) -> bytes:
        key = (name, *sorted(query.items()))
        kept = self.reports.get(key)
        if kept and time.time() < kept[0]:
            return kept[1]
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(40, connect=10)) as client:
                token, reply = "", None
                for _ in range(2):  # a second try with a new token when Zoho ended this one early
                    token = await self.access(client, s, refused=token)
                    reply = await client.get(
                        f"https://www.zohoapis.{s['DC']}/books/v3/reports/{name}",
                        params={"organization_id": s["ORG_ID"], **query},
                        headers={"Authorization": f"Zoho-oauthtoken {token}"},
                    )
                    if reply.status_code != 401:
                        break
                body = reply.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise ServiceError(502, "Zoho Books cannot be reached. Try again later.") from exc
        if reply.status_code == 429:
            raise ServiceError(503, "Zoho Books allows no more requests for now. Try again later.")
        if reply.status_code != 200 or not isinstance(body, dict) or body.get("code"):
            raise ServiceError(502, "Zoho Books refused this report.")
        self.reports = {k: v for k, v in self.reports.items() if time.time() < v[0]}
        if len(self.reports) < 60:
            self.reports[key] = (time.time() + KEEP, reply.content)
        return reply.content


books = Books()


@router.get("/reports/{name}")
async def report(name: str, request: Request, session: SessionDep):
    allow(request, session)
    if name not in REPORTS:
        raise ServiceError(404, "Unknown report.")
    settings = zoho_settings()
    if not settings:
        raise ServiceError(503, "The CEO dashboard is not linked to Zoho Books yet (ZOHO_BOOKS_* settings).")
    query = dict(request.query_params)
    if not set(query) <= QUERY or not all(VALUE.fullmatch(v) for v in query.values()):
        raise ServiceError(422, "Unknown report option.")
    return Response(await books.report(settings, name, query), media_type="application/json")
