CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
