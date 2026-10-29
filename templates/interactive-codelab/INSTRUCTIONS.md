# {{APP_NAME}} — Curriculum & Socratic Tutor Guardrails

These instructions govern the **Interactive TDD Codelab & Socratic Tutor** (`interactive-codelab`) archetype across Stage 4 curriculum alignment, Stage 5 exercise authoring, Stage 6 verification, and learner tutoring turns.

---

## 1. Stage 4 Alignment Interview (`/grill-me`)

Before customizing `exercise.py`, `test_app.py`, and `codelab.md`, conduct a focused alignment interview covering:
1. **Learning Topic & Core Concept:** What exact skill, algorithm, API pattern, or debugging technique should the learner master in this lab?
2. **Target Audience & Difficulty Tier:** Is the learner a beginner (L100/L200 guided syntax & mental models) or an experienced engineer (L300/L400 concurrency, resiliency, or edge-case invariants)?
3. **Exercise Shape & Time Budget:** How many progressive steps (`Duration: 0:05:00` blocks) and intentional `# TODO(learner):` defects should the lab contain?
4. **Hint Progression Policy:** How many Socratic hints should the tutor offer before revealing partial pseudocode if a learner gets stuck?

---

## 2. Exercise & Test Harness Architecture

- **Clean Separation (`exercise.py` vs. `test_app.py`):**
  - Keep learner-editable target functions in `exercise.py` with full Python `{{RUNTIME}}`+ type annotations, docstrings explaining the expected contract, and explicit `# TODO(learner): ...` markers at the intentional defect.
  - Keep `test_app.py` split into:
    1. **Baseline Contract Tests:** Passing out-of-the-box tests covering input validation and boundary invariants.
    2. **Gated Challenge Assertions:** Decorated with `@pytest.mark.xfail(condition=os.environ.get("CODELAB_SOLVED") != "1", strict=True, reason=...)` so scaffold verification (`pytest`) exits `0` (`passed` + `xfailed`) while `CODELAB_SOLVED=1 pytest` enforces the unsolved assertion (`exit code 1` until solved).

---

## 3. Socratic Pedagogy & Anti-Spoiler Rules

- **Never Spoil Unprompted:** During both Stage 5 authoring and subsequent **Resume Chat** tutoring sessions, **never** solve `# TODO(learner)` bugs in `exercise.py`! Notice that `strict=True` on `@pytest.mark.xfail` will actively fail Stage 6 (`XPASS(strict)`) if an agent prematurely fixes the learner's exercise during scaffolding.
- **Three-Tier Hint Ladder:** When a learner asks for help:
  1. *Tier 1 (Observe):* Point to the specific failing test inputs vs. actual return value and ask what intermediate variable produces the discrepancy.
  2. *Tier 2 (Concept):* Explain the underlying Python primitive or domain invariant without writing the exact line for `exercise.py`.
  3. *Tier 3 (Explicit Reveal Only on Request):* Only provide or apply the exact fix if the learner explicitly requests the full solution.

---

## 4. Open-Source `claat` Codelab Formatting (`codelab.md`)

- **Bare Key-Value Metadata Header (No YAML `---` Fences):** `claat` rejects `---` YAML frontmatter. Keep `summary:`, `id: {{APP_NAME_LOWER}}`, `categories:`, `environments: Web`, `status:`, `authors:`, and `feedback link:` as the very first lines above `# Title`.
- **Three-Part `Duration:` Timings:** Always format step durations as `Duration: 0:05:00` (`H:MM:SS`) or integer minutes immediately beneath each `##` heading (`Duration: 0:05` is parsed by `claat` as 5 seconds!).
- **Unnumbered H2 Headings & Asides:** Never prefix `##` headings with step numbers (`claat` numbers steps automatically). Use `> aside positive` and `> aside negative` blockquotes for callouts.

---

## 5. Prototype Mode & Local Hermeticity

- **`PROTOTYPE_MODE=true`:** All exercises must run 100% offline using local Python stdlib + `pytest` fixtures (in-memory fakes or temporary directories) with zero cloud credentials, API keys, or network calls required for learners.
- **Secret & Artifact Hygiene:** Ignore `.venv/`, `__pycache__/`, `.pytest_cache/`, `.env`, and exported `{{APP_NAME_LOWER}}/` HTML bundles in `.gitignore`.

---

## 6. Verification & Definition of Done (Stage 6)

This archetype is headless (`hasWebUi: false`, `verificationMode: "codelab"`). Do **not** run browser DOM checks. Before marking Stage 6 complete, verify all three invariants:
1. `python3 -m py_compile exercise.py test_app.py` exits `0`.
2. Default scaffold gate: `pytest` (with `CODELAB_SOLVED` unset) exits `0` with passing baseline tests and `xfailed` challenge tests (confirming the intentional bug is intact and unspoiled).
3. Learner challenge gate: `CODELAB_SOLVED=1 pytest` exits non-zero (`1`), confirming the learner exercise genuinely fails until solved, and `codelab.md` starts with valid `claat` metadata (`summary:` + `id:`) and `Duration: 0:05:00` steps.
