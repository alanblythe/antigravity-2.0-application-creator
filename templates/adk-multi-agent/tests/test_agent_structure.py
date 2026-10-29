"""Structural, discovery, tool, and evalset schema tests for {{APP_NAME}}."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest
from google.adk.cli.utils.agent_loader import AgentLoader
from google.adk.evaluation.eval_set import EvalSet

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import app  # noqa: E402
from app.agent import root_agent  # noqa: E402
from app.tools import (  # noqa: E402
    clear_recorded_decisions,
    list_recorded_decisions,
    lookup_architecture_standard,
    record_decision,
)


def test_agent_identifiers_are_valid_python_identifiers() -> None:
    assert root_agent.name == "{{APP_SLUG}}_coordinator"
    assert root_agent.name.isidentifier()
    assert len(root_agent.sub_agents) >= 2

    sub_names = [sub.name for sub in root_agent.sub_agents]
    assert len(sub_names) == len(set(sub_names))
    for sub in root_agent.sub_agents:
        assert sub.name.isidentifier(), f"Invalid sub-agent identifier: {sub.name}"


def test_adk_package_discovery_loads_root_agent() -> None:
    assert app.root_agent is root_agent
    loader = AgentLoader(str(PROJECT_ROOT))
    loaded = loader.load_agent("app")
    assert loaded.name == root_agent.name


def test_lookup_architecture_standard_returns_expected_shapes() -> None:
    found = lookup_architecture_standard("Security")
    assert found["status"] == "found"
    assert found["domain"] == "security"
    assert len(found["standards"]) >= 1
    assert "security" in found["available_domains"]

    missing = lookup_architecture_standard("nonexistent-domain")
    assert missing["status"] == "not_found"
    assert missing["standards"] == []
    assert "reliability" in missing["available_domains"]


def test_record_decision_persists_in_prototype_mode_and_validates_inputs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clear_recorded_decisions()
    monkeypatch.setenv("PROTOTYPE_MODE", "true")

    result = record_decision(
        summary="Deploy multi-agent coordinator to Agent Runtime in us-central1",
        owner="platform-architecture",
    )
    assert result["status"] == "recorded"
    assert result["decision"]["storage"] == "in_memory"

    recorded = list_recorded_decisions()
    assert len(recorded) == 1
    assert recorded[0]["owner"] == "platform-architecture"

    with pytest.raises(ValueError, match="summary"):
        record_decision(summary="   ", owner="platform-architecture")

    with pytest.raises(ValueError, match="owner"):
        record_decision(summary="Valid summary", owner="")

    clear_recorded_decisions()


def test_evalset_json_conforms_to_adk_schema() -> None:
    evalset_path = PROJECT_ROOT / "evals" / "core_routing.evalset.json"
    assert evalset_path.is_file()

    evalset = EvalSet.model_validate_json(evalset_path.read_text(encoding="utf-8"))
    assert evalset.eval_set_id == "{{APP_SLUG}}_core_routing"
    assert len(evalset.eval_cases) >= 2
    eval_ids = [case.eval_id for case in evalset.eval_cases]
    assert len(eval_ids) == len(set(eval_ids))
    assert all(bool(eid.strip()) for eid in eval_ids)


def test_main_cli_dry_check_succeeds_offline() -> None:
    proc = subprocess.run(
        [sys.executable, str(PROJECT_ROOT / "main.py"), "--check"],
        cwd=str(PROJECT_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    payload = json.loads(proc.stdout)
    assert payload["status"] == "ok"
    assert payload["root_agent"] == "{{APP_SLUG}}_coordinator"
    assert len(payload["sub_agents"]) >= 2
