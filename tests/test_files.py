import base64
import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import server as module

SLOT = "<winDocuments>/Saved Games/Hades"


class Files(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.service = module.server(("127.0.0.1", 0), self.folder / "nexus.sqlite3", "setup-token-" + "x" * 32)
        thread = threading.Thread(target=self.service.serve_forever)
        thread.start()
        self.addCleanup(self.service.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.service.shutdown)
        self.token = None
        self.token = self.call("/v1/auth/register", {"username": "owner", "password": "a long test password"})[1]["token"]

    def call(self, path, body=None):
        headers = {"Content-Type": "application/json", **({"Authorization": "Bearer " + self.token} if self.token else {})}
        request = Request(f"http://127.0.0.1:{self.service.server_port}{path}", body and json.dumps(body).encode(), headers)
        try:
            with urlopen(request, timeout=60) as reply:
                return reply.status, json.load(reply)
        except HTTPError as error:
            with error:
                return error.code, json.load(error)

    def save(self, content, name="slot.dat", **more):
        return self.call("/v1/files", {"kind": "save", "name": name, "game": "Hades", "content": base64.b64encode(content).decode(), **more})

    def stored(self):
        return [path for path in (self.folder / "files").rglob("*") if path.is_file()]

    def test_keeps_ten_versions_of_each_automatic_save(self):
        other = self.save(b"other slot", folder=SLOT + "/two")[1]["id"]
        by_hand = [self.save(b"by hand %d" % i)[1]["id"] for i in range(12)]
        automatic = [self.save(b"version %d" % i, folder=SLOT)[1]["id"] for i in range(13)]
        reply = self.call("/v1/files")[1]
        self.assertEqual(reply["maxFile"], module.MAX_FILE)
        self.assertEqual({file["id"] for file in reply["files"]}, {other, *by_hand, *automatic[3:]})
        self.assertEqual(len(self.stored()), 23)
        self.assertIn(SLOT + "/two", {file["folder"] for file in reply["files"]})
        self.assertEqual(self.call("/v1/files/" + automatic[-1])[1]["content"], base64.b64encode(b"version 12").decode())

    def test_going_back_to_an_earlier_save_keeps_it(self):
        with patch.object(module.time, "time") as clock:
            clock.return_value = 1000
            first = self.save(b"first", folder=SLOT)[1]["id"]
            for i in range(9):
                clock.return_value += 1
                self.save(b"later %d" % i, folder=SLOT)
            clock.return_value += 1
            self.assertEqual(self.save(b"first", folder=SLOT), (200, {"id": first}))
            clock.return_value += 1
            self.save(b"newest", folder=SLOT)
            self.assertIn(first, {file["id"] for file in self.call("/v1/files")[1]["files"]})

    def test_limits(self):
        self.assertEqual(self.save(bytes(module.MAX_FILE), folder=SLOT)[0], 201)
        self.assertEqual(self.save(bytes(module.MAX_FILE + 1), folder=SLOT)[0], 413)
        for folder in ("a\\b", "x" * 501, 7, "a\nb"):
            self.assertEqual(self.save(b"x", folder=folder)[0], 400)

    def test_full_storage_deletes_nothing(self):
        for i in range(10):
            self.save(b"version %d" % i, folder=SLOT)
        self.service.file_storage = 50
        self.assertEqual(self.save(b"x" * 60, folder=SLOT)[0], 413)
        self.assertEqual(len(self.call("/v1/files")[1]["files"]), 10)
        self.assertEqual(len(self.stored()), 10)


if __name__ == "__main__":
    unittest.main()
