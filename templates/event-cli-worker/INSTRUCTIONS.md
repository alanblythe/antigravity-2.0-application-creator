# Stage 4 Alignment (/grill-me)
- Ask whether the consumer listens to Pub/Sub or reads from a bucket.

# Stage 5 Execution Guardrails
- Idempotency logic is mandatory in `worker.py`.
- Enforce OpenTelemetry tracing on all event processing functions.
