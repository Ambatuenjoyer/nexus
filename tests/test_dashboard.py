import json
import sqlite3
import tempfile
import threading
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server.server import DREAMVIEW_ROUTE, server, token_hash


class DreamViewTest(unittest.TestCase):
    def test_only_operator_controls_the_configured_switch(self):
        state = "off"

        def home_assistant(url, token, path, body=None):
            nonlocal state
            self.assertEqual(token, "test-only-ha-token")
            if body is not None:
                self.assertEqual(body, {"entity_id": "switch.dreamview"})
                state = path.rsplit("_", 1)[-1]
            else:
                self.assertEqual(path, "/api/states/switch.dreamview")
            return {"state": state}

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = root / "nexus.sqlite3"
            with server(("127.0.0.1", 0), database, "test-only-setup") as service:
                with closing(sqlite3.connect(database)) as db, db:
                    for account, name in enumerate(("operator", "guest"), 1):
                        db.execute("INSERT INTO accounts VALUES (?, ?, ?, ?)", (account, name, b"", b""))
                        db.execute("INSERT INTO login_tokens VALUES (?, ?, ?)",
                                   (token_hash(name.encode()), account, int(time.time()) + 600))
                (root / "dashboard.json").write_text(json.dumps({
                    "operator": "operator", "homeAssistantUrl": "http://127.0.0.1:8123",
                    "dreamview": "switch.dreamview",
                }))
                (root / "home-assistant.token").write_text("test-only-ha-token")
                thread = threading.Thread(target=service.serve_forever)
                thread.start()

                def request(token, method="GET", body=None):
                    target = f"http://127.0.0.1:{service.server_port}{DREAMVIEW_ROUTE}"
                    payload = None if body is None else json.dumps(body).encode()
                    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
                    try:
                        with urlopen(Request(target, payload, headers, method=method), timeout=3) as reply:
                            return reply.status, json.load(reply)
                    except HTTPError as error:
                        with error:
                            return error.code, json.load(error)

                try:
                    with patch("server.server.home_assistant_request", side_effect=home_assistant) as api:
                        self.assertEqual(request("invalid")[0], 401)
                        self.assertEqual(request("guest", "POST", {"state": "on"})[0], 403)
                        api.assert_not_called()
                        self.assertEqual(request("operator"), (200, {"state": "off"}))
                        self.assertEqual(request("operator", "POST", {"state": "toggle"})[0], 400)
                        self.assertEqual(request("operator", "POST", {"state": "on", "entity_id": "switch.other"}),
                                         (200, {"state": "on"}))
                        self.assertEqual(request("operator", "POST", {"state": "off"}), (200, {"state": "off"}))
                finally:
                    service.shutdown()
                    thread.join()
