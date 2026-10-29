"""Local CLI smoke runner for {{APP_NAME}} using ADK InMemoryRunner."""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys

from google.adk.runners import InMemoryRunner
from google.genai import types

from app.agent import ADK_MODEL, root_agent

APP_SLUG = "{{APP_SLUG}}"


async def _run_dry_check() -> dict[str, object]:
    """Validate agent hierarchy and session initialization without network calls."""
    runner = InMemoryRunner(agent=root_agent, app_name=APP_SLUG)
    session = await runner.session_service.create_session(
        app_name=APP_SLUG,
        user_id="smoke-check-user",
    )
    return {
        "status": "ok",
        "app": "{{APP_NAME}}",
        "root_agent": root_agent.name,
        "model": ADK_MODEL,
        "sub_agents": [sub.name for sub in root_agent.sub_agents],
        "tool_count": len(root_agent.tools),
        "session_id": session.id,
        "google_cloud_location": os.getenv("GOOGLE_CLOUD_LOCATION", "global"),
    }


async def _run_prompt(prompt: str) -> int:
    """Execute a single prompt turn through InMemoryRunner."""
    has_vertex = bool(os.getenv("GOOGLE_CLOUD_PROJECT"))
    has_api_key = bool(os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY"))
    if not has_vertex and not has_api_key:
        sys.stderr.write(
            "Error: Set GOOGLE_CLOUD_PROJECT (with GOOGLE_GENAI_USE_VERTEXAI=TRUE) "
            "or GOOGLE_API_KEY before running live inference, or pass --check for "
            "offline structural validation.\n"
        )
        return 2

    runner = InMemoryRunner(agent=root_agent, app_name=APP_SLUG)
    session = await runner.session_service.create_session(
        app_name=APP_SLUG,
        user_id="cli-user",
    )
    message = types.Content(role="user", parts=[types.Part.from_text(text=prompt)])

    async for event in runner.run_async(
        user_id="cli-user",
        session_id=session.id,
        new_message=message,
    ):
        if event.content and event.content.parts:
            for part in event.content.parts:
                if part.text:
                    sys.stdout.write(part.text)
    sys.stdout.write("\n")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Local ADK InMemoryRunner CLI for {{APP_NAME}}."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Validate root_agent, sub_agents, and InMemoryRunner offline without LLM calls.",
    )
    parser.add_argument(
        "--prompt",
        type=str,
        default="Summarize the security standards for a new Cloud Run microservice.",
        help="User prompt to send when running live inference.",
    )
    args = parser.parse_args(argv)

    if args.check:
        summary = asyncio.run(_run_dry_check())
        sys.stdout.write(json.dumps(summary, indent=2) + "\n")
        return 0

    return asyncio.run(_run_prompt(args.prompt))


if __name__ == "__main__":
    raise SystemExit(main())
