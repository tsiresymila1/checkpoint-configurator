"""Run an analysis with a CLI connection saved in Connections (Claude Code or Codex)."""

import asyncio
import json
import shutil
import tempfile
from contextlib import asynccontextmanager, nullcontext
from pathlib import Path

from cryptography.fernet import InvalidToken

from backend.core.errors import ServiceError
from backend.features.chat.connections import cipher
from backend.features.data_analysis import cli_auth
from backend.features.data_analysis.cli import analyze_with_cli, find_cli
from backend.features.data_analysis.cli_models import list_models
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


@asynccontextmanager
async def cli_run(session, settings, connection):
    """The home folder, environment and CLI name to run a saved CLI connection with, one run at a
    time. The login file the CLI renews while it runs is saved back when the run ends."""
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
            yield provider, cli_auth.cli_env(provider, home)
        finally:
            keep_renewed_login(session, settings, connection, provider, home, stored)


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
    async with cli_run(session, settings, connection) as (provider, env):
        return await analyze_with_cli(
            files,
            request,
            deal,
            cli=cli or [find_cli(provider)],
            model=model,
            provider=provider,
            env=env,
        )


async def list_cli_models(
    session,
    settings,
    kind: str,
    login: str | None,
    connection=None,
    cli: list[str] | None = None,
) -> tuple[list[dict], str | None]:
    """The models offered by the CLI for a login file: the one just imported (`login`) or the one
    stored with `connection`. Also returns the login file text when the CLI renewed a login that
    only the caller holds (an import not saved yet), so the caller keeps the working copy."""
    provider = cli_auth.provider_of(kind)
    stored = None
    if connection and connection.secret and connection.kind == kind:
        try:
            stored = cipher(settings).decrypt(connection.secret.encode()).decode()
        except (InvalidToken, ValueError):
            stored = None
    text = login or stored
    if not text:
        raise ServiceError(422, "Import the login file first.")
    holder = connection if connection and not login and stored else None
    root = settings.data_dir / "cli-homes"
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    home = Path(tempfile.mkdtemp(prefix=".models-", dir=root))
    lock = _locks.setdefault(holder.id, asyncio.Lock()) if holder else nullcontext()
    try:
        async with lock:
            cli_auth.write_auth(home, provider, text)
            try:
                models = await list_models(
                    provider,
                    cli or [find_cli(provider)],
                    cli_auth.cli_env(provider, home),
                    home,
                )
            finally:
                renewed = cli_auth.read_auth(home, provider)
                changed = bool(renewed) and not same_login(renewed, text)
                if changed and holder:
                    keep_renewed_login(session, settings, holder, provider, home, text)
        if changed and not holder:
            try:
                return models, cli_auth.check_auth_file(provider, renewed)
            except ServiceError:
                pass
        return models, None
    finally:
        shutil.rmtree(home, ignore_errors=True)
