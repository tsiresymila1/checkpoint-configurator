"""Answers that take minutes, through proxies that close a silent request (Cloudflare after 100 seconds).

A fast answer is an ordinary one. After `first` seconds the reply starts, with spaces sent while the work goes on: they
mean nothing before JSON. The status is then already given, so a failure is told in the body: {"failed": {...}}."""

import asyncio
import json
import logging
from collections.abc import Coroutine

from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse

from backend.core.errors import ServiceError

# Enough for a proxy not to keep it back.
BEAT = b" " * 1024


async def patiently(work: Coroutine, first: float = 20, every: float = 15):
    task = asyncio.create_task(work)
    try:
        done, _ = await asyncio.wait({task}, timeout=first)
    except asyncio.CancelledError:
        task.cancel()
        raise
    if done:
        return task.result()

    async def body():
        try:
            while not task.done():
                yield BEAT
                await asyncio.wait({task}, timeout=every)
            try:
                said = jsonable_encoder(task.result())
            except ServiceError as problem:
                said = {"failed": {"status": problem.status_code, "detail": problem.detail}}
            except Exception as problem:  # noqa: BLE001 -- the reply has started: nothing else can tell the screen.
                logging.getLogger(__name__).error("A long answer failed: %s", type(problem).__name__)
                said = {"failed": {"status": 500, "detail": "Something went wrong. Try again."}}
            yield json.dumps(said).encode()
        finally:
            # The person left: the work stops with them.
            task.cancel()

    headers = {"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"}
    return StreamingResponse(body(), media_type="application/json", headers=headers)
