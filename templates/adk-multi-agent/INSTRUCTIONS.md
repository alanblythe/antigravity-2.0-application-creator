# Architectural & Execution Guardrails (`adk-multi-agent`)

This document governs how Antigravity agents align, design, implement, evaluate, and deploy `{{APP_NAME}}` on Google Agent Development Kit (`google-adk`) and Gemini Enterprise Agent Platform.

---

## 1. Stage 4 Alignment (/grill-me) & `DESIGN_SPEC.md`

Before modifying `app/agent.py` or `app/tools.py`, read `DESIGN_SPEC.md` if it already exists. Otherwise, conduct a focused `/grill-me` interview to clarify any unanswered requirements:

1. **Problem & Sub-Agent Topology:** What user problem does the coordinator solve, and which specialized sub-agents replace or extend the starter sub-agents (for example, `{{APP_SLUG}}_researcher` and `{{APP_SLUG}}_verifier` when present)?
2. **Tools, Data Sources & Auth:** Which external APIs, MCP servers, or RAG datastores (`agent_platform_search` vs. `agent_platform_vector_search`) are required, and how do they authenticate?
3. **Safety Boundaries & Invocation Budget:** What actions must the agent never take without human confirmation, and can any workflow approach the ~600-second Agent Runtime streaming ceiling?
4. **Deployment Target & A2A Exposure:** Will this remain a local prototype first (recommended), deploy to **Agent Runtime** (`agent_runtime`) or **Cloud Run** (`cloud_run`), and must it expose an **Agent-to-Agent (A2A)** endpoint to peer agents?

After alignment, write `DESIGN_SPEC.md` (`Overview`, `Example Use Cases`, `Tools Required`, `Constraints & Safety Rules`, `Success Criteria`) in the project root and confirm with the user before Stage 5 coding.

---

## 2. Multi-Agent Architecture & `agents-cli` Conventions

- **Canonical `app/` Package Layout:**
  - Keep `root_agent` importable from both `app` (`app/__init__.py`) and `app.agent` (`app/agent.py`) so `adk run app`, `adk web .`, `adk api_server .`, and `agents-cli` work interchangeably.
  - Every `Agent(name=...)` must be a valid Python snake_case identifier (`{{APP_SLUG}}_*`). Never use hyphens in agent names (`pydantic.ValidationError`).
- **Enhancing With `agents-cli` (Tier M Confirmation Required):**
  - When `agents-cli` (`uv tool install google-agents-cli`) is installed and the user is ready to add deployment infrastructure or CI/CD workflows, preview the exact `agents-cli scaffold enhance . --deployment-target <agent_runtime|cloud_run|gke>` or `--cicd-runner <github_actions|cloud_build>` command and wait for explicit user confirmation before executing.
  - Preserve `[tool.agents-cli]` in `pyproject.toml` so `agents-cli info`, `run`, `eval`, and `deploy` recognize the project structure.
- **Non-Blocking Tool Design (`app/tools.py`):**
  - Wrap tools in `google.adk.tools.FunctionTool` with complete Python type annotations and clear docstrings (ADK derives tool declarations directly from signatures and docstrings).
  - Never call blocking `time.sleep()` inside async tools (use `await asyncio.sleep(...)` or async HTTP clients) because blocking calls serialize concurrent sessions on warm instances.

---

## 3. Model Endpoints, Location Split & A2A Safety

- **Independent Model vs. Engine Locations:**
  - `GOOGLE_CLOUD_LOCATION` controls the **Gemini model endpoint**, while `AGENT_ENGINE_LOCATION` controls where **Agent Runtime / Cloud Run compute** runs. They do not need to match.
  - **Gemini 3 models (`gemini-3.1-pro-preview`, `gemini-3.5-flash`) are global-only** and require `GOOGLE_CLOUD_LOCATION=global`. Sending a Gemini 3 model ID to a regional endpoint (such as `us-central1`) returns `404 Publisher model ... was not found`.
  - Use dot-separated canonical model IDs (`gemini-3.1-pro-preview`, `gemini-2.5-flash`), never documentation URL slugs (`gemini-3-1-pro`). If deploying for third-party projects without preview allowlisting, prefer a GA model (`gemini-2.5-flash`).
  - Never silently change `ADK_MODEL` or `GOOGLE_CLOUD_LOCATION` unless requested by the user.
