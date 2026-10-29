# {{APP_NAME}}

> [!IMPORTANT]
> Scaffolded from the Antigravity `adk-multi-agent` starter template (`google-adk` + `agents-cli` compatible `app/` package layout).

**What this is**
- a multi-agent system built on **Google Agent Development Kit (`google-adk`)** targeting **Gemini Enterprise Agent Platform (Agent Runtime)** or Cloud Run
- a root coordinator (`{{APP_SLUG}}_coordinator`) orchestrating two specialized sub-agents (`{{APP_SLUG}}_researcher` and `{{APP_SLUG}}_verifier`) in `app/agent.py`
- deterministic typed `FunctionTool` integrations (`lookup_architecture_standard` and `record_decision`) in `app/tools.py`
- an `agents-cli`-ready `pyproject.toml` (`[tool.agents-cli]`), `EvalSet` fixture (`evals/core_routing.evalset.json`), structural `pytest` suite (`tests/`), and hardened `python:3.12-slim` `Dockerfile`

**Why this exists**
- eliminates the common ADK scaffolding traps: hyphenated `Agent(name=...)` `ValidationError` crashes, missing `app.agent.root_agent` package discovery, regional `404` errors on Gemini 3 models, and flaky prose-matching unit tests

**What this is not**
- **`pytest` does not evaluate live LLM prose quality** — `tests/test_agent_structure.py` verifies deterministic code contracts offline, while behavioral quality and tool trajectories are evaluated via `agents-cli eval run` / `adk eval`

**How it works**
- works 100% standalone with `adk` / `pytest` or seamlessly with `agents-cli` (`uv tool install google-agents-cli`)
- separates **model endpoint location** (`GOOGLE_CLOUD_LOCATION=global`, required for Gemini 3 models) from **engine deployment region** (`AGENT_ENGINE_LOCATION=us-central1`)

---

## Quickstart

### 1. Install Dependencies & Run Offline Verification
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt

# Run structural, discovery, tool, & evalset schema tests (zero network calls)
pytest

# Run InMemoryRunner dry-run check
python main.py --check
```

### 2. Configure Credentials & Launch ADK Web Playground
```bash
cp .env.example .env
# Edit .env with your GOOGLE_CLOUD_PROJECT and run: gcloud auth application-default login

# Standalone ADK web UI (single-agent mode targeting app/)
adk web app --port {{PORT}}

# Or via agents-cli (if installed: uv tool install google-agents-cli)
agents-cli run "Retrieve our security architecture standards."
agents-cli playground
```

### 3. Run Behavioral Trajectory Evaluations
```bash
# Confirm evalset scope first (LLM-as-judge inference is billable)
agents-cli eval run --evalset evals/core_routing.evalset.json
# Or standalone with adk CLI:
adk eval app evals/core_routing.evalset.json
```

---

## Location & Model Reference

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GOOGLE_CLOUD_PROJECT` | `your-gcp-project-id` | Google Cloud project for Vertex AI / Agent Platform billing and IAM |
| `GOOGLE_CLOUD_LOCATION` | `global` | **Model endpoint** (`global` is mandatory for Gemini 3 models such as `gemini-3.1-pro-preview`) |
| `AGENT_ENGINE_LOCATION` | `us-central1` | **Compute region** where Agent Runtime or Cloud Run hosts the container |
| `ADK_MODEL` | `gemini-3.1-pro-preview` | Canonical Gemini model ID (use `gemini-2.5-flash` if restricted to a regional model endpoint) |
| `PROTOTYPE_MODE` | `true` | Keeps tool persistence in local memory until external adapters are wired |

---

## Repository Layout

```text
├── app/
│   ├── __init__.py                     # Exposes agent & root_agent for adk run / adk web discovery
│   ├── agent.py                        # Coordinator + researcher & verifier sub-agents
│   ├── tools.py                        # Typed FunctionTool definitions with Prototype Mode state
│   └── standards.json                  # Externalized reference standards data
├── evals/
│   └── core_routing.evalset.json       # ADK EvalSet cases with explicit eval_id per criterion
├── tests/
│   └── test_agent_structure.py         # Deterministic offline code, discovery, & schema tests
├── main.py                             # Local InMemoryRunner CLI (--check & --prompt)
├── pyproject.toml                      # PEP 621 metadata + [tool.agents-cli] configuration
├── Dockerfile                          # Non-root Python 3.12 + git container running adk api_server
├── INSTRUCTIONS.md                     # Stage 4 /grill-me, DESIGN_SPEC.md, & ADK/A2A guardrails
└── AGENTS.md                           # Persistent coding-agent rules loaded across sessions
```
