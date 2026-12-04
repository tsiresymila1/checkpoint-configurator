"""Every CRM record of a module, read once and kept for a while.

GeoView shows the whole CRM on the map, so the browser asks for everything in one go instead of page by
page. Reading ~1000 accounts takes a minute, so it runs in the background: the browser asks again until
the answer says `ready`, and shows the progress meanwhile. The result is kept for a quarter of an hour
(per Zoho user: the CRM may show different records to different people); when it is older, the old
answer is still returned while a new one is read.

A deal has no address of its own in Zoho: it gets the one of its account.
"""

import asyncio
import logging
import time
from dataclasses import dataclass, field

from backend.core.errors import ServiceError
from backend.features.projects.zoho import normalize

logger = logging.getLogger("checkpoint.geoview")

TTL_SECONDS = 15 * 60
RETRY_SECONDS = 20
BULK_PAGE_SIZE = 200  # Zoho's maximum; a tool that ignores it is detected and read 25 at a time
MAX_PAGED_RECORDS = 2000  # Zoho numbers pages only up to this many records
WAVE = 4  # pages read at the same time
RANGES_AT_ONCE = 3

# What a deal takes from its account.
FROM_ACCOUNT = ("address", "city", "state", "country", "industry", "storage_type", "account_type")


@dataclass
class Load:
    module: str
    started_at: float = field(default_factory=time.time)
    finished_at: float = 0.0
    loaded: int = 0
    items: list[dict] = field(default_factory=list)
    # What has been read so far, in the order it came: the browser gets it while the read goes on.
    partial: dict[str, dict] = field(default_factory=dict)
    error: str = ""
    truncated: bool = False
    task: asyncio.Task | None = None

    @property
    def done(self) -> bool:
        return self.finished_at > 0


@dataclass
class Slot:
    """What is known for one (user, module): the last finished read and the one in progress."""

    current: Load | None = None
    running: Load | None = None


_slots: dict[tuple[str, str], Slot] = {}


def reset() -> None:
    """For tests: forget everything that was read."""
    _slots.clear()


def keep(load: Load, items: list[dict]) -> None:
    """Records read so far, available to the browser before the whole read is over."""
    for item in items:
        load.partial.setdefault(item["id"], item)


async def fetch(reader, module, **options):
    """One page, tried again when the connection to Zoho hiccups (a long read makes many calls)."""
    for attempt in range(3):
        try:
            return await reader.crm_records(module, **options)
        except ServiceError as exc:
            if attempt == 2 or exc.status_code < 500:
                raise
        except Exception:
            if attempt == 2:
                raise
        await asyncio.sleep(0.5 * (attempt + 1))


