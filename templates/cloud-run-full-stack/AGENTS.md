# Agent Workspace Guidelines: {{APP_NAME}}

Read and enforce all architectural, security, observability, and verification guardrails in `@INSTRUCTIONS.md` on every task and follow-up session.

## Non-Negotiable Rules
1. **API Envelope Contract:** Every JSON endpoint in `backend/` must return the typed `ApiResponse` envelope (`{"data": ..., "error": ..., "meta": ...}`) and preserve `GET /healthz`.
2. **UI Styling:** Use Tailwind CSS v4 classes and semantic CSS custom properties (`--background`, `--foreground`, `--primary`, `--card`, `--border`) in `frontend/app/globals.css`. Do not introduce inline `style={{...}}` attributes.
3. **Container Hardening:** Preserve the multi-stage `Dockerfile` running as non-root `USER 1000:1000` with `/app` owned by `root:root` (`0755`/`0644` read-only at runtime) and runtime `${PORT:-8080}` binding.
4. **Secret & Git Hygiene:** Never commit `.env` files, service account JSON keys, API tokens, `node_modules/`, or `.venv/`. When publishing to GitHub (`{{GITHUB_ORG}}/{{APP_NAME}}`), always enforce `--private` unless explicitly instructed otherwise by the user.

## Verification Commands
- **Backend Tests:** `pytest backend/tests`
- **Backend Syntax Check:** `python3 -m py_compile backend/main.py backend/repository.py`
- **Frontend Typecheck & Build:** `cd frontend && npm run typecheck && NEXT_OUTPUT_MODE=export npm run build`
