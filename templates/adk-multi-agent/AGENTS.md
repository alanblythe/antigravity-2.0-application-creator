# Agent Workspace Guidelines: {{APP_NAME}}

Read and enforce `@INSTRUCTIONS.md` on every task and follow-up session.

## Non-Negotiable ADK Rules
1. **Valid Python Identifiers Only:** Every `Agent(name=...)` in `app/` must be a valid Python snake_case identifier (`str.isidentifier() == True`, e.g. `{{APP_SLUG}}_coordinator`). Never pass hyphens into `Agent(name=...)`.
2. **Preserve ADK Discovery & `[tool.agents-cli]`:** Keep `root_agent` exposed in `app/__init__.py` and `app/agent.py`, and preserve `[tool.agents-cli]` in `pyproject.toml`.
3. **Model & Location Integrity:** Never silently swap `ADK_MODEL` or overwrite `GOOGLE_CLOUD_LOCATION` without explicit user direction. Gemini 3 models (`gemini-3.1-pro-preview`, `gemini-3.5-flash`) require `GOOGLE_CLOUD_LOCATION=global`, which is independent of `AGENT_ENGINE_LOCATION`.
4. **Testing vs. Evaluation Boundary:** Never write `pytest` assertions against non-deterministic LLM prose outputs. Keep `tests/` strictly for deterministic code/tool/schema correctness, and place behavioral criteria in `evals/*.evalset.json` with one dedicated `eval_id` per criterion.
5. **Confirmation Gates & Git Hygiene:** Preview mutating (`agents-cli scaffold enhance`) or billable (`agents-cli eval run`, `agents-cli deploy`) commands and wait for user approval. Never commit `.env` or `.adk/`, and always use `--private` when publishing to GitHub (`{{GITHUB_ORG}}/{{APP_NAME}}`).

## Verification Commands
- **Deterministic Unit Tests:** `pytest`
- **Offline Runner Check:** `python3 main.py --check`
- **Syntax Compilation:** `python3 -m py_compile main.py app/__init__.py app/agent.py app/tools.py`
