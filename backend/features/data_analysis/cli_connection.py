"""Run an analysis with a CLI connection saved in Connections (Claude Code or Codex)."""

import asyncio
import json
import shutil
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from cryptography.fernet import InvalidToken

from backend.core.errors import ServiceError
from backend.features.chat.connections import cipher
from backend.features.data_analysis import cli_auth
from backend.features.data_analysis.cli import analyze_with_cli, find_cli
from backend.features.data_analysis.cli_models import list_models
from backend.features.data_analysis.cli_usage import read_limits
from backend.features.data_analysis.planner import Outcome

# One run at a time per connection: the CLI rewrites its login file when it renews the tokens,
# and two runs renewing at once would invalidate each other's refresh token.
_locks: dict[str, asyncio.Lock] = {}
USAGE_WAIT = 8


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
    if not cli_auth.usable(provider, stored):
        raise ServiceError(503, cli_auth.EXPIRED)
    home = cli_auth.home_of(settings.data_dir, connection.id)
    lock = _locks.setdefault(connection.id, asyncio.Lock())
    async with lock:
        on_disk = cli_auth.read_auth(home, provider)
        # A login file the CLI blanked after a failed renewal must not replace the saved one.
        if on_disk is None or not cli_auth.usable(provider, on_disk):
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


async def probe(
    session,
    settings,
    kind: str,
    login: str | None,
    connection,
    action,
    cli: list[str] | None = None,
    wait: float | None = None,
):
    """Run `action(provider, command, env, home)` with a CLI on a login file: the one just imported
    (`login`) or the one stored with `connection`, in a throwaway home folder. Returns the result and
    the login file text when the CLI renewed a login that only the caller holds (an import not saved
    yet), so the caller keeps the working copy. A renewed stored login is saved back. A connection
    busy with a run is waited for at most `wait` seconds (no limit when None), then it is a 409."""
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
    if not login and not cli_auth.usable(provider, text):
        raise ServiceError(503, cli_auth.EXPIRED)
    holder = connection if connection and not login and stored else None
    lock = _locks.setdefault(holder.id, asyncio.Lock()) if holder else None
    root = settings.data_dir / "cli-homes"
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    home = Path(tempfile.mkdtemp(prefix=".probe-", dir=root))
    try:
        if lock:
            try:
                await asyncio.wait_for(lock.acquire(), wait)
            except TimeoutError:
                raise ServiceError(
                    409, "This connection is busy with a response."
                ) from None
        try:
            cli_auth.write_auth(home, provider, text)
            try:
                result = await action(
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
        finally:
            if lock:
                lock.release()
        if changed and not holder:
            try:
                return result, cli_auth.check_auth_file(provider, renewed)
            except ServiceError:
                pass
        return result, None
    finally:
        shutil.rmtree(home, ignore_errors=True)


async def list_cli_models(
    session,
    settings,
    kind: str,
    login: str | None,
    connection=None,
    cli: list[str] | None = None,
) -> tuple[list[dict], str | None]:
    """The models offered by the CLI for a login file (see `probe`)."""
    return await probe(session, settings, kind, login, connection, list_models, cli)


async def cli_limits(
    session, settings, connection, cli: list[str] | None = None
) -> dict:
    """The plan limits (5 hours, week, month) of a saved CLI connection's login. It only waits a few
    seconds behind a running response: a busy connection raises a 409."""
    result, _ = await probe(
        session,
        settings,
        connection.kind,
        None,
        connection,
        read_limits,
        cli,
        USAGE_WAIT,
    )
    return result
