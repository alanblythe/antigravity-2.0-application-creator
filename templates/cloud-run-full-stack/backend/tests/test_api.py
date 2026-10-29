"""API contract, CRUD, CORS, and static serving tests for {{APP_NAME}}."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import create_app  # noqa: E402
from repository import InMemoryItemRepository, SqliteItemRepository  # noqa: E402


def test_healthz_returns_ok_envelope() -> None:
    client = TestClient(create_app(repository=InMemoryItemRepository()))
    response = client.get("/healthz")

    assert response.status_code == 200
    body = response.json()
    assert body["data"] == {"status": "ok"}
    assert body["error"] is None
    assert body["meta"]["app"] == "{{APP_NAME}}"
    assert isinstance(body["meta"]["prototype_mode"], bool)


def test_status_returns_typed_envelope_and_metadata() -> None:
    repo = InMemoryItemRepository(seed=True)
    client = TestClient(create_app(repository=repo))
    response = client.get("/api/v1/status")

    assert response.status_code == 200
    body = response.json()
    assert body["error"] is None
    assert body["data"]["service"] == "{{APP_NAME}}"
    assert body["data"]["status"] == "healthy"
    assert body["data"]["storage_backend"] == "in_memory"
    assert body["data"]["item_count"] == 3
    assert body["meta"]["app"] == "{{APP_NAME}}"


def test_items_crud_lifecycle_and_not_found_envelope() -> None:
    client = TestClient(create_app(repository=InMemoryItemRepository(seed=False)))

    empty_resp = client.get("/api/v1/items")
    assert empty_resp.status_code == 200
    assert empty_resp.json()["data"] == []

    create_resp = client.post(
        "/api/v1/items",
        json={"title": "Configure Cloud Run IAM invoker", "category": "security"},
    )
    assert create_resp.status_code == 201
    created = create_resp.json()["data"]
    assert created["title"] == "Configure Cloud Run IAM invoker"
    assert created["category"] == "security"
    assert created["completed"] is False
    item_id = created["id"]

    patch_resp = client.patch(f"/api/v1/items/{item_id}", json={"completed": True})
    assert patch_resp.status_code == 200
    assert patch_resp.json()["data"]["completed"] is True

    delete_resp = client.delete(f"/api/v1/items/{item_id}")
    assert delete_resp.status_code == 200
    assert delete_resp.json()["data"] == {"deleted": item_id}

    missing_resp = client.delete(f"/api/v1/items/{item_id}")
    assert missing_resp.status_code == 404
    missing_body = missing_resp.json()
    assert missing_body["data"] is None
    assert missing_body["error"]["code"] == "HTTP_404"


def test_sqlite_repository_adapter_persists_items(tmp_path: Path) -> None:
    db_file = tmp_path / "prototype.db"
    repo = SqliteItemRepository(db_path=db_file, seed=True)
    client = TestClient(create_app(repository=repo))

    status_resp = client.get("/api/v1/status")
    assert status_resp.status_code == 200
    assert status_resp.json()["data"]["storage_backend"] == "sqlite"
    assert status_resp.json()["data"]["item_count"] == 3


def test_cors_preflight_allows_configured_origin() -> None:
    client = TestClient(
        create_app(
            repository=InMemoryItemRepository(seed=False),
            cors_origins=["http://localhost:3000"],
        )
    )
    response = client.options(
        "/api/v1/status",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_root_switches_between_json_envelope_and_static_export(tmp_path: Path) -> None:
    missing_static = tmp_path / "nonexistent_static"
    api_only_client = TestClient(
        create_app(repository=InMemoryItemRepository(seed=False), static_dir=missing_static)
    )
    root_json = api_only_client.get("/")
    assert root_json.status_code == 200
    assert root_json.json()["data"]["health"] == "/healthz"

    built_static = tmp_path / "static_out"
    built_static.mkdir()
    (built_static / "index.html").write_text(
        "<!doctype html><html><body><h1>{{APP_NAME}} UI</h1></body></html>",
        encoding="utf-8",
    )
    fullstack_client = TestClient(
        create_app(repository=InMemoryItemRepository(seed=False), static_dir=built_static)
    )
    root_html = fullstack_client.get("/")
    assert root_html.status_code == 200
    assert "{{APP_NAME}} UI" in root_html.text

    health_resp = fullstack_client.get("/healthz")
    assert health_resp.status_code == 200
    assert health_resp.json()["data"] == {"status": "ok"}
