# Agent Workspace Guidelines: {{APP_NAME}}

@INSTRUCTIONS.md

## Persistent Guardrails (Active Across All Sessions & Resume Chat)
- Always enforce `@INSTRUCTIONS.md` across alignment, implementation, DOM verification, and GitHub sync turns.
- Keep the project strictly zero-build (`index.html` + `app.js` + optional static CSS/SVG assets) unless the user explicitly directs adding a bundler.
- Maintain dual-origin compatibility: `index.html` must render with **0 console or CORS errors** over both `http://127.0.0.1:{{PORT}}` and `file://`.
- Define all colors exclusively inside `:root` (light + `@media (prefers-color-scheme: dark)`) and read Canvas colors dynamically via `getComputedStyle(document.documentElement).getPropertyValue(...)`.
