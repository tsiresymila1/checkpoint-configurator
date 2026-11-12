"""The analysis model's seam: the prompt it gets, the queries it runs, and the report it may write.

A scripted model stands in for the real one, so no network or key is needed.
"""

import asyncio
import itertools

import pytest
from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel
from test_data_engine import ORDERS, spreadsheetml

from backend.core.errors import ServiceError
from backend.features.data_analysis.engine import Dataset
from backend.features.data_analysis.planner import analyze
from backend.features.data_analysis.prompt import SYSTEM_PROMPT, build_request
from backend.features.data_analysis.report import (
    QueryRecord,
    numbers_in,
    unverified_numbers,
)

MONTHLY = (
    'SELECT "Month of Date" AS month, SUM(Quantity) AS units, '
    'COUNT(DISTINCT "Document Number") AS orders FROM f1_report GROUP BY 1 ORDER BY 1'
)


def dataset():
    return Dataset.from_files([("orders.xls", spreadsheetml(ORDERS))])


def report(**changes):
    base = {
        "title": "Units by month",
        "language": "en",
        "summary": "January carries 15 of the units, February far fewer.",
        "blocks": [
            {
                "type": "kpi",
                "label": "January units",
                "query": "q1",
                "column": "units",
                "row": 0,
            },
            {
                "type": "chart",
                "kind": "bar",
                "title": "Units per month",
                "query": "q1",
                "x": "month",
                "series": [{"column": "units", "label": "Units"}],
            },
        ],
    }
    return {**base, **changes}


def scripted(*steps):
    """A model that plays the given steps, one per request. A step maps AgentInfo to tool calls."""
    state = {"n": 0}

    def respond(messages, info):
        step = steps[min(state["n"], len(steps) - 1)]
        state["n"] += 1
        return ModelResponse(parts=step(info))

    return FunctionModel(respond), state


def sql(text, purpose="Units per month"):
    return lambda info: [ToolCallPart("run_sql", {"sql": text, "purpose": purpose})]


def final(data):
    return lambda info: [ToolCallPart(info.output_tools[0].name, data)]


def run(model, request="Units per month", **options):
    return asyncio.run(analyze(model, dataset(), request, **options))


def test_the_report_is_filled_from_query_results_not_from_the_model():
    model, _ = scripted(sql(MONTHLY), final(report()))
    outcome = run(model, deal={"name": "Orders", "number": "D-1"})
    blocks = outcome.report["blocks"]
    assert blocks[0]["value"] == "15" and blocks[0]["raw"] == 15
    assert blocks[1]["categories"] == ["2026-01", "2026-02"]
    assert blocks[1]["series"] == [{"name": "Units", "values": [15.0, 2.0]}]
    query = outcome.report["queries"][0]
    assert query["id"] == "q1" and "SUM(Quantity)" in query["sql"]
    assert outcome.steps == ["Units per month"]
    assert outcome.usage["queries"] == 1 and outcome.usage["requests"] == 2


def test_a_number_the_model_made_up_sends_it_back_to_compute_or_drop_it():
    invented = report(summary="The site ships 17 units, which is 63% growth.")
    model, state = scripted(sql(MONTHLY), final(invented), final(report()))
    outcome = run(model)
    assert state["n"] == 3  # query, rejected report, corrected report
    assert "63" not in outcome.report["summary"]


def test_a_block_pointing_at_missing_data_is_corrected():
    wrong = report(
        blocks=[
            {
                "type": "chart",
                "kind": "line",
                "title": "Trend",
                "query": "q1",
                "x": "month",
                "series": [{"column": "volume"}],
            },
            {"type": "kpi", "label": "x", "query": "q7", "column": "units"},
        ]
    )
    model, state = scripted(sql(MONTHLY), final(wrong), final(report()))
    outcome = run(model)
    assert state["n"] == 3 and outcome.report["blocks"][0]["type"] == "kpi"


def test_failed_or_forbidden_queries_are_explained_to_the_model_then_retried():
    model, state = scripted(
        sql("DROP TABLE f1_report"),
        sql("SELECT nope FROM f1_report"),
        sql(MONTHLY),
        final(report()),
    )
    outcome = run(model)
    assert state["n"] == 4 and outcome.usage["queries"] == 1
    # The data is untouched by the refused statement.
    assert dataset().query("SELECT COUNT(*) FROM f1_report")["rows"] == [[3]]


