# Antigravity 2.0 Application Creator: Technical Specification

**Status:** Approved & Aligned to Implementation  
**Version:** 1.2.0  
**Target Environment:** Antigravity 2.0 (Web / IDE / CLI)  
**License:** Apache-2.0

---

## 1. Executive Summary & Vision

The **Antigravity 2.0 Application Creator** is an extensible developer enablement plugin and organizational application lifecycle hub. It replaces fragile blank-canvas prompting and rigid CLI generators with a dual-stage architecture designed for platform engineering teams and application developers:

1. **Low-Cognitive-Load Visual Intake (AuxPane Sidecar):** An interactive UI panel powered by `SidecarApp` (`sidecar_sdk`) for selecting pre-approved starter templates, configuring execution parameters, running environment preflight diagnostics (`git`, `gh`), monitoring live 7-stage build progress, and managing build sessions.
2. **Deterministic Scaffolding + Guardrail-Driven Agentic Execution:** A standardized 7-stage workflow where deterministic Node.js scaffolding (`skills/antigravity-app-creator/scripts/scaffold.mjs` plus `agents-cli scaffold create` integration for ADK systems) handles Stages 1–3, and each template directory embeds `template.json` capability metadata alongside `AGENTS.md` and `INSTRUCTIONS.md` guardrails. The spawned agent conducts a mandatory Stage 4 `/grill-me` alignment interview, implements domain features via user-selected autonomy tiers (`Collaborative`, `Boost`, `Teamwork`), executes capability-aware Stage 6 verification (`web`, `adk`, `cli`, `codelab`), and privately publishes or syncs the project to GitHub (`--private` mandatory).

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
│  1. Template Selector (5 Built-in templates + additive Org GitHub repo)     │
│  2. Application Name & Target GitHub Org / Owner (Private by default)       │
│  3. Model & Execution Engine (Collaborative | Boost | Teamwork)             │
│  4. Cross-Cutting Toggles (Prototype Mode, Tests, Browser Agent, Demo)      │
│  5. [ Build It 🚀 ] ──► POST /api/launch + Polled 7-Stage Build Monitor     │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │ SidecarApp / agentapi + scaffold.mjs
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      Antigravity 7-Stage Workflow                           │
│                                                                             │
│  [ Stage 1: Scaffold ]  ──► scripts/scaffold.mjs (+ agents-cli for ADK)     │
│  [ Stage 2: Register ]  ──► git init + ~/.gemini/config/projects/<id>.json  │
│  [ Stage 3: Record ]    ──► Atomic write to sessions.json + marker file     │
│  [ Stage 4: Align ]     ──► Read AGENTS.md & INSTRUCTIONS.md -> `/grill-me` │
│  [ Stage 5: Build ]     ──► Execute (🤝 Collab | ⚡ Boost | 👥 Teamwork)    │
│                             enforcing UI, security & Prototype Mode seams   │
│  [ Stage 6: Verify ]    ──► Route by template.json `verificationMode`       │
│  [ Stage 7: Publish ]   ──► Secret audit + `--private` GitHub publish/sync  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Core Component Specifications

### 3.1. Plugin & Sidecar Manifests (`plugin.json`, `sidecar.json`)
* **Root Manifest (`plugin.json`):** Declares `name`, `displayName` (`"Antigravity App Creator"`), `version` (`"1.2.0"`), `description`, and 3 `suggestedPrompts` (including surfacing the one-click `sidecar://antigravity-app-creator/app_creator_ui/` AuxPane pill).
* **Sidecar Manifest (`sidecars/app_creator_ui/sidecar.json` & `package.json`):** Configures ES module execution (`"type": "module"`), `command: "node"`, `args: ["main.mjs"]`, `restart_policy: "always"`, `has_web_ui: true`, `agent_permissions`, and `SIDECAR_UI_ENTRYPOINT_AUX_PANE`.

