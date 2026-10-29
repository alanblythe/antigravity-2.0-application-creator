summary: Diagnose and fix a weighted scoring bug using test-driven development in {{APP_NAME}}.
id: {{APP_NAME_LOWER}}
categories: codelab,python
environments: Web
status: Published
authors: {{GITHUB_ORG}}
feedback link: https://github.com/{{GITHUB_ORG}}/{{APP_NAME}}/issues

# {{APP_NAME}} Interactive TDD Codelab

## Before you begin
Duration: 0:05:00

Welcome to **{{APP_NAME}}**, a hands-on Test-Driven Development (TDD) lab paired with an Antigravity Socratic tutor.

Set up your virtual environment and run the baseline suite:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest
```

> aside positive
> In baseline mode (`CODELAB_SOLVED` unset), `pytest` reports `3 passed, 1 xfailed` because the challenge test is guarded with `@pytest.mark.xfail(strict=True)`.

## Reproduce the Failing Challenge
Duration: 0:05:00

Enable strict learner verification mode by setting `CODELAB_SOLVED=1` when invoking `pytest`:

```bash
CODELAB_SOLVED=1 pytest
```

Observe the failure in `test_compute_score_weighted_sum_challenge`:
- Input `weights = [0.5, 2.0, 1.5]` and `values = [10.0, 20.0, 4.0]`
- Expected weighted total: `51.0`
- Actual value returned by the starter code: `34.0`

> aside negative
> Do not ask the AI tutor to overwrite `exercise.py` for you right away—ask diagnostic questions first to build intuition!

## Diagnose compute_score in exercise.py
Duration: 0:05:00

Open `exercise.py` and inspect `compute_score(weights: list[float], values: list[float]) -> float`:

1. Confirm how empty lists, length mismatches, and negative weights are validated.
2. Locate the `# TODO(learner):` marker at the return statement.
3. Compare `sum(values)` (`10.0 + 20.0 + 4.0 = 34.0`) against pairing elements with `zip(weights, values)`.

If you want a conceptual nudge, ask your Antigravity tutor:
- *"How does `zip()` pair two lists in a generator expression?"*
- *"What edge cases should I check when weights are `0.0`?"*

## Implement and Verify Your Fix
Duration: 0:05:00

Update `compute_score` in `exercise.py` so each observation in `values` is multiplied by its corresponding entry in `weights`, then re-run strict verification:

```bash
CODELAB_SOLVED=1 pytest
```

When all 4 tests report `passed`, you have completed the lab!

To compile this `codelab.md` walkthrough into static HTML using the open-source `claat` tool:

```bash
claat export -ga "" codelab.md
```