async def read_pages(reader, module, size, fresh, order, first, load, base=0, id_between=None):
    """The pages Zoho can number (up to 2,000 records), several at a time. Returns (records, more)."""
    items = list(first["items"])
    more = first["has_more"]
    keep(load, items)
    load.loaded = max(load.loaded, base + len(items))
    last_page, page = max(1, MAX_PAGED_RECORDS // size), 2
    while more and page <= last_page:
        pages = list(range(page, min(page + WAVE, last_page + 1)))
        results = await asyncio.gather(
            *(
                fetch(
                    reader, module, page=p, fresh=fresh, page_size=size, sort_order=order, id_between=id_between
                )
                for p in pages
            ),
            return_exceptions=True,
        )
        for result in results:
            if isinstance(result, BaseException):
                raise result
            items.extend(result["items"])
            keep(load, result["items"])
            load.loaded = max(load.loaded, base + len(items))
            more = result["has_more"]
            if not more:
                break
        page += WAVE
    return items, more


async def read_window(reader, module, size, fresh, load, seen, low, high) -> list[tuple[int, int]]:
    """One range of ids. A range holding more than 2,000 records (its last numbered page is full and has a
    next one) is not read but cut in two, which is returned; otherwise its records are read."""
    last_page = max(1, MAX_PAGED_RECORDS // size)
    window = (low, high)
    if high > low:
        probe = await fetch(reader, module, page=last_page, fresh=fresh, page_size=size, id_between=window)
        if probe["has_more"] and probe["rows"]:
            middle = (low + high) // 2
            return [(low, middle), (middle + 1, high)]
    first = await fetch(reader, module, page=1, fresh=fresh, page_size=size, id_between=window)
    found, _ = await read_pages(reader, module, size, fresh, "", first, load, id_between=window)
    if any(not low <= int(item["id"]) <= high for item in found):
        raise ServiceError(502, "The CRM tool ignored the range of ids it was asked for.")
    for item in found:
        seen[item["id"]] = item
    keep(load, found)
    load.loaded = max(load.loaded, len(seen))  # the windows read again what the first pages gave
    return []


async def read_windows(reader, module, size, fresh, load, seen) -> None:
    """Every record, range of ids by range of ids (Zoho does not number pages past 2,000 records): a range
    with more is cut in two, and ids are unique so a cut always gets smaller. Ranges are read three at a time."""
    newest = await fetch(reader, module, page=1, fresh=fresh, page_size=1)
    oldest = await fetch(reader, module, page=1, fresh=fresh, page_size=1, sort_order="asc")
    if not newest["items"] or not oldest["items"]:
        return
    todo = [(int(oldest["items"][0]["id"]), int(newest["items"][0]["id"]))]
    while todo:
        batch, todo = todo[:RANGES_AT_ONCE], todo[RANGES_AT_ONCE:]
        for cuts in await asyncio.gather(
            *(read_window(reader, module, size, fresh, load, seen, low, high) for low, high in batch)
        ):
            todo.extend(cuts)


async def read_all(reader, module: str, load: Load, fresh: bool) -> None:
    """Every record of the module into `load.items`."""
    size = BULK_PAGE_SIZE
    first = await fetch(reader, module, page=1, fresh=fresh, page_size=size)
    if first["has_more"] and first["rows"] < size * 0.9:
        # The tool did not give the page size asked for: its offsets would skip records, so read it
        # again with the size it really uses.
        size = max(1, first["rows"])
        first = await fetch(reader, module, page=1, fresh=fresh, page_size=size)
    items, more = await read_pages(reader, module, size, fresh, "", first, load)
    seen = {i["id"]: i for i in items}
    if more:
        seen = {}  # the windows read everything again, from the start
        try:
            await read_windows(reader, module, size, fresh, load, seen)
        except ServiceError:
            # The tool cannot cut the list in pieces: what the first pages gave is kept.
            load.truncated = True
            seen = {i["id"]: i for i in items}
    load.items = list(seen.values())
    load.loaded = len(load.items)


def with_account_addresses(deals: list[dict], accounts: list[dict]) -> list[dict]:
    by_id = {a["id"]: a for a in accounts}
    by_name = {normalize(a["name"]): a for a in accounts if a["name"]}
    joined = []
    for deal in deals:
        account = by_id.get(deal["account_id"]) or by_name.get(normalize(deal["account_name"]))
        if account:
            deal = {**deal, **{k: deal[k] or account[k] for k in FROM_ACCOUNT}}
        joined.append(deal)
    return joined


async def run(reader, module: str, load: Load, fresh: bool, user_id: str) -> None:
    try:
        accounts = None
        if module == "Deals" and reader.crm_modules()["Accounts"]:
            # The accounts (whose addresses the deals take) are read at the same time as the deals.
            accounts = await ensure(reader, "Accounts", user_id, fresh=False)
        await read_all(reader, module, load, fresh)
        if accounts is not None:
            await accounts.task  # type: ignore[misc]
            if accounts.error:
                raise ServiceError(502, f"The accounts could not be read: {accounts.error}")
            load.items = with_account_addresses(load.items, accounts.items)
    except ServiceError as exc:
        load.error = str(exc.detail)
    except Exception as exc:  # A background task must end with an answer, never silently.
        logger.exception("GeoView could not read %s", module)
        load.error = f"Unexpected {type(exc).__name__}: the details are in the server log."
    finally:
        load.finished_at = time.time()


async def ensure(reader, module: str, user_id: str, fresh: bool = False) -> Load:
    """The read that answers a request: the finished one while it is recent, else one is started."""
    slot = _slots.setdefault((user_id, module), Slot())
    if fresh and slot.running is None:
        slot.current = None
    current = slot.current
    # A read that failed is tried again soon; a good one is kept for a while.
    age_limit = RETRY_SECONDS if current is not None and current.error else TTL_SECONDS
    expired = current is None or time.time() - current.finished_at > age_limit
    if (expired or fresh) and slot.running is None:
        load = Load(module)
        slot.running = load

        async def work():
            await run(reader, module, load, fresh, user_id)
            if slot.running is load:
                slot.running = None
                # A failed read never replaces a good one.
                if not load.error or slot.current is None:
                    slot.current = load

        load.task = asyncio.create_task(work())
    return slot.current if slot.current is not None else slot.running  # type: ignore[return-value]


def describe(load: Load, slot_running: Load | None, since: int = 0) -> dict:
    refreshing = slot_running is not None and slot_running is not load
    if load.done:
        if load.error and not load.items:
            return {"status": "error", "loaded": 0, "error": load.error}
        return {
            "status": "ready",
            "loaded": load.loaded,
            "items": load.items,
            "truncated": load.truncated,
            "error": load.error,
            "refreshing": refreshing,
            "loaded_at": load.finished_at,
        }
    # Only what the browser does not have yet: `since` is how many records it already holds.
    return {
        "status": "loading",
        "loaded": load.loaded,
        "offset": since,
        "items": list(load.partial.values())[since:],
    }


async def answer(reader, module: str, user_id: str, fresh: bool = False, since: int = 0) -> dict:
    load = await ensure(reader, module, user_id, fresh)
    return describe(load, _slots[(user_id, module)].running, since)
