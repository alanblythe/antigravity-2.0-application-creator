"""FastAPI backend entrypoint for {{APP_NAME}}."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Generic, TypeVar

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from repository import (
    InMemoryItemRepository,
    Item,
    ItemCreate,
    ItemRepository,
    ItemUpdate,
    SqliteItemRepository,
)

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_STATIC_DIR = BASE_DIR / "static"
APP_NAME = "{{APP_NAME}}"
DEFAULT_CORS_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000"

T = TypeVar("T")


class ApiMeta(BaseModel):
    """Standard metadata block attached to every JSON API response."""

    app: str = APP_NAME
    environment: str
    prototype_mode: bool
    timestamp: str


class ApiError(BaseModel):
    """Structured error object returned inside ApiResponse on failure."""

    code: str
    message: str


class ApiResponse(BaseModel, Generic[T]):
    """Typed JSON response envelope enforced across all backend endpoints."""

    data: T | None = None
    error: ApiError | None = None
    meta: ApiMeta


def _is_prototype_mode() -> bool:
    raw = os.getenv("PROTOTYPE_MODE", "true").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def _build_meta() -> ApiMeta:
    return ApiMeta(
        app=APP_NAME,
        environment=os.getenv("APP_ENV", "development"),
        prototype_mode=_is_prototype_mode(),
        timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )


def _parse_cors_origins(raw_origins: str | None = None) -> list[str]:
    source = raw_origins if raw_origins is not None else os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    return [origin.strip() for origin in source.split(",") if origin.strip()]


def _build_default_repository() -> ItemRepository:
    sqlite_path = os.getenv("SQLITE_DB_PATH", "").strip()
    if sqlite_path:
        return SqliteItemRepository(db_path=sqlite_path)
    if not _is_prototype_mode():
        raise RuntimeError(
            "PROTOTYPE_MODE is disabled, so a persistent database adapter (for example "
            "SQLITE_DB_PATH or a configured Cloud SQL / Spanner repository) is required."
        )
    return InMemoryItemRepository()


def create_app(
    *,
    repository: ItemRepository | None = None,
    static_dir: Path | None = None,
    cors_origins: list[str] | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=f"{APP_NAME} API",
        version="0.1.0",
        description="Cloud Run full-stack FastAPI backend with typed JSON envelopes.",
    )

    repo = repository if repository is not None else _build_default_repository()
    application.state.repository = repo

    origins = cors_origins if cors_origins is not None else _parse_cors_origins()
    application.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @application.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        envelope = ApiResponse[None](
            data=None,
            error=ApiError(code=f"HTTP_{exc.status_code}", message=str(exc.detail)),
            meta=_build_meta(),
        )
        return JSONResponse(status_code=exc.status_code, content=envelope.model_dump())

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        envelope = ApiResponse[None](
            data=None,
            error=ApiError(code="VALIDATION_ERROR", message=str(exc.errors())),
            meta=_build_meta(),
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content=envelope.model_dump(),
        )

    @application.get("/healthz", response_model=ApiResponse[dict[str, str]])
    def healthz() -> ApiResponse[dict[str, str]]:
        return ApiResponse(data={"status": "ok"}, error=None, meta=_build_meta())

    @application.get("/api/v1/status", response_model=ApiResponse[dict[str, Any]])
    def api_status() -> ApiResponse[dict[str, Any]]:
        return ApiResponse(
            data={
                "service": APP_NAME,
                "status": "healthy",
                "runtime": "{{RUNTIME}}",
                "prototype_mode": _is_prototype_mode(),
                "storage_backend": repo.backend_name,
                "item_count": repo.count(),
            },
            error=None,
            meta=_build_meta(),
        )

    @application.get("/api/v1/items", response_model=ApiResponse[list[Item]])
    def list_items() -> ApiResponse[list[Item]]:
        return ApiResponse(data=repo.list_items(), error=None, meta=_build_meta())

    @application.post(
        "/api/v1/items",
        response_model=ApiResponse[Item],
        status_code=status.HTTP_201_CREATED,
    )
    def create_item(payload: ItemCreate) -> ApiResponse[Item]:
        created = repo.create_item(payload)
        return ApiResponse(data=created, error=None, meta=_build_meta())

    @application.patch("/api/v1/items/{item_id}", response_model=ApiResponse[Item])
    def update_item(item_id: str, payload: ItemUpdate) -> ApiResponse[Item]:
        updated = repo.update_item(item_id, payload)
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Item '{item_id}' not found.",
            )
        return ApiResponse(data=updated, error=None, meta=_build_meta())

    @application.delete("/api/v1/items/{item_id}", response_model=ApiResponse[dict[str, str]])
    def delete_item(item_id: str) -> ApiResponse[dict[str, str]]:
        deleted = repo.delete_item(item_id)
        if not deleted:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Item '{item_id}' not found.",
            )
        return ApiResponse(data={"deleted": item_id}, error=None, meta=_build_meta())

    resolved_static = (
        static_dir
        if static_dir is not None
        else Path(os.getenv("STATIC_DIR", str(DEFAULT_STATIC_DIR)))
    )
    if resolved_static.is_dir():
        application.mount(
            "/",
            StaticFiles(directory=str(resolved_static), html=True),
            name="static",
        )
    else:

        @application.get("/", response_model=ApiResponse[dict[str, str]])
        def root_envelope() -> ApiResponse[dict[str, str]]:
            return ApiResponse(
                data={
                    "service": APP_NAME,
                    "message": f"{APP_NAME} FastAPI backend is running.",
                    "health": "/healthz",
                    "status": "/api/v1/status",
                    "items": "/api/v1/items",
                    "docs": "/docs",
                },
                error=None,
                meta=_build_meta(),
            )

    return application


app = create_app()
