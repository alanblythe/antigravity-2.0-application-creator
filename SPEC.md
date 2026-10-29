# Antigravity 2.0 Application Creator: Technical Specification

**Status:** Approved & Aligned to Implementation  
**Version:** 1.1.0  
**Target Environment:** Antigravity 2.0 (Web / IDE / CLI)  
**License:** Apache 2.0 / MIT (Open Source)

---

## 1. Executive Summary & Vision

The **Antigravity 2.0 Application Creator** is an extensible developer enablement plugin and organizational application lifecycle hub. It replaces fragile blank-canvas prompting and rigid CLI generators with a dual-stage architecture designed for platform engineering teams and application developers:

1. **Low-Cognitive-Load Visual Intake (AuxPane Sidecar):** An interactive UI panel for selecting pre-approved starter templates, configuring execution parameters, running environment preflight diagnostics (`git`, `gh`), and managing build sessions.
2. **Guardrail-Driven Agentic Execution (Antigravity Agent Runtime):** A standardized 7-stage workflow where each template directory embeds an `INSTRUCTIONS.md` guardrail file alongside working starter code, infrastructure, and assets. The agent reads `INSTRUCTIONS.md` to conduct a mandatory `/grill-me` alignment interview, builds the application via user-selected autonomy tiers (Collaborative, Boost, Teamwork) while enforcing UI, security, and technical standards, verifies rendering via headless browser subagents, and publishes or syncs the project to a private GitHub repository.

This ensures rapid prototypes and newly initialized services start on a compliant foundation—drastically reducing friction when transitioning applications to software engineering teams.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Auxiliary Pane (AuxPane)                          │
│                                                                             │
│  ┌───────────────┐  ┌─────────────────────┐  ┌─────────────┐  ┌──────────┐  │
│  │ ✨ New App    │  │ 🎓 Learn/What's New │  │ 📋 Sessions │  │ ⚙️ Setup │  │
│  └───────┬───────┘  └─────────────────────┘  └─────────────┘  └──────────┘  │
│          │                                                                  │
│          ▼                                                                  │
│  1. Template Selector (Built-in templates + additive Org GitHub repo)       │
│  2. Application Name & Target GitHub Org / Owner (Private by default)       │
│  3. Model & Execution Engine (Collaborative | Boost | Teamwork)             │
│  4. Cross-Cutting Toggles (Prototype Mode, Tests, Browser Agent, Demo)      │
│  5. [ Build It 🚀 ] ──► Renders Persistent Companion Build Monitor card     │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │ window.sidecar.agent.startConversation
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      Antigravity 7-Stage Workflow                           │
│                                                                             │
│  [ Stage 1: Scaffold ]  ──► Copy template dir + token replacement           │
│  [ Stage 2: Register ]  ──► Register project in ~/.gemini/config/projects/  │
│  [ Stage 3: Record ]    ──► Save build record to persistent `sessions.json` │
│  [ Stage 4: Align ]     ──► Read `INSTRUCTIONS.md` & run `/grill-me`        │
│  [ Stage 5: Build ]     ──► Execute (🤝 Collab | ⚡ Boost | 👥 Teamwork)    │
│                             enforcing UI, security & technical guardrails   │
│  [ Stage 6: Verify ]    ──► Run tests, browser subagent DOM check, demo     │
│  [ Stage 7: Publish ]   ──► Agentic private GitHub publish & ongoing sync   │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Core Component Specifications

### 3.1. Plugin & Sidecar Manifests (`plugin.json`, `sidecar.json`)
* **Root Manifest (`plugin.json`):** Declares `name`, `description`, and up to 3 `suggestedPrompts` for one-click launch from the plugin card.
* **Sidecar Manifest (`sidecars/app_creator_ui/sidecar.json`):** Configures `command: "node"`, `args: ["main.mjs"]`, `restart_policy: "always"`, `has_web_ui: true`, and `SIDECAR_UI_ENTRYPOINT_AUX_PANE`.

