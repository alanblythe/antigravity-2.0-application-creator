# Architectural & Execution Guardrails (`cloud-run-full-stack`)

This document governs how Antigravity agents align, implement, verify, and evolve `{{APP_NAME}}`.

---

## 1. Stage 4 Alignment (/grill-me)

Before modifying domain models, routes, or UI screens, conduct a focused alignment interview with the user to resolve open architectural decisions (skipping any items the user already answered in their intake prompt):

1. **Core Domain & User Journey:** What primary entities, workflows, and user actions should replace the starter `items` checklist?
2. **Persistence Target:** Should the production database target **Cloud SQL for PostgreSQL**, **Cloud Spanner**, **Cloud Firestore**, or remain a stateless/SQLite prototype?
3. **Authentication & Access Control:** Will Cloud Run sit behind **Identity-Aware Proxy (IAP)**, verify **Google OAuth / Firebase Auth JWTs** in FastAPI, or operate as an internal service-to-service API?
4. **External Integrations & Async Work:** Does the backend call external REST/gRPC APIs, Vertex AI / Gemini endpoints, or Cloud Tasks / Pub/Sub queues?

Summarize the agreed design choices concisely before beginning Stage 5 implementation.

---

## 2. Architecture & UI Guardrails

- **Typed JSON Envelopes (`backend/main.py`):**
  - Every `/api/v1/*` and `/healthz` response must conform to `ApiResponse[T]` (`{"data": ..., "error": ..., "meta": ...}`).
  - HTTP and validation errors (`4xx`/`5xx`) must return the same JSON envelope with `data: null` and a structured `error: {"code": ..., "message": ...}`.
  - Keep `GET /healthz` fast, unauthenticated, and side-effect-free for Cloud Run startup/liveness probes.
- **Modular Backend Decomposition:**
  - Keep route handlers in `backend/main.py` lean (<250 lines). Place persistence logic behind typed `Protocol` interfaces in `backend/repository.py` (or domain-specific modules) and store SQL DDL or seed fixtures in dedicated `.sql`/`.json` files resolved via `Path(__file__).resolve().parent`.
- **Frontend Conventions (`frontend/`):**
  - Style components exclusively with **Tailwind CSS v4** (`@import "tailwindcss";`) and CSS custom properties (`--background`, `--foreground`, `--primary`, `--card`, `--muted`, `--border`) supporting both light and dark modes.
  - Never use inline `style={{...}}` objects unless setting dynamic runtime coordinates (such as canvas dimensions).
  - Preserve graceful loading skeletons and actionable offline/error states so the UI never crashes with unhandled promise rejections if the API is unavailable.
  - Keep `frontend/next.config.mjs` compatible with both local dev rewrites (`NEXT_OUTPUT_MODE` unset) and static container export (`NEXT_OUTPUT_MODE=export`).

---

## 3. Security & IAM Posture

- **Non-Root Read-Only Container (`Dockerfile`):**
  - Keep `/app` owned by `root:root` (`chmod -R u=rwX,go=rX /app`) so application source code and static assets are immutable at runtime under `USER 1000:1000`. Write any temporary or local SQLite files strictly to `/tmp`.
  - Always honor Cloud Run's injected `${PORT:-8080}` environment variable at container startup.
- **CORS & Input Validation:**
  - Restrict `CORSMiddleware` origins via `CORS_ORIGINS` (never combine `allow_origins=["*"]` with `allow_credentials=True`).
  - Validate all request bodies, path parameters, and query bounds with strict Pydantic `Field` constraints (`min_length`, `max_length`, numeric bounds).
- **Cloud Run Least-Privilege IAM:**
  - Run production Cloud Run revisions under a dedicated, minimal Google Cloud service account rather than the default Compute Engine service account.
  - Load sensitive credentials from **Google Cloud Secret Manager** mounted as environment variables or volumes — never bake secrets into `.env`, source files, or container layers.

---

## 4. Observability (OpenTelemetry & Structured Logging)

- **Structured JSON Logging:**
  - When adding application logging in production paths, emit single-line JSON logs to `stdout` including `severity`, `message`, and request context (compatible with Google Cloud Logging `logging.googleapis.com/trace` correlation when `X-Cloud-Trace-Context` is present).
- **OpenTelemetry Instrumentation:**
  - When external RPCs or database calls are added, instrument FastAPI and outbound HTTP/DB clients with OpenTelemetry (`opentelemetry-instrumentation-fastapi`) exporting traces via OTLP or Cloud Trace without blocking request handlers.

---

## 5. Prototype Mode vs. Production Adapter Contract

- **Default Local Ergonomics (`PROTOTYPE_MODE=true`):**
  - When `PROTOTYPE_MODE=true` (default in `.env.example`), the application must boot and pass all tests locally with zero cloud credentials, using `InMemoryItemRepository` or `SqliteItemRepository` (`SQLITE_DB_PATH`).
  - Surface a clear visual indicator in the UI header whenever `prototype_mode` is active so stakeholders never mistake mock state for production persistence.
- **Clean Production Cutover (`PROTOTYPE_MODE=false`):**
  - Implement Cloud SQL, Spanner, or Firestore persistence as a sibling class satisfying the same repository `Protocol` in `backend/repository.py`.
  - Fail fast at startup when `PROTOTYPE_MODE=false` if required production database environment variables are missing, rather than silently falling back to ephemeral memory.

---

## 6. Stage 6 Verification Gate

Before marking implementation complete or publishing to GitHub:
1. **Automated Backend Suite:** Run `pytest backend/tests` and verify 100% of API envelope, CRUD, error-path, CORS, and static-mount tests pass (`0` failures).
2. **Frontend Compilation Gate:** Run `npm run typecheck` and `NEXT_OUTPUT_MODE=export npm run build` inside `frontend/` to confirm zero TypeScript or Next.js static-export errors.
3. **DOM & Console Verification (When Browser Agent Enabled):** Start the service locally, inspect `http://localhost:3000` (or the unified FastAPI + static build on `http://localhost:{{PORT}}`), and confirm clean layout rendering with `0` console errors.
4. **Secret & Artifact Audit:** Confirm `git status` excludes `.env`, `node_modules/`, `.next/`, `out/`, `.venv/`, and `*.db` before any commit or private GitHub push.
