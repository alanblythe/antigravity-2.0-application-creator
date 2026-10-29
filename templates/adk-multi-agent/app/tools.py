"""Deterministic typed tools wrapped in ADK FunctionTool for {{APP_NAME}}."""

from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from google.adk.tools import FunctionTool

BASE_DIR = Path(__file__).resolve().parent
STANDARDS_PATH = BASE_DIR / "standards.json"

_DECISION_LOCK = threading.Lock()
_IN_MEMORY_DECISIONS: list[dict[str, Any]] = []


def _is_prototype_mode() -> bool:
    raw = os.getenv("PROTOTYPE_MODE", "true").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def _load_standards_catalog() -> dict[str, list[str]]:
    if not STANDARDS_PATH.is_file():
        return {}
    data = json.loads(STANDARDS_PATH.read_text(encoding="utf-8"))
    return {str(k): [str(item) for item in v] for k, v in data.items()}


def lookup_architecture_standard(domain: str) -> dict[str, Any]:
    """Look up engineering architecture standards for a technical domain.

    Args:
        domain: Target domain name such as 'security', 'reliability',
            'observability', or 'data'.

    Returns:
        Structured dictionary with matching standards and available domains.
    """
    normalized = domain.strip().lower()
    catalog = _load_standards_catalog()
    available = sorted(catalog.keys())

    if normalized in catalog:
        return {
            "status": "found",
            "domain": normalized,
            "standards": catalog[normalized],
            "available_domains": available,
            "prototype_mode": _is_prototype_mode(),
        }

    return {
        "status": "not_found",
        "domain": normalized,
        "standards": [],
        "available_domains": available,
        "prototype_mode": _is_prototype_mode(),
    }


def record_decision(summary: str, owner: str) -> dict[str, Any]:
    """Record an approved architectural decision entry.

    Args:
        summary: Concise description of the architectural decision.
        owner: Team or individual accountable for the decision.

    Returns:
        Confirmation dictionary containing the generated decision record.
    """
    clean_summary = summary.strip()
    clean_owner = owner.strip()
    if not clean_summary:
        raise ValueError("Decision summary must not be empty.")
    if not clean_owner:
        raise ValueError("Decision owner must not be empty.")

    entry: dict[str, Any] = {
        "decision_id": f"adr-{uuid.uuid4().hex[:8]}",
        "summary": clean_summary,
        "owner": clean_owner,
        "recorded_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "storage": "in_memory" if _is_prototype_mode() else "external_adapter_pending",
    }

    if _is_prototype_mode():
        with _DECISION_LOCK:
            _IN_MEMORY_DECISIONS.append(entry)

    return {
        "status": "recorded",
        "decision": entry,
    }


def list_recorded_decisions() -> list[dict[str, Any]]:
    """Return a snapshot of decisions stored in Prototype Mode memory."""
    with _DECISION_LOCK:
        return list(_IN_MEMORY_DECISIONS)


def clear_recorded_decisions() -> None:
    """Clear in-memory Prototype Mode decisions (used for test isolation)."""
    with _DECISION_LOCK:
        _IN_MEMORY_DECISIONS.clear()


lookup_standard_tool = FunctionTool(func=lookup_architecture_standard)
record_decision_tool = FunctionTool(func=record_decision)