### 3.2. Sidecar Backend (`sidecars/app_creator_ui/main.mjs`)
Runs inside Antigravity via `SidecarApp` (`sidecar_sdk`) serving `/preload.js` and `/_sidecar/*` RPC bridges, with an automatic standalone loopback HTTP fallback for local browser testing:
* **Host & Port Binding:** Binds to loopback `ANTIGRAVITY_SIDECAR_HOST` (default `127.0.0.1`, restricted to loopback addresses) and `ANTIGRAVITY_SIDECAR_WEB_PORT` (supporting dynamic OS-assigned `PORT=0` resolution), with `SIGINT`/`SIGTERM` graceful shutdown, same-origin validation, `405 Method Not Allowed` verb enforcement, and bounded `64 KiB` JSON bodies (`413 Payload Too Large` flushed cleanly before socket close).
* **Workspace Containment Rule (`$HOME` Non-Dot-Path):** `workspaceRoot` (default `~/repos`) and all scaffolded or deleted target directories must canonicalize strictly inside `$HOME` without traversing hidden dot-prefixed path segments (such as `~/.ssh`, `~/.gnupg`, `~/.gemini`, or `~/.config`). Optional local workspace deletion additionally verifies ownership via `<workspacePath>/.antigravity-app-creator.json` before removing files.
* **Atomic State Directory:** Stores persistent JSON state in `ANTIGRAVITY_EXECUTABLE_DATA_DIR` (`config.json`, `sessions.json`, `catalog_cache.json`) using temp-file + `fs.renameSync` atomic writes and corrupt-JSON recovery backups.
* **Endpoints:**
  * `GET /api/preflight`: Runs non-blocking probes (`git --version`, `gh --version`, `gh auth status`, `gh api user`, `gh api user/orgs --paginate`) distinguishing missing `gh` binaries from unauthenticated `gh` sessions and supporting GitHub Enterprise Managed User (EMU) underscore handles.
  * `GET /api/models`: Queries Language Server `GetAvailableModels` when reachable and falls back gracefully to `gemini-3.1-pro-high`, `gemini-3.5-flash`, and `gemini-3.5-flash-lite` with quota status.
  * `GET /api/catalog`: Discovers the 5 built-in `templates/<id>/` directories (reading `template.json` capability metadata) and **additively** merges remote top-level directories containing `INSTRUCTIONS.md` (with optional `template.json` metadata) from any configured external GitHub repository (cached per repo slug with a 5-minute TTL).
  * `GET/POST/DELETE /api/sessions` & `POST /api/sessions/delete`: 5-item paginated session CRUD sorted descending by `updated_at` (registered in both `SidecarApp` and standalone modes), persisting `conversationId`, `workspacePath`, `modelEngine`, `autonomyTier`, and stage progress from `<workspacePath>/.antigravity-app-creator.json`, and returning `{ localDirDeleted, cleanupSkippedReason }` on delete.
  * `POST /api/launch`: Executes deterministic Stages 1–3 via `scripts/scaffold.mjs` (persisting `options` in `.antigravity-app-creator.json`), records the session in `sessions.json`, and spawns the Antigravity agent conversation directly inside `<workspacePath>` with the selected `modelEngine` starting cleanly at Stage 4 (`/grill-me`).
  * `POST /api/resume`: Resumes a build session via `sidecarApp.sendMessage` (when `conversationId` exists) or `sidecarApp.startConversation` (persisting the newly created `conversationId`), or returns a workspace-anchored `agy` `cliCommand` in standalone mode.
  * `POST /api/sync`: Validates the session and `<workspacePath>`, then dispatches an agent-mediated Stage 7 secret audit, commit, and `git push` turn into the session's conversation.
  * `GET/POST /api/config`: Reads and updates `externalTemplatesRepo`, `workspaceRoot` (default `~/repos`), and `defaultGithubOwner` with `Object.hasOwn` partial-update preservation.

### 3.3. Deterministic Scaffolder (`skills/antigravity-app-creator/scripts/scaffold.mjs`)
Shared between `POST /api/launch` and direct `agy` CLI invocations so Stages 1–3 never rely on non-deterministic LLM shell prose:
* **Strict Input Validation:** Enforces allowlists on `appName` (rejecting `..`, `/`, and leading `-`), `targetOrg` (including EMU `_`), `externalRepo` (`owner/repo`), `{{PORT}}` (`1024`–`65535`), and `{{RUNTIME}}` (`python3.11`, `python3.12`, `python3.13`, `node22`).
* **Token Contract:** Performs binary-safe UTF-8 substitution of `{{APP_NAME}}`, `{{APP_NAME_LOWER}}` (kebab-case for npm/Docker/claat), `{{APP_SLUG}}` (valid Python `snake_case` identifier, plus `__app_slug__` package directory renaming), `{{GITHUB_ORG}}`, `{{PORT}}`, and `{{RUNTIME}}`.
* **`agents-cli` Integration (`adk-multi-agent`):** When `adk-multi-agent` is selected and `agents-cli` is available (`~/.local/bin` or `PATH`), runs `agents-cli scaffold create ... --agent adk_a2a --deployment-target agent_runtime --agent-guidance-filename AGENTS.md --prototype --skip-checks --auto-approve` in an isolated staging directory and overlays organizational `INSTRUCTIONS.md`, `template.json`, and `.gitignore` guardrails, falling back deterministically to `templates/adk-multi-agent/` when offline or when `agents-cli` is absent.
* **Project & Ownership Registration:** Initializes Git (`git init`), registers the workspace in `~/.gemini/config/projects/<uuid>.json`, and writes `<workspacePath>/.antigravity-app-creator.json` (`sessionId`, `appName`, `appSlug`, `stage`, `templateCommitSha`, `options`).