### 3.2. Sidecar Backend (`sidecars/app_creator_ui/main.mjs`)
Runs as an isolated Node.js HTTP server managed by Antigravity:
* **Port Discovery & Loopback Binding:** Binds dynamically to `ANTIGRAVITY_SIDECAR_WEB_PORT` on loopback `127.0.0.1` (configurable via `ANTIGRAVITY_SIDECAR_HOST`) with strict same-origin request validation, bounded JSON request bodies (`64 KiB`), and canonicalized path containment on workspace cleanup.
* **State Directory:** Stores persistent JSON state in `ANTIGRAVITY_EXECUTABLE_DATA_DIR` (`config.json`, `sessions.json`, `catalog_cache.json`).
* **Endpoints:**
  * `GET /api/preflight`: Runs non-blocking system probes (`git --version`, `gh auth status`, `gh api user`, `gh org list`) to populate valid GitHub owner/org namespaces automatically.
  * `GET /api/models`: Returns available Gemini models (`gemini-3.1-pro-high`, `gemini-3.8-flash-high`, `gemini-3.8-flash-lite`) with quota availability.
  * `GET /api/catalog`: Discovers all built-in template directories in `templates/` out of the box and **additively** merges template directories discovered from any configured external GitHub templates repository.
  * `GET/POST/DELETE /api/sessions`: CRUD operations for 5-item paginated build session history sorted descending by `updated_at`, with optional local workspace directory cleanup on delete.
  * `GET/POST /api/config`: Reads and persists onboarding settings (`externalTemplatesRepo`, `workspaceRoot`, `defaultGithubOwner`).

### 3.3. Sidecar Frontend (`index.html`, `styles.css`)
* **Styling:** Strict host theme adaptation using modern Antigravity root CSS tokens (`--background`, `--foreground`, `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--muted`, `--muted-foreground`, `--card`, `--card-border`, `--border`, `--accent`, `--placeholder`). Zero hardcoded hex colors in `styles.css`.
* **Bridge Script:** Injects `<script src="/preload.js"></script>` exposing `window.sidecar`.
* **AuxPane Lifecycle:** Operates as a **Persistent Companion**; clicking "Build It" renders a live Build Monitor card tracking the 7 stages while spawning the build conversation.
* **Views / Tabs:**
  1. **✨ New App:** Unified template selector (`[BUILT-IN]` + `[ORG REPO]`), app name, Target GitHub Org/Owner (supporting both GitHub organizations and personal user namespaces), model & execution engine pickers, cross-cutting toggles, and "Build It" trigger.
  2. **🎓 Learn & What's New:** Catalog version badge, active template source summary, changelog items, and expandable `[ >_ Show CLI Equivalent ]` accordions teaching `agy` CLI usage.
  3. **📋 Build Sessions:** 5-item paginated history with status badges, *Resume Chat*, *Sync to GitHub* (agent-mediated commit & push), and *Delete* with an explicit `[ ] Also delete local repository directory` confirmation checkbox.
  4. **⚙️ Setup (Settings & Onboarding):** Live `git` and `gh` authentication preflight diagnostics, local workspace root setting, and optional additive external GitHub templates repository configuration.

---

## 4. Directory-Based Templates & Organizational Guardrails

### 4.1. Out-of-the-Box Defaults + Additive Remote Repositories
* **Immediate Out-of-the-Box Functionality:** The plugin ships with 5 complete baseline template directories under `templates/` so it is 100% functional immediately upon installation with zero external setup required.
* **Additive Organizational Catalog:** During onboarding (or anytime in **⚙️ Setup**), users or platform teams can configure an external GitHub templates repository (e.g., `your-org/platform-templates`). Each top-level folder in that repository is surfaced **in addition** to the built-in templates. Adding a new organizational template is as simple as committing a new directory to that GitHub repository.

