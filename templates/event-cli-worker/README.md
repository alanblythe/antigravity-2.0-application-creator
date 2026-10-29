# {{APP_NAME}}

Event-driven Python Typer CLI and idempotent background worker instrumented with OpenTelemetry spans.

## Quickstart

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt

# Run a single idempotent event pass
{{APP_NAME_LOWER}} --once --event-id evt-101 --payload '{"action": "sync"}'

# Persist deduplication across CLI invocations
{{APP_NAME_LOWER}} --once --event-id evt-101 --db-path .state/events.db
```

## Testing

```bash
pytest
```

## Configuration

Copy `.env.example` to `.env` to customize runtime behavior:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PROTOTYPE_MODE` | `true` | Uses `:memory:` SQLite when `true` and `--db-path` is unset |
| `WORKER_DB_PATH` | *(unset)* | Explicit SQLite file path for persistent deduplication |
| `OTEL_SERVICE_NAME` | `{{APP_NAME_LOWER}}` | OpenTelemetry service identifier |
