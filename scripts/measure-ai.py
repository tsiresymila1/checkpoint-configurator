"""Measures what Warehouse Wizard Lite asks of an AI model: seconds, tokens and cost of each kind of request.

    .venv/bin/python scripts/measure-ai.py FOLDER [--runs 2] [--together 3] [--price 4 20]

FOLDER holds one plan as the browser sends it: page.jpg, q0.jpg to q3.jpg (its quarters), words.txt and part0.jpg to
part3.jpg (the answer drawn over it). The Claude Code signed in on this computer answers, so this is for a developer's
machine only. `--price` is in US dollars for a million tokens in and out; nothing is taken as read from a cache."""

import argparse
import asyncio
import json
import sys
import time
from contextvars import ContextVar
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from backend.features.chat import cli_chat  # noqa: E402
from backend.features.lite.ask_ai import Figures, rewrite  # noqa: E402
from backend.features.plan_reading import router as plans  # noqa: E402

SENTENCES = [
    "we need two more doors and the building 20 feet higher",
    "passe à 4 500 palettes et ajoute un bureau de 3 000 pieds carrés",
    "change the pallets to 48 by 40, 54 high, around 1,800 pounds, and store them double deep",
]
NOW = Figures(building="new", length_ft=400, width_ft=250, clear_height_ft=32, dock_doors=10, positions=4000, pallet_width_in=40, pallet_length_in=48, pallet_height_in=60)  # fmt: skip


used: ContextVar[dict] = ContextVar("used")
run = cli_chat.run


async def listening(*args, **kwargs):
    """The run itself, with the tokens it tells at its end kept for whoever asked."""
    async for event in run(*args, **kwargs):
        if event["type"] == "end":
            used.get().update(event["usage"])
        yield event


async def measured(what: str, ask, lines: list):
    tokens, failed, found, start = {}, "", None, time.monotonic()
    used.set(tokens)
    try:
        found = await ask
    except Exception as problem:  # noqa: BLE001 -- a failure is a result of the measure.
        failed = f"{type(problem).__name__}: {problem}"
    lines.append({"what": what, "seconds": round(time.monotonic() - start), "in": tokens.get("input_tokens", 0) + tokens.get("cached_tokens", 0), "out": tokens.get("output_tokens", 0), "failed": failed})  # fmt: skip
    print(json.dumps(lines[-1]), flush=True)
    return found


async def main():
    say = argparse.ArgumentParser()
    say.add_argument("folder", type=Path)
    say.add_argument("--runs", type=int, default=2)
    say.add_argument("--together", type=int, default=3)
    say.add_argument("--price", type=float, nargs=2, default=(4, 20))
    say.add_argument("--model", default="opus")
    told = say.parse_args()
    config, lines = {"kind": "cli_claude", "model": told.model, "local": True}, []
    picture = lambda name: (told.folder / name).read_bytes()  # noqa: E731
    page, quarters = picture("page.jpg"), [picture(f"q{i}.jpg") for i in range(4)]
    words, parts = (told.folder / "words.txt").read_text(), [picture(f"part{i}.jpg") for i in range(4)]
    cli_chat.run = listening

    def read():
        return plans.read_plan(config, None, None, page, words, quarters)

    found = None
    for _ in range(told.runs):
        found = await measured("plan reading", read(), lines) or found
    if found:
        asked = "Check this answer against the page.\n\nPicture 1 is the whole page. The next ones are its parts, with the answer drawn over them.\n\nThe answer:\n" + found.model_dump_json(exclude_none=True)  # fmt: skip
        for _ in range(told.runs):
            await measured("plan check", plans.check_plan(config, None, None, asked, [page, *parts]), lines)
    for sentence in SENTENCES:
        await measured("sentence", rewrite(config, None, None, sentence, NOW), lines)
    # A task each: every one keeps its own tokens.
    await asyncio.gather(*(asyncio.create_task(measured(f"plan reading, {told.together} together", read(), lines)) for _ in range(told.together)))

    print(f"\n{'request':32}{'runs':>5}{'failed':>7}{'seconds':>12}{'tokens in':>12}{'out':>9}{'US$ each':>10}")
    for what in dict.fromkeys(line["what"] for line in lines):
        all_, good = [x for x in lines if x["what"] == what], [x for x in lines if x["what"] == what and not x["failed"]]
        if not good:
            print(f"{what:32}{len(all_):>5}{len(all_):>7}")
            continue
        mean = lambda key: sum(x[key] for x in good) / len(good)  # noqa: E731
        cost = (mean("in") * told.price[0] + mean("out") * told.price[1]) / 1e6
        spread = f"{min(x['seconds'] for x in good)}-{max(x['seconds'] for x in good)}"
        print(f"{what:32}{len(all_):>5}{len(all_) - len(good):>7}{spread:>12}{mean('in'):>12,.0f}{mean('out'):>9,.0f}{cost:>10.3f}")


if __name__ == "__main__":
    asyncio.run(main())
