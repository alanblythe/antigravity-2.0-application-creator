"""Idempotent event processor with SQLite/in-memory deduplication and OpenTelemetry spans."""

from __future__ import annotations

import json
import os
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from _compat import SimpleSpanProcessor, TracerProvider, otel_trace

BASE_DIR = Path(__file__).resolve().parent
SCHEMA_PATH = BASE_DIR / "schema.sql"
DEFAULT_TRACER_NAME = "{{APP_SLUG}}.worker"


@dataclass(frozen=True)
class ProcessResult:
    """Structured outcome returned by `process_event`."""

    event_id: str
    processed: bool
    duplicate: bool


def _is_prototype_mode() -> bool:
    raw = os.environ.get("PROTOTYPE_MODE", "true").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def resolve_default_db_target() -> str | Path:
    """Resolve SQLite target path based on `WORKER_DB_PATH` and `PROTOTYPE_MODE`."""
    configured = os.environ.get("WORKER_DB_PATH", "").strip()
    if configured:
        return configured if configured == ":memory:" else Path(configured)
    if _is_prototype_mode():
        return ":memory:"
    state_dir = BASE_DIR / ".state"
    state_dir.mkdir(parents=True, exist_ok=True)
    return state_dir / "{{APP_SLUG}}_events.db"


class IdempotencyStore:
    """SQLite-backed event deduplication store supporting `:memory:` and file durability."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        target = resolve_default_db_target() if db_path is None else db_path
        if isinstance(target, Path):
            target.parent.mkdir(parents=True, exist_ok=True)
            self._target = str(target)
        else:
            self._target = target

        self._conn = sqlite3.connect(self._target)
        schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
        with self._conn:
            self._conn.executescript(schema_sql)

    @property
    def target(self) -> str:
        return self._target

    def try_record(self, event_id: str, payload: dict[str, Any]) -> bool:
        """Atomically record `event_id` if unseen; return True when newly recorded."""
        now_iso = datetime.now(timezone.utc).isoformat()
        payload_json = json.dumps(payload, sort_keys=True, default=str)
        with self._conn:
            cursor = self._conn.execute(
                "INSERT OR IGNORE INTO processed_events (event_id, payload_json, processed_at) "
                "VALUES (?, ?, ?)",
                (event_id, payload_json, now_iso),
            )
        return cursor.rowcount == 1

    def contains(self, event_id: str) -> bool:
        cursor = self._conn.execute(
            "SELECT 1 FROM processed_events WHERE event_id = ? LIMIT 1",
            (event_id,),
        )
        return cursor.fetchone() is not None

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> IdempotencyStore:
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        self.close()


_default_store: IdempotencyStore | None = None
_default_provider: TracerProvider | None = None


def _get_default_store() -> IdempotencyStore:
    global _default_store
    if _default_store is None:
        _default_store = IdempotencyStore()
    return _default_store


def configure_tracer_provider(exporter: Any | None = None) -> TracerProvider:
    """Create and optionally register a `TracerProvider` for {{APP_NAME}}."""
    provider = TracerProvider()
    if exporter is not None:
        provider.add_span_processor(SimpleSpanProcessor(exporter))
    return provider


def _get_default_tracer_provider() -> Any:
    global _default_provider
    if _default_provider is None:
        _default_provider = TracerProvider()
        otel_trace.set_tracer_provider(_default_provider)
    return _default_provider


def validate_event(event: dict[str, Any]) -> str:
    """Validate incoming event dictionary and return normalized non-empty `event_id`."""
    if not isinstance(event, dict):
        raise ValueError("Event must be a dictionary payload.")
    raw_id = event.get("id")
    if not isinstance(raw_id, str) or not raw_id.strip():
        raise ValueError("Event payload must contain a non-empty string 'id'.")
    return raw_id.strip()


def process_event(
    event: dict[str, Any],
    *,
    store: IdempotencyStore | None = None,
    tracer_provider: TracerProvider | None = None,
) -> ProcessResult:
    """Validate and process an event idempotently with OpenTelemetry tracing."""
    event_id = validate_event(event)
    active_store = store if store is not None else _get_default_store()
    provider = tracer_provider if tracer_provider is not None else _get_default_tracer_provider()
    tracer = provider.get_tracer(DEFAULT_TRACER_NAME)

    with tracer.start_as_current_span("process_event") as span:
        span.set_attribute("event.id", event_id)
        newly_recorded = active_store.try_record(event_id, event)
        duplicate = not newly_recorded
        processed = newly_recorded
        span.set_attribute("event.duplicate", duplicate)
        span.set_attribute("event.processed", processed)
        return ProcessResult(
            event_id=event_id,
            processed=processed,
            duplicate=duplicate,
        )
