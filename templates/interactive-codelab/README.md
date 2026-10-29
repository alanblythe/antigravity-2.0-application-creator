# {{APP_NAME}}

Interactive Test-Driven Development (TDD) codelab and Socratic tutor workspace compatible with open-source `claat`.

## Quickstart

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 1. Verify baseline scaffold (passes with expected xfail challenge)
pytest

# 2. Run the active learner challenge (fails until you fix exercise.py)
CODELAB_SOLVED=1 pytest
```

Follow the step-by-step walkthrough in [`codelab.md`](codelab.md), and collaborate with `agy` in chat for Socratic hints without spoilers.