- **A2A Protocol Guardrail:**
  - Never hand-write A2A protocol wiring (`AgentCard`, `to_a2a()`) from scratch — the A2A SDK surface evolves across releases. Use `agents-cli` (`--agent adk_a2a`) or `adk api_server --a2a` flags.
- **Agent Runtime Container Semantics:**
  - Container deployments (`Dockerfile`) serve ADK's own HTTP routes (`/api/stream_reasoning_engine`, `/openapi.json`) rather than `classMethods` `:streamQuery`.
  - `/tmp` inside Agent Runtime shares the container memory overlay budget (`4Gi` default) — stream large payloads rather than buffering gigabytes to disk, and install required system binaries (`git`, `openssh-client`) explicitly in `Dockerfile`.

---

## 4. Security, IAM & Secret Hygiene

- **Non-Root Read-Only Container (`Dockerfile`):**
  - Keep `/app` owned by `root:root` (`chmod -R u=rwX,go=rX /app`) under `USER 1000:1000`. ADK automatically detects read-only `/app` and falls back cleanly from `.adk/` local file storage to in-memory storage unless a managed `--session_service_uri` is supplied.
  - When deploying to `agent_runtime`, do not hardcode a conflicting custom `session_type` in code — Agent Runtime manages sessions natively.
- **Secret Management:**
  - Never commit `.env`, API keys, or service account JSON files. Use Google Cloud Secret Manager for production credentials and verify `.gitignore` / `.dockerignore` coverage before Stage 7 GitHub publishing.

---

## 5. Prototype Mode vs. Production Adapter Contract

- **Default Local Mode (`PROTOTYPE_MODE=true`):**
  - Tools in `app/tools.py` (or the agent tools module) must run deterministically in local development using in-memory stores or local JSON fixtures (such as `app/standards.json` when present) resolved via `Path(__file__).resolve().parent` so `pytest` (and `python3 main.py --check` if `main.py` is present) succeeds with zero cloud credentials.
- **Production Cutover (`PROTOTYPE_MODE=false`):**
  - Isolate external BigQuery, Cloud SQL, Firestore, or REST integrations behind clean adapter functions so switching `PROTOTYPE_MODE=false` swaps the backing store without rewriting agent instructions or tool signatures.

---

## 6. Testing vs. Trajectory Evaluation Gate (Stage 6)

Enforce a strict separation between **deterministic code tests** and **LLM behavioral evaluations**:

1. **Code Correctness (`pytest` — Mandatory & Offline):**
   - Run `pytest` across all unit and contract tests; if `main.py` is present, verify `python3 main.py --check` exits `0`; if `agents-cli` is installed, verify `agents-cli info` succeeds.
   - Verify valid Python identifiers on all agents (`from app.agent import root_agent`), ADK `AgentLoader` discovery of `app`, deterministic tool execution/error handling, and `EvalSet` JSON schema validity (when `evals/*.evalset.json` files are present).
   - **Prohibited:** Never assert on live LLM text responses inside `pytest`.
2. **Behavioral & Trajectory Evaluation (`evals/*.evalset.json`):**
   - Author one dedicated evaluation case per behavioral or tool-routing criterion with an explicit `eval_id` under `evals/` (for example, `evals/core_routing.evalset.json` in the built-in template or the evalset directory configured in `pyproject.toml`).
   - Running `agents-cli eval run` or `adk eval` invokes billable LLM-as-judge inference (Tier D): always report the evalset filename and case count and obtain user confirmation before running live cloud evaluations.
3. **Headless Default & Optional Playground Verification:**
   - This archetype is headless by default (`hasWebUi: false`, `verificationMode: "adk"`). Skip browser DOM checks unless a web frontend was explicitly added (or the user explicitly requests inspecting `adk web . --port {{PORT}}`).
