"""A long answer keeps its request alive, and still tells what failed."""

import asyncio
import json

import pytest

from backend.core.errors import ServiceError
from backend.core.patience import patiently


async def work(seconds, result):
    await asyncio.sleep(seconds)
    if isinstance(result, Exception):
        raise result
    return result


async def sent(response):
    return [chunk async for chunk in response.body_iterator]


def test_a_fast_answer_is_an_ordinary_one():
    assert asyncio.run(patiently(work(0, {"a": 1}))) == {"a": 1}
    with pytest.raises(ServiceError):
        asyncio.run(patiently(work(0, ServiceError(429, "Enough."))))


def test_a_slow_answer_sends_spaces_then_its_json():
    async def run(result):
        return await sent(await patiently(work(0.1, result), first=0.01, every=0.02))

    parts = asyncio.run(run({"a": 1}))
    assert len(parts) > 2 and parts[0].strip() == b"" and json.loads(b"".join(parts)) == {"a": 1}
    assert json.loads(b"".join(asyncio.run(run(ServiceError(504, "Busy."))))) == {"failed": {"status": 504, "detail": "Busy."}}
    failed = json.loads(b"".join(asyncio.run(run(RuntimeError("secret")))))
    assert failed["failed"]["status"] == 500 and "secret" not in failed["failed"]["detail"]


def test_the_work_stops_when_the_person_leaves():
    async def run():
        stopped = []

        async def long():
            try:
                await asyncio.sleep(10)
            except asyncio.CancelledError:
                stopped.append(True)
                raise

        response = await patiently(long(), first=0.01, every=0.01)
        await anext(response.body_iterator)
        await response.body_iterator.aclose()
        await asyncio.sleep(0.01)
        return stopped

    assert asyncio.run(run()) == [True]
