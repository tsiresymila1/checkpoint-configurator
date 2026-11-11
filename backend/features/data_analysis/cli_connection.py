"""Run an analysis with a CLI connection saved in Connections (Claude Code or Codex)."""

import asyncio
import json

from cryptography.fernet import InvalidToken

from backend.core.errors import ServiceError
from backend.features.chat.connections import cipher
from backend.features.data_analysis import cli_auth
from backend.features.data_analysis.cli import analyze_with_cli, find_cli
from backend.features.data_analysis.planner import Outcome

# One run at a time per connection: the CLI rewrites its login file when it renews the tokens,
# and two runs renewing at once would invalidate each other's refresh token.
_locks: dict[str, asyncio.Lock] = {}


def same_login(a: str, b: str) -> bool:
    try:
        return json.loads(a) == json.loads(b)
    except ValueError:
        return False


def keep_renewed_login(session, settings, connection, provider, home, stored):
    """Save the login file the CLI rewrote, so the next run (or a restart) starts from it."""
    renewed = cli_auth.read_auth(home, provider)
    if not renewed or same_login(renewed, stored):
        return
    try:
        compact = cli_auth.check_auth_file(provider, renewed)
    except ServiceError:
        return
    connection.secret = cipher(settings).encrypt(compact.encode()).decode()
    session.add(connection)
    session.commit()


async def analyze_with_connection(
    session,
    settings,
    connection,
    model: str | None,
    files: list[tuple[str, bytes]],
    request: str,
    deal: dict | None = None,
    cli: list[str] | None = None,
) -> Outcome:
    provider = cli_auth.provider_of(connection.kind)
    if not connection.secret:
        raise ServiceError(
            503, "This CLI connection has no login file. Import one in Connections."
        )
    try:
        stored = cipher(settings).decrypt(connection.secret.encode()).decode()
    except (InvalidToken, ValueError):
        raise ServiceError(
            503,
            "The login file cannot be decrypted. An administrator must import it again.",
        ) from None
    home = cli_auth.home_of(settings.data_dir, connection.id)
    lock = _locks.setdefault(connection.id, asyncio.Lock())
    async with lock:
        if cli_auth.read_auth(home, provider) is None:
            cli_auth.write_auth(home, provider, stored)
        try:
            return await analyze_with_cli(
                files,
                request,
                deal,
                cli=cli or [find_cli(provider)],
                model=model,
                provider=provider,
                env=cli_auth.cli_env(provider, home),
            )
        finally:
            keep_renewed_login(session, settings, connection, provider, home, stored)
