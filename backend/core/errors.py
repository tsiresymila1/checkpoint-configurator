import logging

from fastapi import Request
from fastapi.responses import JSONResponse


class ServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code, self.detail = status_code, detail
        super().__init__(detail)


async def service_error_handler(request: Request, exc: ServiceError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


logger = logging.getLogger("checkpoint.errors")


async def unexpected_error_handler(request: Request, exc: Exception):
    """Log the traceback and name the exception class, never its message (it may hold secrets)."""
    logger.error(
        "Unhandled error on %s %s", request.method, request.url.path, exc_info=exc
    )
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Unexpected server error ({type(exc).__name__}). "
            "The details are in the server log."
        },
    )
