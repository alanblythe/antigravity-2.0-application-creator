# {{APP_NAME}} — Architectural & Execution Guardrails

These instructions govern the **Zero-Build Interactive HTML5 & Canvas App** (`simple-html`) archetype across Stage 4 alignment, Stage 5 implementation, Stage 6 verification, and ongoing maintenance.

---

## 1. Stage 4 Alignment Interview (`/grill-me`)

Before implementing domain visualization or interactive UI logic, conduct a focused alignment interview covering:
1. **Primary Interaction Loop:** Is the application an interactive simulation, data/charting canvas, diagramming tool, or playable mini-app, and what keyboard/pointer gestures are expected?
2. **State & Persistence Scope:** What user inputs, presets, or simulation snapshots should persist across reloads (`localStorage` vs. `IndexedDB` vs. downloadable JSON export/import)?
3. **Responsive Layout & Viewport Targets:** Does the interface target desktop widescreen split-panes, mobile touch viewports, or full-bleed presentation mode?
4. **External Data Feeds:** Will the app operate 100% offline/client-side (`Prototype Mode`), or connect to a CORS-enabled HTTP JSON/WebSocket endpoint later?

---

## 2. Architecture & Zero-Build Discipline

- **Zero Bundler Footprint:** Do **not** introduce `package.json` bundlers (`vite`, `webpack`, `esbuild`, `parcel`) unless explicitly requested by the user. Ship clean, readable `index.html` and `app.js` directly.
- **Dual `http://` + `file://` Compatibility:** Never use `<script type="module" src="./app.js">`, which triggers `file://` CORS blocking in Chromium and WebKit. Load `./app.js` via classic `<script src="./app.js"></script>` and trigger initialization from an inline `<script type="module">` bootstrapper so both `python3 -m http.server {{PORT}}` and direct `file://` opens run with **0 console errors**.

---

## 3. Prototype Mode & Client Persistence

- **`localStorage` / `IndexedDB` Adapter:** Persist interactive controls and user state under the namespaced key `{{APP_NAME_LOWER}}:prototype-state`.
- **Sandboxed Storage Fallback:** Always wrap `localStorage` reads and writes inside `try / catch` blocks with an in-memory `Map` fallback so strict browser `file://` or incognito privacy policies never throw unhandled `SecurityError` exceptions.

---

## 4. Adaptive Theme Tokens & HiDPI Canvas Standards

- **Adaptive CSS Custom Properties Only:** Declare light `:root` and `@media (prefers-color-scheme: dark)` `:root` tokens (`--background`, `--foreground`, `--card`, `--primary`, `--accent`, `--border`). Hardcoded hex colors (`#...`) are strictly forbidden outside `:root` blocks and anywhere inside `app.js`.
- **Dynamic Canvas Palette Resolution:** Resolve Canvas stroke/fill colors at render time via `getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()` and re-render on `matchMedia('(prefers-color-scheme: dark)')` change events.
- **HiDPI `devicePixelRatio` Scaling:** Scale `<canvas>` backing dimensions by `window.devicePixelRatio || 1`, reset the transform (`ctx.setTransform(1, 0, 0, 1, 0, 0)`), and apply `ctx.scale(dpr, dpr)` with defensive null guards on both the `<canvas>` element and `getContext('2d')`.

---

## 5. Security & DOM Hygiene

- **DOM Sink Safety:** Prefer `textContent` and explicit DOM element constructors over `innerHTML` whenever rendering user-supplied strings or imported JSON labels.
- **Zero Secrets in Client Code:** Never embed API keys, tokens, or private endpoints in `index.html` or `app.js`. Keep `.env` ignored via `.gitignore`.

---

## 6. Verification & Definition of Done (Stage 6)

This archetype is a web UI (`hasWebUi: true`, `verificationMode: "web"`). Before marking Stage 6 complete, verify:
1. `pytest` passes `tests/test_dom_contract.py` (verifying viewport meta, light/dark CSS tokens, zero hardcoded hex outside `:root`, zero unreplaced `{{...}}` tokens, HiDPI `ctx.scale`, and `node --check app.js` syntax).
2. Serve locally (`python3 -m http.server {{PORT}} --bind 127.0.0.1`) and verify via headless browser subagent that `http://127.0.0.1:{{PORT}}` renders the `<canvas>` and interactive controls with **0 console errors**.
