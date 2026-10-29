# {{APP_NAME}} — Architectural & Execution Guardrails

These instructions govern the **Event-Driven CLI & Background Worker** (`event-cli-worker`) archetype across Stage 4 alignment, Stage 5 implementation, Stage 6 verification, and ongoing maintenance.

---

## 1. Stage 4 Alignment Interview (`/grill-me`)

Before implementing domain event logic, conduct a focused alignment interview covering:
1. **Event Source & Transport:** Does this worker consume messages from Cloud Pub/Sub pull subscriptions, Cloud Storage object notifications, a local file/queue directory, or scheduled CLI invocations?
2. **Payload Contract & Ordering:** What is the canonical event schema (required fields, schema version, idempotency key derivation if no top-level `"id"` exists) and are out-of-order deliveries expected?
3. **Downstream Side Effects & Retries:** What external systems does `process_event` mutate, and what dead-letter / backoff policy should apply on transient failures vs. permanent schema errors?
4. **Durability Target:** Should production deduplication state move from local SQLite (`IdempotencyStore`) to Firestore, Cloud SQL, or AlloyDB once `PROTOTYPE_MODE=false`?

---

## 2. Architecture & Code Organization

- **Strict Separation of Concerns:**
  - `cli.py`: Typer CLI options (`--once / --continuous`, `--event-id`, `--payload`, `--db-path`, `--poll-interval`), `SIGINT`/`SIGTERM` signal registration, and JSON stdout formatting.
  - `worker.py`: Schema validation (`validate_event`), `IdempotencyStore` adapter, `ProcessResult` dataclass, and OpenTelemetry-instrumented `process_event`.
  - `schema.sql`: Externalized SQLite DDL resolved relative to `Path(__file__).resolve().parent` (never rely on `os.getcwd()`).
- **Modern Python (`{{RUNTIME}}`+):** Include `from __future__ import annotations`, native union types (`str | Path | None`), full type annotations, and frozen `dataclasses` for structured results. Keep individual modules under 350 lines.

---

## 3. Prototype Mode & Storage Adapters

- **`PROTOTYPE_MODE=true` (Default):** `IdempotencyStore` defaults to `:memory:` SQLite (or an explicit `--db-path` passed by CLI/tests) so developers can iterate locally with zero external cloud dependencies.
- **`PROTOTYPE_MODE=false`:** `IdempotencyStore` persists deduplication records to `.state/{{APP_SLUG}}_events.db` (or `WORKER_DB_PATH`), preserving the exact `try_record(event_id, payload) -> bool` interface seam so swapping in a cloud transactional store requires zero changes to `cli.py` or handler signatures.

---

## 4. Security, Configuration & Secret Hygiene

- **Fail-Fast Input Validation:** Reject non-dict payloads and missing, non-string, or whitespace-only `"id"` values with `ValueError` before executing side effects.
- **Parameterized SQL Only:** Never interpolate event identifiers or payload fields into SQL strings; always use `?` placeholders inside `with self._conn:` transactions.
- **Zero Committed Secrets or State:** Keep `.env`, `.state/`, and `*.db`/`*.sqlite3` ignored via `.gitignore`. Document all required environment variables in `.env.example`.

---

## 5. Observability & Runtime Lifecycle

- **Mandatory OpenTelemetry Spans:** Every event delivery in `process_event` must execute inside `tracer.start_as_current_span("process_event")` and record `event.id`, `event.duplicate`, and `event.processed` span attributes. Propagate parent trace context when adding Cloud Pub/Sub or HTTP push adapters.
- **Graceful Signal Drain (`SIGINT` / `SIGTERM`):** Continuous polling loops must wait on a `threading.Event` triggered by `SIGINT`/`SIGTERM` so in-flight event transactions commit cleanly before process exit (Cloud Run Jobs / Kubernetes pod termination compatibility).
- **Structured Output:** Emit single-line JSON records on stdout rather than unstructured prose print statements.

---

## 6. Verification & Definition of Done (Stage 6)

This archetype is headless (`hasWebUi: false`, `verificationMode: "cli"`). Do **not** run browser DOM checks unless a web dashboard was explicitly added. Before marking Stage 6 complete, verify:
1. `python3 -m py_compile worker.py cli.py tests/test_worker.py` exits `0`.
2. `pytest` passes all unit tests covering first delivery, duplicate idempotency, missing-id `ValueError`, `InMemorySpanExporter` OpenTelemetry attributes, and `CliRunner` `--once` / `--continuous` execution.
3. CLI smoke test (`python3 cli.py --once --event-id smoke-001 --payload '{"check":true}'`) exits `0` and prints valid JSON.