def test_no_report_without_any_query():
    model, _ = scripted(final(report()), final(report()), final(report()))
    with pytest.raises(ServiceError) as failed:
        run(model)
    assert failed.value.status_code == 502


def test_a_model_that_never_gets_the_report_right_ends_with_a_clean_error():
    bad = report(blocks=[{"type": "kpi", "label": "x", "query": "q9", "column": "c"}])
    model, _ = scripted(sql(MONTHLY), final(bad))
    with pytest.raises(ServiceError) as failed:
        run(model)
    assert failed.value.status_code == 502
    assert (
        "UnexpectedModelBehavior" in failed.value.detail
        or "finish" in failed.value.detail
    )


def test_the_prompt_has_the_rules_and_the_schema_but_no_cell_values():
    text = build_request(
        "Pallets per area",
        dataset().schema(),
        {"name": "GSM", "number": "D-0550", "pipeline": "Warehouse Automation"},
        ["Most pallets are 48x40."],
    )
    assert "f1_report" in text and '"Quantity" integer' in text
    assert "D-0550" in text and "Most pallets are 48x40." in text
    assert "between the markers" in text and "Pallets per area" in text
    assert "SO-1" not in text  # no value of any cell
    for rule in (
        "Every figure you compute comes from a query",
        "untrusted",
        "UNION ALL",
        "assumptions",
    ):
        assert rule in SYSTEM_PROMPT
    assert len(SYSTEM_PROMPT) < 9000


def test_the_request_is_cut_and_quoted_so_it_cannot_close_its_markers_early():
    text = build_request("x" * 5000, [])
    assert text.count("x") == 1000 and text.rstrip().endswith('"""')


def test_numbers_are_matched_with_rounding_percentages_and_separators():
    q = QueryRecord("q1", "", "", ["a", "b"], [[1017, 0.942], [2918.4, 12.5]], False, 1)
    queries = {"q1": q}
    assert numbers_in("1,017 pallets, 94.2% and 1 017") == [1017, 94.2, 1017]
    ok = "1,017 pallets, 94.2% of orders, 2,918 shipped, 12.5 per week, 2026, 3 zones"
    assert unverified_numbers([ok], queries) == []
    # Not in any result: flagged, once each.
    assert unverified_numbers(["581,740 units and 581,740 again, 63%"], queries) == [
        "581,740",
        "63",
    ]


# --- HTTP: off by default, needs both permissions, uses the user's model connection ---------------

from test_auth import MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_client_data import scanned

from backend.features.data_analysis import router as analysis_router


def test_the_run_endpoint_is_off_unless_enabled_and_runs_with_the_users_model(
    workspace, monkeypatch
):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    url = f"/api/projects/{project_id}/analysis/run"
    body = {"prompt": "How many rows?", "file_ids": ["f1"]}
    monkeypatch.delenv("ANALYSIS_AI_ENABLED", raising=False)
    off = client.post(url, json=body)
    assert off.status_code == 503 and "not enabled" in off.json()["detail"]

    monkeypatch.setenv("ANALYSIS_AI_ENABLED", "true")
    count = (
        "SELECT COUNT(*) AS n FROM f1_pallets_csv",
        "Count the rows",
    )
    answer = report(
        summary="There are 2 rows.",
        blocks=[{"type": "kpi", "label": "Rows", "query": "q1", "column": "n"}],
    )
    model, _ = scripted(sql(*count), final(answer))
    monkeypatch.setattr(
        analysis_router, "model_for", lambda *a: (model, None, "Scripted model")
    )
    done = client.post(url, json=body)
    assert done.status_code == 200, done.text
    result = done.json()
    assert result["report"]["blocks"][0]["value"] == "2"
    assert result["files"] == ["pallets.csv"] and result["model"] == "Scripted model"
    assert result["usage"]["queries"] == 1

    assert client.post(url, json={**body, "file_ids": ["f4"]}).status_code == 415  # a page, not data
    assert client.post(url, json={**body, "file_ids": ["f3"]}).status_code == 422  # a PDF that cannot be read
    assert client.post(url, json={**body, "file_ids": ["nope"]}).status_code == 404
    assert client.post(url, json={**body, "prompt": "x"}).status_code == 422

    for index, (tools, expected) in enumerate(((["chat"], 403), (["analysis"], 200))):
        email = f"ai{index}@example.com"
        client.post("/api/users", json={**MEMBER, "email": email, "tools": tools})
        client.post(f"/api/projects/{project_id}/members", json={"email": email})
        monkeypatch.setattr(
            analysis_router,
            "model_for",
            lambda *a: (scripted(sql(*count), final(answer))[0], None, "Scripted"),
        )
        with client.__class__(app, headers=client.headers) as member:
            member.post(
                "/api/auth/login", json={"email": email, "password": MEMBER["password"]}
            )
            assert member.post(url, json=body).status_code == expected


