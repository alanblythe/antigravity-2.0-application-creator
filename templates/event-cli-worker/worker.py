from typing import Any

def process_event(event: dict[str, Any]) -> bool:
    """Idempotent event handler for {{APP_NAME}}."""
    _ = event.get("id")
    return True
