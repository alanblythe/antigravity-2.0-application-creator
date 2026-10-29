# Agent Workspace Guidelines: {{APP_NAME}}

@INSTRUCTIONS.md

## Persistent Guardrails (Active Across All Sessions & Resume Chat)
- Always enforce `@INSTRUCTIONS.md` across alignment, implementation, testing, and GitHub sync turns.
- Keep `cli.py` thin (argument parsing, signal handling, structured stdout emission) and keep idempotency + business handlers in `worker.py` (or dedicated domain modules).
- Every event handler must enforce deterministic deduplication via `IdempotencyStore` and emit an OpenTelemetry span (`process_event` or domain child spans) tagged with `event.id` and `event.duplicate`.
- Never commit `.env`, SQLite `.db`/`.sqlite3` files, virtual environments, or credentials. Keep Stage 7 GitHub publishing strictly `--private` unless explicitly instructed otherwise by the repository owner.