### 4.2. Self-Contained Template Directories & `INSTRUCTIONS.md`
Rather than encoding templates as brittle stringified JSON payloads or separating policies from starter files, each template is a native Git-friendly directory containing:
* **Starter Code, IaC, & Native Assets:** Working source files, lockfiles/manifests, Dockerfiles, Terraform modules, themes, and binary/static assets (SVGs, images, fonts).
* **Deterministic Scaffolding Tokens:** Placeholders (`{{APP_NAME}}`, `{{GITHUB_ORG}}`, `{{PORT}}`, `{{RUNTIME}}`) replaced deterministically during Stage 1 scaffolding.
* **Embedded `INSTRUCTIONS.md` Guardrail Schema:** Natural-language rules and architectural directives consumed directly by the Antigravity agent across two stages:
  1. **Stage 4 Alignment (`/grill-me` Directives):** Specifies the mandatory template-specific architectural decisions the agent must resolve with the user before writing code (e.g., *"Ask whether the service requires Cloud SQL PostgreSQL or Spanner"*).
  2. **Stage 5 Build Guardrails:** Enforces organizational UI conventions, security postures, observability/OpenTelemetry requirements, and testing standards as the agent customizes the starter template to the user's domain requirements.

### 4.3. Built-In Baseline Archetypes (`templates/`)
1. **`cloud-run-full-stack/`:** Next.js 16 + FastAPI (Python 3.11), non-root Dockerfile, Tailwind CSS UI conventions, and `INSTRUCTIONS.md` alignment/guardrail rules.
2. **`adk-multi-agent/`:** Google Agent Development Kit (`google-adk`), Gemini 3.1 Pro configuration, trajectory evaluation fixture (`evals/test_trajectory.py`), and `INSTRUCTIONS.md`.
3. **`event-cli-worker/`:** Python Typer CLI + idempotent event consumer (`worker.py`), OpenTelemetry dependencies, and `INSTRUCTIONS.md`.
4. **`simple-html/`:** Zero-build single-file ESM + HTML5 Canvas starter adaptive to CSS variables, and `INSTRUCTIONS.md`.
5. **`interactive-codelab/`:** Hands-on practice sandbox with an intentional failing pytest exercise (`test_app.py`), `codelab.md` walkthrough, and tutor `INSTRUCTIONS.md`.

---

## 5. Configuration, Verification & GitHub Publishing Matrix

* **Prototype Mode Toggle:** Instructs the agent to substitute cloud-managed databases with local/in-memory stores (SQLite / mock JSON) and local mock auth headers for rapid iteration while preserving clean interfaces for later production handoff.
* **Execution Autonomy Tiers:**
  * `🤝 Collaborative`: Turn-by-turn interactive pair programming with human steering.
  * `⚡ Boost`: High-speed autonomous single-agent execution to completion.
  * `👥 Teamwork`: Multi-agent parallel swarm delegation (Architect $\rightarrow$ Frontend + Backend $\rightarrow$ Verifier).
* **Verification & Proof-of-Work (Stage 6):**
  * `[x] Generate Automated Tests` (Pytest, Vitest, Playwright).
  * `[x] Browser Subagent DOM Verification` (Autonomously inspects `http://localhost:<port>`, verifies DOM rendering and 0 console errors).
  * `[x] 📹 Record Proof-of-Work Demo` (Captures headless browser demo artifact or terminal recording).
* **Private-by-Default GitHub Publishing & Agentic Sync (Stage 7):**
  * **Target GitHub Org / Owner:** Accepts either an enterprise/team GitHub Organization or the developer's personal GitHub username namespace (populated via `gh` preflight discovery).
  * **Default Private Visibility:** Initial publishing always defaults to `--private` (`gh repo create <Org>/<App-Name> --private --source . --remote origin --push`) so internal prototypes are never accidentally exposed publicly; repository sharing/collaborator permissions can then be managed in GitHub.
  * **Agent-Mediated State Synchronization:** Rather than binding "Sync to GitHub" to a blind deterministic `git commit -m "update"` script, clicking **Sync to GitHub** delegates synchronization to an Antigravity agent conversation—allowing the agent to inspect `git status` and `git diff`, craft an accurate commit message, handle merge/push edge cases, and push cleanly.

---

## 6. Build Sessions & Lifecycle Management

* **Storage:** `ANTIGRAVITY_EXECUTABLE_DATA_DIR/sessions.json`.
* **Pagination:** 5 records per page, sorted descending by `updated_at`.
* **Lifecycle Actions:** *Resume Chat*, *Sync to GitHub* (agentic commit & push), and safe session removal with an opt-in `[ ] Also delete local repository directory` toggle.
