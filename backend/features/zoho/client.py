"""Reads Zoho's REST API with a refresh token. It only ever sends GET requests."""

import asyncio
import logging
import os
import time

import httpx

from backend.core.errors import ServiceError

logger = logging.getLogger("checkpoint.zoho")

EARLY = 300  # seconds: a token is renewed before it ends
RETRY_AFTER_FAILURE = 60
MAX_WAIT = 5


class TooLarge(Exception):
    """The answer is longer than the caller accepts."""


class ZohoClient:
    def __init__(self, client_id, client_secret, refresh_token, dc="com", transport=None):
        self.credentials = {
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
        }
        self.dc, self.transport = dc, transport
        self.access, self.granted, self.until = "", (), 0.0
        self.failed_at = None
        self.loop = self.http = self.lock = None

    @classmethod
    def from_env(cls):
        values = [os.getenv(f"ZOHO_{key}", "").strip() for key in ("CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN")]
        return cls(*values, dc=os.getenv("ZOHO_DC", "").strip() or "com") if all(values) else None

    def _connect(self):
        """One connection pool, for the event loop that is running."""
        loop = asyncio.get_running_loop()
        if self.loop is not loop:
            self.loop, self.lock = loop, asyncio.Lock()
            self.http = httpx.AsyncClient(
                timeout=httpx.Timeout(60, connect=15), transport=self.transport, follow_redirects=True
            )

    async def _token(self, refused=""):
        """The access token. `refused` is one that Zoho no longer accepts."""
        self._connect()
        async with self.lock:
            if self.access and self.access != refused and time.monotonic() < self.until:
                return self.access
            if self.failed_at is not None and time.monotonic() - self.failed_at < RETRY_AFTER_FAILURE:
                raise ServiceError(502, "Zoho refused the API credentials of the server.")
            try:
                response = await self.http.post(
                    f"https://accounts.zoho.{self.dc}/oauth/v2/token",
                    data={**self.credentials, "grant_type": "refresh_token"},
                )
                body = response.json()
                access = body["access_token"]
            except (httpx.HTTPError, ValueError, KeyError, TypeError):
                self.failed_at = time.monotonic()
                logger.warning("Zoho did not give an API access token")
                raise ServiceError(502, "Zoho refused the API credentials of the server.") from None
            self.access, self.failed_at = access, None
            self.granted = tuple(str(body.get("scope", "")).replace(",", " ").split())
            self.until = time.monotonic() + int(body.get("expires_in", 3600)) - EARLY
            return access

    async def scopes(self):
        await self._token()
        return self.granted

    async def get(self, url, params, max_bytes):
        """The bytes of an answer: b"" when Zoho has nothing."""
        token = await self._token()
        for attempt in range(3):
            headers = {"Authorization": "Zoho-oauthtoken " + token}
            try:
                async with self.http.stream("GET", url, params=params, headers=headers) as response:
                    data = await self._body(response, max_bytes)
            except httpx.HTTPError:
                raise ServiceError(502, "Zoho could not be reached.") from None
            if response.is_success:
                return data
            if response.status_code == 401 and b"SCOPE" not in data and attempt == 0:
                token = await self._token(refused=token)
            elif response.status_code == 429 and attempt < 2:
                wait = response.headers.get("Retry-After", "")
                await asyncio.sleep(min(int(wait) if wait.isdigit() else 1, MAX_WAIT))
            else:
                break
        logger.warning("Zoho API answered %s for %s", response.status_code, response.url.path)
        raise ServiceError(502, f"Zoho could not read the requested data ({response.status_code}).")

    @staticmethod
    async def _body(response, max_bytes):
        data = bytearray()
        async for chunk in response.aiter_bytes():
            data += chunk
            if len(data) > max_bytes:
                raise TooLarge
        return bytes(data)