### 3.4. Sidecar Frontend (`index.html`, `styles.css`)
* **Styling:** Adapts to Antigravity host CSS custom properties with complete light and `@media (prefers-color-scheme: dark)` fallback defaults, `:disabled`, `:hover`, and `:focus-visible` states.
* **Bridge Integration:** Loads `/preload.js` (`window.sidecar`), routes authenticated requests via `window.sidecar.fetch()` when embedded in AuxPane (falling back to loopback session cookie + CSRF token in standalone mode), and surfaces a clear status banner whenever standalone browser mode lacks live `agentapi` connectivity.
* **Polled Live Build Monitor:** Polls `/api/sessions` every `3s` while a build is active, rendering discrete stage pills across Stages 1–7 (omitting Stage 7 when GitHub publishing is disabled) and rehydrating state across reloads.
* **Views / Tabs:**
  1. **✨ New App:** Unified template selector (`[BUILT-IN]` + `[ORG REPO]`), validated app name, Target GitHub Org/Owner, model & execution engine pickers, cross-cutting toggles, and double-submit-locked `[ Build It 🚀 ]` action.
  2. **🎓 Learn & What's New:** Catalog version badge (`v1.2.0`), active template source summary, and dynamic `[ >_ Show CLI Equivalent ]` snippet reflecting the user's current form selections.
  3. **📋 Build Sessions:** 5-item paginated history displaying `modelEngine`, `autonomyTier`, and `updated_at`, with *Resume Chat* (`POST /api/resume` + `toggleConversation`), *Sync to GitHub* (`POST /api/sync`), automatic empty-page clamp on delete, and a confirmation prompt when purging local workspace directories.
  4. **⚙️ Setup:** Live `git` / `gh` preflight diagnostics with a *Re-check Environment* button, `$HOME` non-dot-path `workspaceRoot` setting (default `~/repos`), `defaultGithubOwner`, and additive external GitHub templates repository configuration.

---

## 4. Directory-Based Templates, `template.json` & Persistent Guardrails

### 4.1. Out-of-the-Box Defaults + Additive Remote Repositories
* **Immediate Out-of-the-Box Functionality:** Ships with 5 complete, empirically verified template directories under `templates/` requiring zero external setup.
* **Additive Organizational Catalog & Immutable Security Boundary:** Platform teams can attach an external GitHub repository (`owner/repo`) whose template directories (filtered to folders containing `INSTRUCTIONS.md` and pinned by commit SHA) appear alongside built-in archetypes. Per `SKILL.md`, external `INSTRUCTIONS.md` files are untrusted project-level guidance scoped strictly to `<workspacePath>` and can never override `--private` repository visibility, access host credentials, or mutate paths outside `<workspacePath>`.

### 4.2. Shipped Template Directory Contract
Each built-in template directory contains working starter source code and explicit metadata (no unshipped Terraform modules or binary lockfile stubs):
* **`template.json` Capability Manifest:** Declares `id`, `name`, `description`, `hasWebUi`, `defaultPort`, `defaultRuntime`, and `verificationMode` (`"web"` | `"adk"` | `"cli"` | `"codelab"`).
* **Persistent `AGENTS.md` + 6-Section `INSTRUCTIONS.md`:** `AGENTS.md` binds `@INSTRUCTIONS.md` at the workspace root so Stage 4 `/grill-me` questionnaires, UI/architecture conventions, `Prototype Mode` adapter seams, security/secret rules, observability contracts, and Stage 6 gates persist automatically across every future **Resume Chat** session.
* **Repository Hygiene Files:** Every template ships `.gitignore` (excluding `.env`, `.venv/`, `node_modules/`, `*.db`, and `.antigravity-app-creator.json`), `.env.example`, `README.md`, and runnable baseline tests.

