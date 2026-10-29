---
name: antigravity-app-creator
description: Workflow skill governing the 7-stage application creation lifecycle, directory-based template INSTRUCTIONS.md guardrails, execution engines (Collaborative, Boost, Teamwork), browser subagent verification, demo recording, and agent-mediated private GitHub publishing/sync.
---

# Antigravity App Creator Workflow

This skill orchestrates the **7-stage application creation and lifecycle workflow** triggered by the Antigravity App Creator AuxPane panel (or invoked directly via `agy`).

## Core Principles

- **Out-of-the-Box + Additive Templates:** Templates live either in the plugin's built-in `templates/<archetype>/` directories or in an additive external GitHub templates repository configured during onboarding.
- **Template-Embedded Guardrails (`INSTRUCTIONS.md`):** Every template directory contains starter code, infrastructure, and static/binary assets alongside an `INSTRUCTIONS.md` file. Always read `INSTRUCTIONS.md` before alignment and build execution.
- **Agent-Mediated Git Operations:** Initial private repository publishing and subsequent "Sync to GitHub" operations are executed intelligently by the agent (inspecting `git status` and `git diff`, writing meaningful commit messages, and verifying clean pushes) rather than blind shell one-liners.

---

## 7-Stage Workflow

1. **Stage 1: Scaffold**
   - Validate all identifiers strictly before touching disk or running commands: `appName` (`^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$`), `targetOrg` (`^[A-Za-z0-9][A-Za-z0-9-]{0,38}$`), `externalRepo` (`^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$`), and `{{PORT}}` (`1024`–`65535`). Reject values containing path separators (`..`, `/`) or leading CLI flags (`-`).
   - Resolve the selected template directory from either the built-in `templates/<archetype>/` catalog or the configured external GitHub templates repository (`gh repo clone` / sparse checkout).
   - Copy the starter directory into the target workspace root, apply deterministic token replacement (`{{APP_NAME}}`, `{{GITHUB_ORG}}`, `{{PORT}}`, `{{RUNTIME}}`), and write `.antigravity-app-creator.json` (`{"appName": "<appName>", "sessionId": "<sessionId>"}`) so the Sidecar session manager can verify ownership before optional local workspace cleanup.

2. **Stage 2: Register**
   - Initialize git (`git init`) if not already initialized and register the workspace in `~/.gemini/config/projects/` so Antigravity tracks it as a first-class project.

3. **Stage 3: Record**
   - Create or update the build session entry in `ANTIGRAVITY_EXECUTABLE_DATA_DIR/sessions.json` with current stage status and workspace path.

4. **Stage 4: Align (`/grill-me`)**
   - Read the template's embedded `INSTRUCTIONS.md` file.
   - Conduct a focused `/grill-me` alignment interview covering all mandatory template-specific architectural questions declared in `INSTRUCTIONS.md` plus user domain goals before writing application logic.

5. **Stage 5: Build**
   - Execute implementation using the selected **Execution Engine** while strictly enforcing all UI conventions, security postures, observability rules, and Prototype Mode settings in `INSTRUCTIONS.md`:
     - **Collaborative (🤝):** Turn-by-turn interactive pair programming with human steering.
     - **Boost (⚡):** High-speed autonomous single-agent execution to completion.
     - **Teamwork (👥):** Multi-agent swarm delegation (Architect $\rightarrow$ Frontend + Backend $\rightarrow$ Verifier).

6. **Stage 6: Verify**
   - Run automated test suites (`pytest`, `vitest`, `playwright`) when enabled.
   - Launch the browser verification subagent against `http://localhost:<port>` to verify live DOM rendering and confirm **0 console errors**.
   - Capture a visual proof-of-work demo artifact when requested.

7. **Stage 7: Publish & Sync (Private by Default)**
   - When GitHub publishing is enabled, stage changes, craft a clean initial commit, and publish a **private** repository under the selected GitHub Organization or personal user namespace:
     ```bash
     gh repo create "<targetOrg>/<appName>" --private --source . --remote origin --push
     ```
   - When invoked for **Sync to GitHub** on an existing session, inspect `git status` and `git diff`, verify no secrets are present, commit with a concise message explaining *why*, and push to `origin`.
