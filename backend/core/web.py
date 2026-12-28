import mimetypes
from pathlib import Path
from fastapi import Request
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

# Windows can call it plain text, and a browser refuses to run that.
mimetypes.add_type("text/javascript", ".mjs")


class SPAFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await self.find(path, scope)
        # The page names the files of the current build: the browser asks again each time, so a new
        # version is seen without a forced reload. The files themselves carry a hash and stay cached.
        if response.headers.get("content-type", "").startswith("text/html"):
            response.headers["Cache-Control"] = "no-cache"
        # A built file's name changes with its content: the browser keeps it and never asks again.
        elif path.replace(chr(92), "/").lstrip("/").startswith("assets/") and response.status_code in (200, 304):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response

    async def find(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if (
                exc.status_code != 404
                or path.replace(chr(92), "/").lstrip("/").split("/")[0]
                in {"api", "assets", "brand", "fonts"}
                or Path(path).suffix
            ):
                raise
            return await super().get_response("index.html", scope)


async def protect_mutations(request: Request, call_next):
    if request.url.path.startswith("/api/") and request.method in {
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
    }:
        origin = request.headers.get("origin")
        if request.headers.get("x-requested-with") != "checkpoint" or (
            origin and origin not in request.app.state.settings.allowed_origins
        ):
            return JSONResponse(
                {"detail": "Request origin could not be verified."}, status_code=403
            )
    response = await call_next(request)
    # API answers are never cached unless the route says otherwise (map tiles are, privately).
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    return response
