import json
from pathlib import Path


STATUS_ROUTE = "/v1/server/status"


def load_server_status(database):
    """Read the status document written by the host-only collector."""
    snapshot = Path(database).parent / "server-status.json"
    empty = {
        "updatedAt": None,
        "unraid": None,
        "docker": {"available": False, "containers": []},
        "archive": {"available": False, "games": []},
    }
    try:
        with snapshot.open("rb") as source:
            data = source.read(1024 * 1024 + 1)
        if len(data) > 1024 * 1024:
            return empty
        report = json.loads(data)
        if isinstance(report, dict) and isinstance(report.get("updatedAt"), int):
            return {key: report.get(key, default) for key, default in empty.items()}
    except (OSError, ValueError):
        pass
    return empty
