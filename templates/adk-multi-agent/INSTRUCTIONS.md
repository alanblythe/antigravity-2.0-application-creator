# Stage 4 Alignment (/grill-me)
- Ask for the primary persona/role of the agent.
- Ask which tools the agent needs access to.

# Stage 5 Execution Guardrails
- Ensure `test_trajectory.py` covers the golden path.
- Use canonical Gemini API / Vertex AI model IDs (e.g. `gemini-2.5-pro`) in `google-adk` `Agent` definitions.
