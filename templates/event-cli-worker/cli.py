"""Typer CLI entrypoint for the {{APP_NAME}} idempotent event worker."""

from __future__ import annotations

import json
import signal
import threading
from pathlib import Path
from types import FrameType
from typing import Any

from _compat import typer_mod as typer
from worker import IdempotencyStore, ProcessResult, process_event

app = typer.Typer(
    add_completion=False,
    help="{{APP_NAME}} CLI and idempotent background event worker.",
)

_shutdown_event = threading.Event()


def request_shutdown(signum: int, _frame: FrameType | None = None) -> None:
    """Signal handler for graceful SIGINT/SIGTERM drain."""
    _ = signum
    _shutdown_event.set()


def _install_signal_handlers() -> None:
    if threading.current_thread() is not threading.main_thread():
        return
    signal.signal(signal.SIGINT, request_shutdown)
    signal.signal(signal.SIGTERM, request_shutdown)


def _parse_payload(raw_payload: str) -> dict[str, Any]:
    try:
        parsed = json.loads(raw_payload)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid --payload JSON: {exc.msg}") from exc
    if not isinstance(parsed, dict):
        raise ValueError("--payload must decode to a JSON object.")
    return parsed


def _emit_result(result: ProcessResult, mode: str) -> None:
    record = {
        "service": "{{APP_NAME_LOWER}}",
        "mode": mode,
        "event_id": result.event_id,
        "processed": result.processed,
        "duplicate": result.duplicate,
    }
    typer.echo(json.dumps(record, sort_keys=True))


@app.command()
def run_worker(
    once: bool = typer.Option(
        True,
        "--once/--continuous",
        help="Process a single event and exit (--once) or poll until SIGINT/SIGTERM (--continuous).",
    ),
    event_id: str = typer.Option(
        "evt-bootstrap-001",
        "--event-id",
        help="Unique event identifier for deduplication.",
    ),
    payload: str = typer.Option(
        '{"source": "cli"}',
        "--payload",
        help="JSON object string merged into the event envelope.",
    ),
    db_path: str = typer.Option(
        "",
        "--db-path",
        help="Optional SQLite database file path for persistent idempotency state.",
    ),
    poll_interval: float = typer.Option(
        1.0,
        "--poll-interval",
        min=0.05,
        help="Seconds between poll cycles in --continuous mode.",
    ),
) -> None:
    """Run the {{APP_NAME}} idempotent event consumer."""
    _shutdown_event.clear()
    _install_signal_handlers()

    try:
        envelope = dict(_parse_payload(payload))
    except ValueError as exc:
        typer.echo(json.dumps({"error": str(exc)}), err=True)
        raise typer.Exit(code=2) from exc

    envelope["id"] = event_id
    resolved_db: str | Path | None = Path(db_path.strip()) if db_path.strip() else None

    with IdempotencyStore(db_path=resolved_db) as store:
        try:
            first_result = process_event(envelope, store=store)
        except ValueError as exc:
            typer.echo(json.dumps({"error": str(exc)}), err=True)
            raise typer.Exit(code=2) from exc

        mode_label = "once" if once else "continuous"
        _emit_result(first_result, mode=mode_label)

        if once:
            return

        while not _shutdown_event.wait(timeout=poll_interval):
            cycle_result = process_event(envelope, store=store)
            _emit_result(cycle_result, mode="continuous")

        typer.echo(json.dumps({"service": "{{APP_NAME_LOWER}}", "status": "graceful_shutdown"}))


if __name__ == "__main__":
    app()
