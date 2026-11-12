"""Ask an API endpoint which models it serves (`GET /models`), to fill the model list of a connection."""

import httpx

from backend.core.errors import ServiceError


def listing(kind: str, base_url: str) -> tuple[str, dict]:
    if kind == "anthropic":
        return f"{base_url}/v1/models?limit=1000", {"anthropic-version": "2023-06-01"}
    return f"{base_url}/models", {}


async def api_models(kind: str, base_url: str, key: str) -> list[dict]:
    """Model ids from an OpenAI-compatible or Anthropic endpoint. The error never repeats the key."""
    url, headers = listing(kind, base_url)
    if key:
        if kind == "anthropic":
            headers["x-api-key"] = key
        else:
            headers["Authorization"] = f"Bearer {key}"
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
            answer = await client.get(url, headers=headers)
    except httpx.HTTPError:
        raise ServiceError(
            502, "The endpoint could not be reached. Check the API base URL."
        ) from None
    if answer.status_code in (401, 403):
        raise ServiceError(502, "The endpoint refused the API key.")
    if answer.status_code >= 400:
        raise ServiceError(
            502,
            f"The endpoint does not list its models (HTTP {answer.status_code}). Type the model IDs instead.",
        )
    try:
        data = answer.json().get("data")
    except (ValueError, AttributeError):
        data = None
    if not isinstance(data, list):
        raise ServiceError(
            502, "The endpoint answered, but not with a model list. Type the model IDs."
        )
    models = {}
    for item in data:
        if isinstance(item, dict) and isinstance(item.get("id"), str) and item["id"]:
            name = item.get("display_name") or item["id"]
            models[item["id"]] = {
                "value": item["id"],
                "label": name,
                "default": False,
            }
    if not models:
        raise ServiceError(502, "The endpoint returned no models.")
    return sorted(models.values(), key=lambda m: m["value"])
