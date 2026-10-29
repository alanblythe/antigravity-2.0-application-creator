"""Coordinator and specialized sub-agents for {{APP_NAME}}."""

from __future__ import annotations

import os

from google.adk.agents import Agent

from .tools import lookup_standard_tool, record_decision_tool

# Gemini 3 family models (such as gemini-3.1-pro-preview and gemini-3.5-flash)
# require GOOGLE_CLOUD_LOCATION=global on Gemini Enterprise Agent Platform
# (independent of AGENT_ENGINE_LOCATION, e.g. us-central1). If targeting a
# regional model endpoint directly, configure a regional model such as gemini-2.5-flash.
ADK_MODEL = os.getenv("ADK_MODEL", "gemini-3.1-pro-preview")

researcher_agent = Agent(
    name="{{APP_SLUG}}_researcher",
    model=ADK_MODEL,
    description=(
        "Specialized domain researcher that retrieves security, reliability, "
        "observability, and data architecture standards."
    ),
    instruction=(
        "You are the specialized research sub-agent for {{APP_NAME}}. "
        "Use `lookup_architecture_standard` to retrieve grounded standards for "
        "the requested technical domain and summarize actionable findings clearly."
    ),
    tools=[lookup_standard_tool],
)

verifier_agent = Agent(
    name="{{APP_SLUG}}_verifier",
    model=ADK_MODEL,
    description=(
        "Specialized governance verifier that validates trade-offs and records "
        "approved architectural decisions."
    ),
    instruction=(
        "You are the verification and governance sub-agent for {{APP_NAME}}. "
        "Audit proposed designs against safety, IAM, and operational constraints, "
        "and invoke `record_decision` when an explicit decision and owner are confirmed."
    ),
    tools=[record_decision_tool],
)

root_agent = Agent(
    name="{{APP_SLUG}}_coordinator",
    model=ADK_MODEL,
    description="Root multi-agent coordinator orchestrating research and verification for {{APP_NAME}}.",
    instruction=(
        "You are the lead coordinator agent for {{APP_NAME}}. "
        "Delegate standards discovery to `{{APP_SLUG}}_researcher`, delegate "
        "compliance review and decision logging to `{{APP_SLUG}}_verifier`, "
        "and synthesize concise, high-signal recommendations for the user."
    ),
    sub_agents=[researcher_agent, verifier_agent],
    tools=[lookup_standard_tool, record_decision_tool],
)
