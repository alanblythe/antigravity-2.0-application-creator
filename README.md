# Antigravity 2.0 Application Creator

> [!IMPORTANT]
> Accurate as of 10/29/2026.
>
> **Disclaimer:** I work for Google, but this is a personal open-source repository licensed under [Apache-2.0](LICENSE). This is not an officially supported Google product, and it is provided as-is without warranty.

## What this is
An extensible developer enablement plugin and application lifecycle hub (`v1.2.0`) for Antigravity 2.0. It provides:
- a visual intake and session management panel (AuxPane `SidecarApp` UI with standalone loopback fallback) for template selection, `git`/`gh` preflight diagnostics, and live 7-stage build tracking.
- 5 empirically verified built-in starter archetypes (`templates/`) paired with additive external GitHub template repository support.
- deterministic workspace scaffolding (`skills/antigravity-app-creator/scripts/scaffold.mjs`) coupled with persistent `AGENTS.md` + `INSTRUCTIONS.md` guardrails across alignment, build, verification, and private GitHub sync.

## Why this exists
To replace fragile blank-canvas prompting with deterministic scaffolding and enforceable engineering guardrails. Platform engineering teams can distribute pre-approved starter directories and embed UI, security, observability, and `Prototype Mode` standards directly inside each template—ensuring prototypes start on a compliant foundation and transition cleanly to production engineering teams.

## What this is not
- not a rigid static code generator without interactive architectural alignment.
- not an official Google Cloud product or supported service.
- not a replacement for domain-specific architecture decisions.

## How it works
- **deterministic scaffolding + ADK CLI integration:** `scripts/scaffold.mjs` executes Stages 1–3 (`POST /api/launch` or `agy` CLI) under `~/repos` by default with strict identifier validation, binary-safe token replacement, `$HOME` non-dot-path containment, Hub project registration (`~/.gemini/config/projects/`), and automatic `agents-cli scaffold create` delegation (with offline built-in fallback) for `adk-multi-agent`.
- **auxpane `SidecarApp` & live build monitor:** `sidecars/app_creator_ui/main.mjs` integrates with `sidecar_sdk` (`/preload.js` and `/_sidecar/*` RPCs, live model discovery with `gemini-3.1-pro-high` / `gemini-3.5-flash` / `gemini-3.5-flash-lite` fallbacks, plus standalone loopback mode via `ANTIGRAVITY_SIDECAR_HOST` / `ANTIGRAVITY_SIDECAR_WEB_PORT`) and polls `.antigravity-app-creator.json` stage transitions across active sessions.
- **persistent `AGENTS.md` + `INSTRUCTIONS.md` guardrails:** every built-in and additive remote template ships mandatory `INSTRUCTIONS.md` guardrails alongside `AGENTS.md` and `template.json` capability metadata, driving Stage 4 `/grill-me` discovery and keeping UI, security, OpenTelemetry, and anti-spoiler tutor rules active across future *Resume Chat* (`POST /api/resume`) turns.
- **capability-aware verification & `--private` GitHub sync:** Stage 5 builds run via `🤝 Collaborative`, `⚡ Boost`, or `👥 Teamwork` autonomy tiers; Stage 6 routes verification by `verificationMode` (`web` DOM/zero-console-error checks, `adk` agent/tool tests, `cli` OTel/idempotency suites, `codelab` `xfail(strict=True)` gates); and Stage 7 runs a secret audit before publishing (`--private` mandatory) or syncing via `POST /api/sync`.

See [`SPEC.md`](SPEC.md) for the full architecture, API contract, and template specifications, and [`LICENSE`](LICENSE) for Apache License 2.0 terms.
