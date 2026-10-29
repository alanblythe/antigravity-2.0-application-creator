# {{APP_NAME}}

> [!IMPORTANT]
> Scaffolded from the Antigravity `cloud-run-full-stack` starter template (`PROTOTYPE_MODE=true` enabled by default for local development).

**What this is**
- a single-container full-stack web service targeting Google Cloud Run
- a frontend: Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS v4 (`frontend/`)
- an API: FastAPI (`{{RUNTIME}}`) with typed Pydantic JSON envelopes (`backend/`)
- a storage layer: clean `ItemRepository` protocol (`backend/repository.py`) defaulting to thread-safe in-memory or local SQLite storage in Prototype Mode

**Why this exists**
- provides a production-shaped full-stack foundation with non-root container hardening, strict JSON API envelopes, and zero-friction database adapter swaps

**What this is not**
- **not pre-wired to a live Cloud SQL or Spanner instance out of the box** — `PROTOTYPE_MODE=true` keeps initial iteration local and credential-free until you swap in a production `ItemRepository` implementation

**How it works**
- in local development, Next.js runs on `http://localhost:3000` and proxies `/api/*` and `/healthz` to FastAPI on `http://127.0.0.1:{{PORT}}`
- in container builds (`Dockerfile`), Stage 1 compiles a static Next.js export (`NEXT_OUTPUT_MODE=export`) into `/app/static`, and Stage 2 serves both the UI and `/api/v1/*` from a single non-root (`1000:1000`) Uvicorn process honoring Cloud Run's `$PORT`

---

## Quickstart

### 1. Run Backend & Tests (`FastAPI`)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements-dev.txt

# Run API contract & repository tests
pytest backend/tests

# Start FastAPI on port {{PORT}}
cd backend && uvicorn main:app --reload --port {{PORT}}
```

### 2. Run Frontend (`Next.js 16`)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### 3. Build & Run Single-Container Cloud Run Image
```bash
docker build -t {{APP_NAME_LOWER}}:local .
docker run --rm -p {{PORT}}:{{PORT}} -e PORT={{PORT}} {{APP_NAME_LOWER}}:local
```

---

## API Endpoints

| Endpoint | HTTP Method | Handler | Description |
| :--- | :--- | :--- | :--- |
| `/healthz` | `GET` | `backend/main.py` | Container readiness probe returning `{"data": {"status": "ok"}, ...}` |
| `/api/v1/status` | `GET` | `backend/main.py` | Service runtime, `prototype_mode`, storage adapter, and item count |
| `/api/v1/items` | `GET`, `POST` | `backend/main.py` | List or create items wrapped in `ApiResponse` JSON envelope |
| `/api/v1/items/{id}` | `PATCH`, `DELETE` | `backend/main.py` | Update or delete an item by ID (returns `404` envelope if missing) |

---

## Configuration Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `{{PORT}}` | HTTP listen port injected at runtime by Cloud Run |
| `APP_ENV` | `development` | Environment label surfaced in `meta.environment` |
| `PROTOTYPE_MODE` | `true` | Enables local in-memory/SQLite repository fallback |
| `SQLITE_DB_PATH` | *(unset)* | Optional SQLite file path (for example `/tmp/{{APP_NAME_LOWER}}.db`) |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated origins permitted by `CORSMiddleware` |

---

## Repository Layout

```text
├── Dockerfile                  # Multi-stage Node 22 -> Python 3.11 non-root Cloud Run build
├── INSTRUCTIONS.md             # Stage 4 /grill-me prompts & Stage 5-6 architectural guardrails
├── AGENTS.md                   # Persistent coding-agent rules loaded across sessions
├── backend/
│   ├── main.py                 # FastAPI app, ApiResponse envelopes, CORS, & StaticFiles mount
│   ├── repository.py           # ItemRepository protocol + InMemory & SQLite adapters
│   ├── schema.sql              # SQLite table DDL
│   ├── seeds.json              # Prototype Mode starter records
│   └── tests/test_api.py       # TestClient suite for envelopes, CRUD, CORS, & static serving
└── frontend/
    ├── app/                    # Next.js 16 App Router layout, Tailwind v4 CSS tokens, & page
    ├── next.config.mjs         # Dual dev-rewrite / static-export configuration
    └── package.json            # Frontend dependencies & scripts
```
