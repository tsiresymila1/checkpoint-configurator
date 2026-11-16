"""How the server introduces itself to OpenStreetMap's public services."""

import os

import httpx


def user_agent() -> str:
    contact = os.getenv("GEOVIEW_CONTACT", "").strip()[:200]
    return (
        f"CPG-Studio-GeoView/1.0 ({contact})" if contact else "CPG-Studio-GeoView/1.0"
    )


async def post(url: str, data: dict, timeout: float = 30) -> httpx.Response:
    async with httpx.AsyncClient(
        timeout=timeout, headers={"User-Agent": user_agent()}, follow_redirects=False
    ) as client:
        return await client.post(url, data=data)


async def get(url: str, params: dict | None = None, timeout: float = 20) -> httpx.Response:
    async with httpx.AsyncClient(
        timeout=timeout, headers={"User-Agent": user_agent()}, follow_redirects=False
    ) as client:
        return await client.get(url, params=params)
