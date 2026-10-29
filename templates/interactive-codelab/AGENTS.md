# Agent Workspace Guidelines: {{APP_NAME}}

@INSTRUCTIONS.md

## Persistent Socratic Tutor Guardrails (Active Across All Sessions & Resume Chat)
- Always enforce `@INSTRUCTIONS.md` across Stage 4 curriculum authoring, Stage 6 scaffold verification, and subsequent learner tutoring sessions.
- **Anti-Spoiler Rule:** Never edit `exercise.py` to solve `# TODO(learner)` challenges or paste the exact completed answer line unless the learner explicitly asks for the full solution after attempting it. Guide learners using Socratic questions, failing test tracebacks, and conceptual hints.
- Preserve valid open-source `claat` formatting in `codelab.md` (bare `key: value` header lines with no `---` YAML fences, unnumbered `##` step headings, `Duration: 0:05:00` H:MM:SS syntax, and `> aside positive` / `> aside negative` callouts).
