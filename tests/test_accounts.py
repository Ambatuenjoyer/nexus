import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server.server import SIGN_IN_ATTEMPTS, server
from server.steam_tracker import KEY_FILE, read_key

SETUP = "s" * 40
DEVICE = "254ca210-5087-47a2-abcf-930273f2519f"


class AccountsTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.service = server(("127.0.0.1", 0), self.folder / "nexus.sqlite3", SETUP)
        thread = threading.Thread(target=self.service.serve_forever)
        thread.start()
        self.addCleanup(self.service.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.service.shutdown)

    def post(self, action, username, password="a long test password", **more):
        body = json.dumps({"username": username, "password": password, **more}).encode()
        address = f"http://127.0.0.1:{self.service.server_port}/v1/auth/{action}"
        try:
            with urlopen(Request(address, body, {"Content-Type": "application/json"}), timeout=30) as reply:
                return reply.status
        except HTTPError as error:
            error.close()
            return error.code

    def test_only_the_first_account_is_open(self):
        self.assertEqual(self.post("register", "owner", device=DEVICE), 403)
        results = []
        threads = [threading.Thread(target=lambda name=name: results.append(self.post("register", name)))
                   for name in ("one", "two", "three")]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(results), [201, 403, 403])
        self.assertEqual(self.post("register", "later", setupToken="x" * 40), 403)
        self.assertEqual(self.post("register", "later", setupToken=SETUP), 201)
        self.service.password_signup = True
        self.assertEqual(self.post("register", "guest"), 201)

    def test_guessing_is_stopped_for_that_account_only(self):
        self.service.password_signup = True
        self.assertEqual(self.post("register", "owner"), 201)
        self.assertEqual(self.post("register", "guest"), 201)
        for _ in range(SIGN_IN_ATTEMPTS - 1):
            self.assertEqual(self.post("login", "owner", "wrong"), 401)
        self.assertEqual(self.post("login", "owner"), 200)
        for _ in range(SIGN_IN_ATTEMPTS):
            self.assertEqual(self.post("login", "owner", "wrong"), 401)
        self.assertEqual(self.post("login", "owner"), 429)
        self.assertEqual(self.post("login", "guest"), 200)

    def test_steam_key_from_settings_or_file(self):
        database = self.folder / "nexus.sqlite3"
        with patch.dict("os.environ", {"STEAM_WEB_API_KEY": ""}):
            self.assertIsNone(read_key(database))
            (self.folder / KEY_FILE).write_text("a" * 32)
            self.assertEqual(read_key(database), "a" * 32)
        with patch.dict("os.environ", {"STEAM_WEB_API_KEY": "b" * 32}):
            self.assertEqual(read_key(database), "b" * 32)