# --- Prompt cache: keep what is sent byte-stable, share the key, and report what was cached -------

from pydantic_ai.messages import ModelResponse as _Response
from pydantic_ai.usage import RequestUsage
from pydantic_core import to_jsonable_python

from backend.features.data_analysis.prompt import CACHE_KEY
from backend.features.data_analysis.router import cache_for


def recording(*steps, usage=None):
    """Like `scripted`, and keeps every request the model receives (messages and instructions)."""
    seen, state = [], {"n": 0}

    def respond(messages, info):
        seen.append(to_jsonable_python(messages))
        step = steps[min(state["n"], len(steps) - 1)]
        state["n"] += 1
        return _Response(parts=step(info), usage=usage or RequestUsage())

    return FunctionModel(respond), seen


def test_each_request_of_a_run_extends_the_previous_one_so_the_provider_can_reuse_it():
    model, seen = recording(
        sql(MONTHLY),
        sql("SELECT COUNT(*) AS n FROM f1_report", "Rows"),
        final(report()),
    )
    run(model)
    assert len(seen) == 3
    for before, after in itertools.pairwise(seen):
        # Everything sent before is sent again unchanged, with only new messages added at the end.
        assert after[: len(before)] == before and len(after) > len(before)


def test_two_questions_on_the_same_files_share_everything_up_to_the_request():
    first, seen_a = recording(sql(MONTHLY), final(report()))
    second, seen_b = recording(sql(MONTHLY), final(report()))
    run(first, "Units per month")
    run(second, "Compare January and February")
    a, b = seen_a[0][0], seen_b[0][0]
    assert (
        a["instructions"] == b["instructions"]
        and SYSTEM_PROMPT.strip() == a["instructions"].strip()
    )
    text_a, text_b = a["parts"][0]["content"], b["parts"][0]["content"]
    marker = "Today is"
    assert text_a.split(marker)[0] == text_b.split(marker)[0]
    assert "f1_report" in text_a.split(marker)[0]  # the tables are in the shared part
    assert text_a != text_b  # only the request differs after it


def test_the_cache_key_is_shared_by_users_and_changes_only_with_the_prompt():
    assert CACHE_KEY.startswith("cpg-analysis-") and len(CACHE_KEY) == 23
    responses = {"kind": "openai_responses", "base_url": "https://api.openai.com/v1"}
    a, b = cache_for(responses, "user-a"), cache_for(responses, "user-b")
    assert a["openai_prompt_cache_key"] == b["openai_prompt_cache_key"] == CACHE_KEY
    assert a["openai_store"] is False and a["parallel_tool_calls"] is False
    chat = {"kind": "openai_chat", "base_url": "https://api.openai.com/v1"}
    assert cache_for(chat, "u")["openai_prompt_cache_key"] == CACHE_KEY
    claude = cache_for(
        {"kind": "anthropic", "base_url": "https://api.anthropic.com"}, "u"
    )
    assert claude["anthropic_cache_instructions"] is True
    assert claude["anthropic_cache_messages"] is True
    assert claude["anthropic_cache_tool_definitions"] is True


def test_cached_tokens_are_reported_so_the_saving_can_be_checked():
    usage = RequestUsage(input_tokens=2000, output_tokens=50, cache_read_tokens=1536)
    model, _ = recording(sql(MONTHLY), final(report()), usage=usage)
    outcome = run(model)
    assert outcome.usage["input_tokens"] == 4000
    assert outcome.usage["cache_read_tokens"] == 3072
