"""Repository interfaces and Prototype Mode adapters for {{APP_NAME}}."""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
SCHEMA_PATH = BASE_DIR / "schema.sql"
SEEDS_PATH = BASE_DIR / "seeds.json"


class ItemCreate(BaseModel):
    """Payload for creating a workspace item."""

    title: str = Field(..., min_length=1, max_length=160)
    category: str = Field(default="general", min_length=1, max_length=64)
    completed: bool = False


class ItemUpdate(BaseModel):
    """Payload for partially updating an item."""

    title: str | None = Field(default=None, min_length=1, max_length=160)
    category: str | None = Field(default=None, min_length=1, max_length=64)
    completed: bool | None = None


class Item(BaseModel):
    """Persisted workspace item model."""

    id: str
    title: str
    category: str = "general"
    completed: bool = False
    created_at: str


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _load_seed_items() -> list[Item]:
    if not SEEDS_PATH.is_file():
        return []
    raw_items = json.loads(SEEDS_PATH.read_text(encoding="utf-8"))
    return [Item.model_validate(entry) for entry in raw_items]


class ItemRepository(Protocol):
    """Storage adapter contract enabling zero-friction Prototype -> Cloud SQL/Spanner swaps."""

    @property
    def backend_name(self) -> str: ...

    def list_items(self) -> list[Item]: ...

    def get_item(self, item_id: str) -> Item | None: ...

    def create_item(self, payload: ItemCreate) -> Item: ...

    def update_item(self, item_id: str, payload: ItemUpdate) -> Item | None: ...

    def delete_item(self, item_id: str) -> bool: ...

    def count(self) -> int: ...


class InMemoryItemRepository:
    """Thread-safe in-memory repository used by default when PROTOTYPE_MODE=true."""

    def __init__(self, seed: bool = True) -> None:
        self._lock = threading.Lock()
        initial = _load_seed_items() if seed else []
        self._items: dict[str, Item] = {item.id: item for item in initial}

    @property
    def backend_name(self) -> str:
        return "in_memory"

    def list_items(self) -> list[Item]:
        with self._lock:
            return list(self._items.values())

    def get_item(self, item_id: str) -> Item | None:
        with self._lock:
            return self._items.get(item_id)

    def create_item(self, payload: ItemCreate) -> Item:
        item = Item(
            id=f"item-{uuid.uuid4().hex[:8]}",
            title=payload.title.strip(),
            category=payload.category.strip(),
            completed=payload.completed,
            created_at=_utc_now_iso(),
        )
        with self._lock:
            self._items[item.id] = item
        return item

    def update_item(self, item_id: str, payload: ItemUpdate) -> Item | None:
        with self._lock:
            existing = self._items.get(item_id)
            if existing is None:
                return None
            updated = existing.model_copy(
                update={
                    "title": payload.title.strip() if payload.title is not None else existing.title,
                    "category": (
                        payload.category.strip()
                        if payload.category is not None
                        else existing.category
                    ),
                    "completed": (
                        payload.completed
                        if payload.completed is not None
                        else existing.completed
                    ),
                }
            )
            self._items[item_id] = updated
            return updated

    def delete_item(self, item_id: str) -> bool:
        with self._lock:
            return self._items.pop(item_id, None) is not None

    def count(self) -> int:
        with self._lock:
            return len(self._items)


class SqliteItemRepository:
    """Local SQLite repository adapter when SQLITE_DB_PATH is configured."""

    def __init__(self, db_path: str | Path, seed: bool = True) -> None:
        self._db_path = str(db_path)
        self._lock = threading.Lock()
        self._init_schema(seed=seed)

    @property
    def backend_name(self) -> str:
        return "sqlite"

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self, seed: bool) -> None:
        ddl = SCHEMA_PATH.read_text(encoding="utf-8")
        with self._lock, self._connect() as conn:
            conn.executescript(ddl)
            if seed:
                cur = conn.execute("SELECT COUNT(*) AS cnt FROM items")
                if int(cur.fetchone()["cnt"]) == 0:
                    for item in _load_seed_items():
                        conn.execute(
                            "INSERT INTO items (id, title, category, completed, created_at) "
                            "VALUES (?, ?, ?, ?, ?)",
                            (
                                item.id,
                                item.title,
                                item.category,
                                int(item.completed),
                                item.created_at,
                            ),
                        )

    @staticmethod
    def _row_to_item(row: sqlite3.Row) -> Item:
        return Item(
            id=str(row["id"]),
            title=str(row["title"]),
            category=str(row["category"]),
            completed=bool(row["completed"]),
            created_at=str(row["created_at"]),
        )

    def list_items(self) -> list[Item]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, category, completed, created_at FROM items ORDER BY created_at ASC"
            ).fetchall()
            return [self._row_to_item(row) for row in rows]

    def get_item(self, item_id: str) -> Item | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT id, title, category, completed, created_at FROM items WHERE id = ?",
                (item_id,),
            ).fetchone()
            return self._row_to_item(row) if row is not None else None

    def create_item(self, payload: ItemCreate) -> Item:
        item = Item(
            id=f"item-{uuid.uuid4().hex[:8]}",
            title=payload.title.strip(),
            category=payload.category.strip(),
            completed=payload.completed,
            created_at=_utc_now_iso(),
        )
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO items (id, title, category, completed, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (item.id, item.title, item.category, int(item.completed), item.created_at),
            )
        return item

    def update_item(self, item_id: str, payload: ItemUpdate) -> Item | None:
        existing = self.get_item(item_id)
        if existing is None:
            return None
        updated = existing.model_copy(
            update={
                "title": payload.title.strip() if payload.title is not None else existing.title,
                "category": (
                    payload.category.strip()
                    if payload.category is not None
                    else existing.category
                ),
                "completed": (
                    payload.completed if payload.completed is not None else existing.completed
                ),
            }
        )
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE items SET title = ?, category = ?, completed = ? WHERE id = ?",
                (updated.title, updated.category, int(updated.completed), item_id),
            )
        return updated

    def delete_item(self, item_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM items WHERE id = ?", (item_id,))
            return cur.rowcount > 0

    def count(self) -> int:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM items").fetchone()
            return int(row["cnt"]) if row is not None else 0
