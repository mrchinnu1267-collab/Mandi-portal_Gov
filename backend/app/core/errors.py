import logging
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


logger = logging.getLogger("bmc.errors")

STATUS_CODES = {
    400: "bad_request",
    401: "not_authenticated",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    413: "payload_too_large",
    422: "validation_error",
    429: "rate_limit_exceeded",
    500: "internal_error",
    502: "upstream_error",
    503: "service_unavailable",
}


def error_body(code: str, message: str, details=None, request_id: str | None = None) -> dict:
    payload = {"error": {"code": code, "message": message}}
    if details is not None:
        payload["error"]["details"] = details
    if request_id:
        payload["request_id"] = request_id
    return payload


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException):
        detail = exc.detail
        code = STATUS_CODES.get(exc.status_code, "request_failed")
        details = None
        if isinstance(detail, dict):
            code = detail.get("code", code)
            message = detail.get("message", "Request failed")
            details = detail.get("details")
        else:
            message = str(detail)
        return JSONResponse(
            status_code=exc.status_code,
            content=error_body(code, message, details, request.state.request_id),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        issues = []
        for err in exc.errors():
            issues.append(
                {
                    "field": ".".join(str(part) for part in err.get("loc", []) if part != "body"),
                    "message": err.get("msg", "Invalid value"),
                }
            )
        return JSONResponse(
            status_code=422,
            content=error_body(
                "validation_error",
                "Some fields need attention.",
                issues,
                request.state.request_id,
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        logger.exception("Unhandled error request_id=%s", request_id)
        return JSONResponse(
            status_code=500,
            content=error_body(
                "internal_error",
                "Something went wrong on our side. Please try again.",
                None,
                request_id,
            ),
        )

