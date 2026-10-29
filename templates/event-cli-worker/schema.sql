CREATE TABLE IF NOT EXISTS processed_events (
    event_id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    processed_at TEXT NOT NULL
);
