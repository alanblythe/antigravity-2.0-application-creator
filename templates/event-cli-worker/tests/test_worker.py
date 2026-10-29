"""Unit and CLI integration tests for {{APP_NAME}} worker idempotency and tracing."""

from __future__ import annotations

import json
import signal
import threading
import time
from pathlib import Path

import pytest

from _compat import CliRunner, InMemorySpanExporter
from cli import app, request_shutdown
from worker import IdempotencyStore, ProcessResult, configure_tracer_provider, process_event


def test_process_event_first_delivery_marks_processed() -> None:
    with IdempotencyStore(db_path=":memory:") as store:
        result = process_event({"id": "evt-001", "action": "sync"}, store=store)
        assert result == ProcessResult(event_id="evt-001", processed=True, duplicate=False)
        assert store.contains("evt-001") is True


def test_process_event_duplicate_id_returns_idempotent_duplicate(tmp_path: Path) -> None:
    db_file = tmp_path / "dedup.sqlite3"
    with IdempotencyStore(db_path=db_file) as store:
        first = process_event({"id": "evt-dup-42", "seq": 1}, store=store)
        second = process_event({"id": "evt-dup-42", "seq": 1}, store=store)

    assert first.processed is True
    assert first.duplicate is False
    assert second.processed is False
    assert second.duplicate is True

    # Verify durability across fresh SQLite store instances.
    with IdempotencyStore(db_path=db_file) as reopened:
        third = process_event({"id": "evt-dup-42", "seq": 2}, store=reopened)
        assert third == ProcessResult(event_id="evt-dup-42", processed=False, duplicate=True)


@pytest.mark.parametrize(
    "invalid_event",
    [
        {},
        {"id": ""},
        {"id": "   "},
        {"id": None},
        {"id": 12345},
    ],
)
def test_process_event_missing_or_empty_id_raises_value_error(
    invalid_event: dict[str, object],
) -> None:
    with IdempotencyStore(db_path=":memory:") as store:
        with pytest.raises(ValueError, match="id"):
            process_event(invalid_event, store=store)  # type: ignore[arg-type]


def test_process_event_emits_opentelemetry_spans_with_attributes() -> None:
    exporter = InMemorySpanExporter()
    provider = configure_tracer_provider(exporter=exporter)

    with IdempotencyStore(db_path=":memory:") as store:
        process_event({"id": "evt-trace-99"}, store=store, tracer_provider=provider)
        process_event({"id": "evt-trace-99"}, store=store, tracer_provider=provider)

    spans = exporter.get_finished_spans()
    assert len(spans) == 2
    assert spans[0].name == "process_event"
    assert spans[0].attributes is not None
    assert spans[0].attributes["event.id"] == "evt-trace-99"
    assert spans[0].attributes["event.duplicate"] is False

    assert spans[1].name == "process_event"
    assert spans[1].attributes is not None
    assert spans[1].attributes["event.id"] == "evt-trace-99"
    assert spans[1].attributes["event.duplicate"] is True


def test_cli_runner_once_executes_and_deduplicates(tmp_path: Path) -> None:
    runner = CliRunner()
    db_file = tmp_path / "cli_events.db"

    first_run = runner.invoke(
        app,
        [
            "--once",
            "--event-id",
            "evt-cli-77",
            "--payload",
            '{"job": "reconcile"}',
            "--db-path",
            str(db_file),
        ],
    )
    assert first_run.exit_code == 0, first_run.stdout
    first_payload = json.loads(first_run.stdout.strip())
    assert first_payload["event_id"] == "evt-cli-77"
    assert first_payload["processed"] is True
    assert first_payload["duplicate"] is False

    second_run = runner.invoke(
        app,
        [
            "--once",
            "--event-id",
            "evt-cli-77",
            "--payload",
            '{"job": "reconcile"}',
            "--db-path",
            str(db_file),
        ],
    )
    assert second_run.exit_code == 0, second_run.stdout
    second_payload = json.loads(second_run.stdout.strip())
    assert second_payload["event_id"] == "evt-cli-77"
    assert second_payload["processed"] is False
    assert second_payload["duplicate"] is True


def test_cli_runner_continuous_graceful_shutdown_on_sigterm(tmp_path: Path) -> None:
    runner = CliRunner()
    db_file = tmp_path / "continuous.db"

    def trigger_stop() -> None:
        time.sleep(0.08)
        request_shutdown(signal.SIGTERM, None)

    stopper = threading.Thread(target=trigger_stop, daemon=True)
    stopper.start()
    result = runner.invoke(
        app,
        [
            "--continuous",
            "--poll-interval",
            "0.05",
            "--event-id",
            "evt-loop-1",
            "--db-path",
            str(db_file),
        ],
    )
    stopper.join(timeout=1.0)

    assert result.exit_code == 0, result.stdout
    lines = [json.loads(line) for line in result.stdout.strip().splitlines() if line.strip()]
    assert lines[0]["event_id"] == "evt-loop-1"
    assert lines[-1]["status"] == "graceful_shutdown"