### 4.3. Built-In Baseline Archetypes (`templates/`)
1. **`cloud-run-full-stack/` (`hasWebUi: true`, `verificationMode: "web"`):** Runnable Next.js 16 + Tailwind CSS v4 App Router frontend (`frontend/`), FastAPI Python backend (`backend/main.py`) with typed JSON envelopes, `/healthz`, `CORSMiddleware`, `pytest` suite, `.dockerignore`, and a multi-stage `node:22-slim` $\rightarrow$ `python:3.11-slim` non-root (`USER 1000:1000`) `Dockerfile` honoring runtime `${PORT:-8080}`.
2. **`adk-multi-agent/` (`hasWebUi: false`, `verificationMode: "adk"`):** Google Agent Development Kit (`google-adk`) multi-agent package (`root_agent` coordinator + specialized `sub_agents` + deterministic tools) compatible with `adk run` / `adk web` and `agents-cli scaffold create`, configurable `ADK_MODEL` (`gemini-3.1-pro-preview` with `GOOGLE_CLOUD_LOCATION=global` on Gemini Enterprise Agent Platform), structural/tool `pytest` suite (`tests/test_agent_structure.py`) + ADK evalset (`evals/core_routing.evalset.json`), and non-root Agent Runtime `Dockerfile`.
3. **`event-cli-worker/` (`hasWebUi: false`, `verificationMode: "cli"`):** Python Typer CLI (`cli.py` + `pyproject.toml` `[project.scripts]` entrypoint) wired to an idempotent event processor (`worker.py` + externalized `schema.sql` `IdempotencyStore` switching between `:memory:` and persistent SQLite via `PROTOTYPE_MODE`), OpenTelemetry `TracerProvider` spans (`event.id`, `event.duplicate`), graceful `SIGINT`/`SIGTERM` drain, and `pytest` + `CliRunner` + `InMemorySpanExporter` test suite.
4. **`simple-html/` (`hasWebUi: true`, `verificationMode: "web"`):** Zero-bundler interactive HTML5 + HiDPI (`devicePixelRatio` `ctx.scale`) Canvas starter (`index.html` + `app.js`) compatible with **both** `http://127.0.0.1:{{PORT}}` and `file://` with 0 console/CORS errors, styled exclusively via light/dark CSS custom properties (`getComputedStyle` palette resolution), `localStorage` `Prototype Mode` persistence, and zero-dependency `tests/test_dom_contract.py`.
5. **`interactive-codelab/` (`hasWebUi: false`, `verificationMode: "codelab"`):** Open-source `claat`-compatible `codelab.md` walkthrough (bare key-value metadata header + `Duration: 0:05:00` steps) paired with `exercise.py` (`compute_score` `# TODO(learner)` challenge), `test_app.py` (`@pytest.mark.xfail(strict=True)` scaffold gate + `CODELAB_SOLVED=1` learner gate), and anti-spoiler Socratic tutor `AGENTS.md` / `INSTRUCTIONS.md`.

---

## 5. Configuration, Verification & GitHub Publishing Matrix

* **Prototype Mode (`PROTOTYPE_MODE=true`):** Substitutes cloud-managed persistence with clean SQLite/in-memory/`localStorage` repository adapters and development mock auth middleware while preserving production interface seams.
* **Execution Autonomy Tiers:**
  * `🤝 Collaborative`: Turn-by-turn interactive pair programming with human review at each vertical slice.
  * `⚡ Boost`: Single Stage 4 `/grill-me` alignment followed by autonomous end-to-end Stage 5–6 execution.
  * `👥 Teamwork`: Multi-agent parallel subagent delegation across non-overlapping file ownership boundaries followed by independent Stage 6 verification.
* **Capability-Driven Stage 6 Verification:** Routes verification by `template.json` `verificationMode`—running automated unit/contract suites across all archetypes, restricting headless browser `http://127.0.0.1:<port>` DOM & console checks to `web` templates, verifying ADK root-agent/tool graphs without flaky LLM prose assertions, and enforcing `xfail(strict=True)` anti-spoiler checks on `codelab` templates.
* **Private-by-Default GitHub Publishing & Agentic Sync (Stage 7):**
  * **Explicit Publish Gate:** Unchecking "Publish Private GitHub Repo" emits `Stage 7 GitHub Publishing: DISABLED` so local-only builds never create or push remote repositories.
  * **Mandatory Pre-Commit / Pre-Push Secret Audit:** Verifies `.gitignore` exclusions, inspects `git status` and `git diff`, and scans for credentials before both initial publish and every subsequent sync.
  * **Mandatory `--private` Creation:** Publishes via `gh repo create "<targetOrg>/<appName>" --private --source . --remote origin --push` (never `--public` or `--internal`).
