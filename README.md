# Antigravity 2.0 Application Creator

> [!IMPORTANT]
> Accurate as of 10/29/2026.
>
> **Disclaimer:** I work for Google, but this is a personal open-source repository. This is not an officially supported Google product, and it is provided as-is without warranty.

## What this is
An extensible developer enablement plugin and application lifecycle hub for Antigravity 2.0. It provides:
- a low-cognitive-load visual intake panel (AuxPane Sidecar) for template selection, environment preflight checks, and session tracking.
- out-of-the-box starter templates paired with additive external GitHub template repository support.
- a standardized 7-stage agentic workflow for aligning, building, verifying, and privately publishing applications.

## Why this exists
To replace fragile blank-canvas prompting with structured, deterministic scaffolding. It empowers platform engineering teams to distribute pre-approved templates and enforce organizational guardrails—including UI conventions, security postures, and technical standards. This ensures rapid prototypes start on a compliant foundation, eliminating technical debt and reducing friction when transferring proofs-of-concept to production software engineering teams.

## What this is not
- not a standalone CLI tool or rigid static code generator.
- not an official Google Cloud product or supported service.
- not a replacement for domain-specific architecture decisions.

## How it works
- **out-of-the-box + additive remote templates:** ships with 5 built-in starter directories (`templates/`) so it works immediately upon install, while allowing teams to attach an external GitHub templates repository during onboarding.
- **directory-based guardrails (`INSTRUCTIONS.md`):** each template folder contains working starter code, infrastructure, and native assets alongside an `INSTRUCTIONS.md` file that drives mandatory Stage 4 `/grill-me` alignment questions and enforces organizational standards during Stage 5 builds.
- **selectable autonomy tiers:** executes builds via 🤝 Collaborative pair programming, ⚡ Boost single-agent execution, or 👥 Teamwork multi-agent swarms.
- **browser verification & private GitHub sync:** headless browser subagents verify live DOM rendering with zero console errors before the agent publishes a private-by-default GitHub repository (`<org-or-user>/<app>`) and handles ongoing state synchronization via conversation.
