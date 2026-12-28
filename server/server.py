import hashlib
import base64
import binascii
import hmac
import json
import os
import re
import secrets
import shutil
import signal
import sqlite3
import sys
import threading
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
if __package__:
    from .server_status import STATUS_ROUTE, load_server_status
    from .home_assistant import HA_ROUTE, dashboard_action, dashboard_entities
    from .gaming_profile import PROFILE_ROUTE, build_profile, update_settings
    from .steam_tracker import SCHEMA, SteamTracker
else:
    from server_status import STATUS_ROUTE, load_server_status
    from home_assistant import HA_ROUTE, dashboard_action, dashboard_entities
    from gaming_profile import PROFILE_ROUTE, build_profile, update_settings
    from steam_tracker import SCHEMA, SteamTracker


UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
CLIENT = re.compile(rf"/v1/clients/({UUID})/(activity|device)")
AUTH_ROUTES = ("/v1/auth/register", "/v1/auth/login", "/v1/auth/setup-check")
DREAMVIEW_ROUTE = "/v1/server/dreamview"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def home_assistant_request(url, token, path, body=None):
    request = Request(url + path, headers={"Authorization": "Bearer " + token})
    if body is not None:
        request.add_header("Content-Type", "application/json")
        request.data = json.dumps(body).encode()
    with build_opener(NoRedirect()).open(request, timeout=5) as response:
        return json.load(response)
MAX_BODY = 8 * 1024 * 1024
MAX_FILE = 32 * 1024 * 1024
MAX_FILE_BODY = MAX_FILE * 4 // 3 + 64 * 1024  # Files arrive as Base64 inside JSON.
SAVE_VERSIONS = 10
LAUNCHER_ORIGIN = "https://launcher.nexus.example"
TOKEN_LIFETIME = 30 * 24 * 60 * 60
SIGN_IN_ATTEMPTS = 10
SIGN_IN_WINDOW = 15 * 60
# Hashing a password is slow on purpose, so a flood of sign-ins must not take every processor core.
HASHING = threading.BoundedSemaphore(2)


def password_hash(password, salt):
    with HASHING:
        return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8", errors="surrogatepass"), salt, 600_000)


def token_hash(token):
    return hashlib.sha256(token).digest()


def inventory_json(inventory):
    if not isinstance(inventory, list) or len(inventory) > 4000:
        raise ValueError("Invalid device inventory")
    for game in inventory:
        if (not isinstance(game, dict) or game.keys() - {"id", "name", "lastPlayed"}
                or not isinstance(game.get("id"), str)
                or not re.fullmatch(r"[a-zA-Z0-9_.:@ -]{1,256}", game["id"])
                or not isinstance(game.get("name"), str) or not 1 <= len(game["name"]) <= 256):
            raise ValueError("Invalid device game")
        played = game.get("lastPlayed")
        if played is not None and (type(played) is not int or not 0 <= played <= 2**53 - 1):
            raise ValueError("Invalid last-played timestamp")
    return json.dumps(inventory)


def library_patch(current, patch):
    if not isinstance(patch, dict) or patch.keys() - {"games", "collections"}:
        raise ValueError("Invalid library patch")
    games = patch.get("games", {})
    collections = patch.get("collections", {})
    if not isinstance(games, dict) or not isinstance(collections, dict):
        raise ValueError("Invalid library patch")
    for key, fields in games.items():
        if (not re.fullmatch(r"[a-zA-Z0-9_.:@ -]{1,256}", key)
                or not isinstance(fields, dict)
                or fields.keys() - {"fav", "note", "status", "rating"}):
            raise ValueError("Invalid game library entry")
        entry = current["games"].get(key, {}).copy()
        for field, value in fields.items():
            if value is None:
                entry.pop(field, None)
            elif ((field == "fav" and type(value) is bool)
                  or (field in ("note", "status") and isinstance(value, str) and len(value) <= 1200)
                  or (field == "rating" and type(value) in (int, float) and 0 <= value <= 100)):
                entry[field] = value
            else:
                raise ValueError("Invalid game library field")
        if entry:
            current["games"][key] = entry
        else:
            current["games"].pop(key, None)
    for name, value in collections.items():
        if not name.strip() or len(name) > 120 or any(ord(char) < 32 for char in name):
            raise ValueError("Invalid collection name")
        if value is None:
            current["collections"].pop(name, None)
        elif isinstance(value, dict) and len(json.dumps(value, allow_nan=False)) <= 65536:
            current["collections"][name] = value
        else:
            raise ValueError("Invalid collection")
    return current


def session_rows(device, data):
    sessions = data.get("sessions") if isinstance(data, dict) else None
    if not isinstance(sessions, list) or len(sessions) > 5000:
        raise ValueError("Expected up to 5000 sessions")
    for session in sessions:
        if not isinstance(session, dict):
            raise ValueError("Invalid session")
        game = session.get("id")
        start = session.get("start")
        elapsed = session.get("elapsed")
        if not ((isinstance(game, str) and 0 < len(game) <= 1024)
                or (type(game) is int and 0 <= game <= 2**53 - 1)):
            raise ValueError("Invalid game ID")
        if ":" in device and isinstance(game, str) and ("/" in game or "\\" in game):
            raise ValueError("Expected a path-free game ID")
        if type(start) is not int or not 0 <= start <= 2**53 - 1:
            raise ValueError("Invalid recording start")
        if type(elapsed) not in (int, float) or not 0 <= elapsed <= 2**53 - 1:
            raise ValueError("Invalid recording duration")
        yield (device, json.dumps(game), start, elapsed,
               int(session.get("done") is True), json.dumps(session, allow_nan=False))


class ActivityHandler(BaseHTTPRequestHandler):
    timeout = 15

    def cors(self):
        if self.headers.get("Origin") == LAUNCHER_ORIGIN:
            self.send_header("Access-Control-Allow-Origin", LAUNCHER_ORIGIN)
        self.send_header("Vary", "Origin")

    def reply(self, status, value):
        body = json.dumps(value).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.cors()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        known = CLIENT.fullmatch(self.path) or re.fullmatch(r"/v1/files(?:/[0-9a-f]{32})?",self.path) or self.path in (*AUTH_ROUTES, "/v1/devices", "/v1/library", DREAMVIEW_ROUTE, STATUS_ROUTE, HA_ROUTE, PROFILE_ROUTE)
        if not known or self.headers.get("Origin") != LAUNCHER_ORIGIN:
            self.reply(403, {"error": "Origin or path forbidden"})
            return
        self.send_response(204)
        self.cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.end_headers()

    def body(self, maximum=MAX_BODY):
        if self.headers.get_content_type() != "application/json":
            self.reply(415, {"error": "Expected application/json"})
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= maximum:
                self.reply(413, {"error": "Request body is too large or empty"})
                return None
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("Expected object")
            return data
        except (ValueError, RecursionError, TimeoutError):
            self.reply(400, {"error": "Invalid JSON request"})
            return None

    def account(self, db, legacy=False):
        header = self.headers.get("Authorization", "").encode("utf-8")
        if legacy and hmac.compare_digest(header, self.server.authorization):
            return 0
        if header.startswith(b"Bearer ") and len(header) <= 135:
            row = db.execute(
                "SELECT account FROM login_tokens WHERE digest = ? AND expires > ?",
                (token_hash(header[7:]), int(time.time())),
            ).fetchone()
            if row:
                return row[0]
        self.reply(401, {"error": "Authentication required"})
        return None

    def device(self, db, device, legacy=True):
        account = self.account(db, legacy)
        if account is None:
            return None
        if account:
            return f"{account}:{device}"
        if db.execute("SELECT 1 FROM claimed_devices WHERE device = ?", (device,)).fetchone():
            self.reply(403, {"error": "This device now requires account authentication"})
            return None
        return device

    def do_POST(self):
        if self.path == HA_ROUTE:
            self.home_assistant(change=True)
            return
        if self.path == DREAMVIEW_ROUTE:
            self.dreamview(change=True)
            return
        if self.path == "/v1/files":
            self.game_files(upload=True)
            return
        if self.path not in AUTH_ROUTES:
            self.reply(404, {"error": "Not found"})
            return
        data = self.body(4096)
        if data is None:
            return
        if self.path == AUTH_ROUTES[2]:
            if self.valid_setup_token(data.get("setupToken")):
                self.reply(200, {"ok": True})
            else:
                self.reply(403, {"error": "Invalid setup token"})
            return
        username, password = data.get("username"), data.get("password")
        registering = self.path == AUTH_ROUTES[0]
        if (not isinstance(username, str) or not re.fullmatch(r"[a-zA-Z0-9._-]{3,48}", username)
                or not isinstance(password, str) or not 1 <= len(password) <= 256
                or (registering and len(password) < 12)):
            self.reply(400, {"error": "Use a 3–48 character username and a password of at least 12 characters"})
            return
        username = username.lower()
        if not registering and not self.server.may_sign_in(self.client_address[0], username):
            self.reply(429, {"error": "Too many attempts. Try again in 15 minutes"})
            return
        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                if registering:
                    account = self.register(db, username, password, data)
                    if account is None:
                        return
                else:
                    row = db.execute("SELECT id, salt, password FROM accounts WHERE username = ?", (username,)).fetchone()
                    digest = password_hash(password, row[1] if row else b"\x00" * 16)
                    if not row or not hmac.compare_digest(digest, row[2]):
                        self.reply(401, {"error": "Invalid username or password"})
                        return
                    account = row[0]
                    self.server.attempts.pop((self.client_address[0], username), None)
                token = secrets.token_urlsafe(32)
                now = int(time.time())
                db.execute("DELETE FROM login_tokens WHERE expires <= ?", (now,))
                db.execute(
                    "INSERT INTO login_tokens VALUES (?, ?, ?)",
                    (token_hash(token.encode()), account, now + TOKEN_LIFETIME),
                )
        except sqlite3.IntegrityError:
            self.reply(409, {"error": "Username or legacy device is already registered"})
            return
        except sqlite3.Error:
            self.reply(503, {"error": "Storage temporarily unavailable"})
            return
        self.reply(201 if registering else 200, {"token": token, "username": username})

    def valid_setup_token(self, setup):
        return (isinstance(setup, str) and re.fullmatch(r"[A-Za-z0-9_-]{32,128}", setup)
                and hmac.compare_digest(("Bearer " + setup).encode(), self.server.authorization))

    def register(self, db, username, password, data):
        authorized_setup=self.valid_setup_token(data.get("setupToken"))
        device = data.get("device")
        db.execute("BEGIN IMMEDIATE")
        # Whoever sets up an empty server creates its first account. After that, sign-up is closed unless it was opened.
        open_signup = self.server.password_signup or not db.execute("SELECT 1 FROM accounts").fetchone()
        if not authorized_setup and (not open_signup or device is not None):
            self.reply(403, {"error": "Account registration is disabled or requires migration authorization"})
            return None
        if device is not None and (not isinstance(device, str) or not re.fullmatch(UUID, device)):
            self.reply(400, {"error": "Invalid legacy device ID"})
            return None
        salt = secrets.token_bytes(16)
        account = db.execute(
            "INSERT INTO accounts (username, salt, password) VALUES (?, ?, ?)",
            (username, salt, password_hash(password, salt)),
        ).lastrowid
        if device:
            scoped = f"{account}:{device}"
            db.execute("INSERT INTO claimed_devices VALUES (?)", (device,))
            db.execute("UPDATE sessions SET device = ? WHERE device = ?", (scoped, device))
            db.execute("INSERT INTO devices VALUES (?, '')", (scoped,))
        return account

    def dreamview(self, change=False):
        try:
            with closing(sqlite3.connect(self.server.database)) as db:
                account = self.account(db)
                if account is None:
                    return
                username, = db.execute("SELECT username FROM accounts WHERE id = ?", (account,)).fetchone()
            config = json.loads(Path(self.server.database).with_name("dashboard.json").read_text())
            if username != config["operator"]:
                self.reply(403, {"error": "Server controls are restricted to the configured Nexus account"})
                return
            entity = config["dreamview"]
            url = config["homeAssistantUrl"].rstrip("/")
            parsed = urlsplit(url)
            if (not re.fullmatch(r"switch\.[a-z0-9_]+", entity) or parsed.scheme not in ("http", "https")
                    or not parsed.hostname or parsed.username or parsed.query or parsed.fragment):
                raise ValueError("Invalid dashboard configuration")
            token = Path(self.server.database).with_name("home-assistant.token").read_text().strip()
            path = "/api/states/" + entity
        except (OSError, sqlite3.Error, KeyError, TypeError, ValueError, AttributeError):
            self.reply(503, {"error": "DreamView is not configured on this backend"})
            return
        if change:
            data = self.body(512)
            if data is None:
                return
            desired = data.get("state")
            if desired not in ("on", "off"):
                self.reply(400, {"error": "Expected an on or off state"})
                return
        try:
            if change:
                home_assistant_request(url, token, "/api/services/switch/turn_" + desired, {"entity_id": entity})
            state = home_assistant_request(url, token, path)["state"]
        except (OSError, ValueError, KeyError, TypeError):
            self.reply(502, {"error": "Home Assistant could not confirm the DreamView state"})
            return
        self.reply(200, {"state": state})

    def home_assistant(self, change=False):
        try:
            with closing(sqlite3.connect(self.server.database)) as db:
                account = self.account(db)
                if account is None:
                    return
                username, = db.execute("SELECT username FROM accounts WHERE id = ?", (account,)).fetchone()
            local = Path(self.server.database)
            config = json.loads(local.with_name("dashboard.json").read_text())
            if username != config["operator"]:
                self.reply(403, {"error": "Server controls are restricted to the configured Nexus account"})
                return
            url = config["homeAssistantUrl"].rstrip("/")
            parsed = urlsplit(url)
            if (parsed.scheme not in ("http", "https") or not parsed.hostname
                    or parsed.username or parsed.query or parsed.fragment):
                raise ValueError("Invalid Home Assistant URL")
            token = local.with_name("home-assistant.token").read_text().strip()
        except (OSError, sqlite3.Error, KeyError, TypeError, ValueError, AttributeError):
            self.reply(503, {"error": "Home Assistant is not configured on this backend"})
            return

        def call(path, body=None):
            return home_assistant_request(url, token, path, body)

        try:
            if change:
                data = self.body(2048)
                if data is None:
                    return
                reply = dashboard_action(config, call, data.get("id"), data.get("state"))
            else:
                reply = dashboard_entities(config, call)
        except PermissionError:
            self.reply(403, {"error": "This Home Assistant action is unavailable"})
            return
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            self.reply(502, {"error": "Home Assistant did not provide the requested status"})
            return
        self.reply(200, reply)

    def profile(self, change=False):
        try:
            data = self.body(4096) if change else None
            if change and data is None:
                return
            with closing(sqlite3.connect(self.server.database, timeout=30)) as db, db:
                account = self.account(db)
                if account is None:
                    return
                if change:
                    update_settings(db, account, data)
                username, = db.execute("SELECT username FROM accounts WHERE id = ?", (account,)).fetchone()
                result = build_profile(db, self.server.database, account, username)
        except sqlite3.IntegrityError:
            self.reply(409, {"error": "Another Nexus account already tracks this Steam profile"})
            return
        except ValueError:
            self.reply(400, {"error": "Invalid profile settings"})
            return
        except sqlite3.Error:
            self.reply(503, {"error": "Storage temporarily unavailable"})
            return
        self.reply(200, result)
        if change:
            self.server.tracker.wake.set()

    def do_GET(self):
        if self.path == PROFILE_ROUTE:
            self.profile()
            return
        if self.path == HA_ROUTE:
            self.home_assistant()
            return
        if self.path == STATUS_ROUTE:
            try:
                with closing(sqlite3.connect(self.server.database)) as db:
                    if self.account(db) is not None:
                        self.reply(200, load_server_status(self.server.database))
            except sqlite3.Error:
                self.reply(503, {"error": "Storage temporarily unavailable"})
            return
        if self.path == DREAMVIEW_ROUTE:
            self.dreamview()
            return
        if self.path == "/v1/files" or re.fullmatch(r"/v1/files/[0-9a-f]{32}", self.path):
            self.game_files()
            return
        if self.path == "/healthz":
            self.reply(200, {"ok": True})
            return
        match = CLIENT.fullmatch(self.path)
        if self.path not in ("/v1/devices", "/v1/library") and (not match or match[2] != "activity"):
            self.reply(404, {"error": "Not found"})
            return
        try:
            with closing(sqlite3.connect(self.server.database)) as db:
                if match:
                    device = self.device(db, match[1])
                    if device is None:
                        return
                    rows = db.execute(
                        "SELECT payload FROM sessions WHERE device = ? ORDER BY start DESC, game",
                        (device,),
                    )
                    result = {"sessions": [json.loads(payload) for payload, in rows]}
                else:
                    account = self.account(db)
                    if account is None:
                        return
                    if self.path == "/v1/library":
                        result = self.read_library(db, account)
                    else:
                        rows = db.execute(
                            """SELECT devices.device, devices.name, COUNT(sessions.start), inventory.payload
                               FROM devices LEFT JOIN sessions ON sessions.device = devices.device
                               LEFT JOIN inventory ON inventory.device = devices.device
                               WHERE devices.device LIKE ? GROUP BY devices.device ORDER BY devices.device""",
                            (f"{account}:%",),
                        )
                        result = {"devices": [
                            {"id": device.split(":", 1)[1], "name": name, "activity": count,
                             "inventory": json.loads(inventory) if inventory else []}
                            for device, name, count, inventory in rows
                        ]}
        except sqlite3.Error:
            self.reply(503, {"error": "Storage temporarily unavailable"})
            return
        self.reply(200, result)

    def do_PUT(self):
        if self.path == PROFILE_ROUTE:
            self.profile(change=True)
            return
        match = CLIENT.fullmatch(self.path)
        if not match:
            self.reply(404, {"error": "Not found"})
            return
        data = self.body()
        if data is None:
            return
        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                device = self.device(db, match[1], legacy=match[2] == "activity")
                if device is None:
                    return
                if match[2] == "device":
                    name = data.get("name")
                    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80 or any(ord(char) < 32 for char in name):
                        raise ValueError("Invalid device name")
                    db.execute(
                        """INSERT INTO devices VALUES (?, ?) ON CONFLICT(device) DO UPDATE SET name = excluded.name""",
                        (device, name.strip()),
                    )
                    if "inventory" in data:
                        db.execute(
                            """INSERT INTO inventory VALUES (?, ?) ON CONFLICT(device) DO UPDATE SET payload = excluded.payload""",
                            (device, inventory_json(data["inventory"])),
                        )
                    result = {"id": match[1], "name": name.strip()}
                else:
                    db.executemany(
                        """INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)
                           ON CONFLICT(device, game, start) DO UPDATE SET
                               elapsed = excluded.elapsed, done = excluded.done, payload = excluded.payload
                           WHERE excluded.done >= sessions.done AND
                               (excluded.elapsed > sessions.elapsed OR excluded.done > sessions.done)""",
                        list(session_rows(device, data)),
                    )
                    if ":" in device:
                        db.execute("INSERT OR IGNORE INTO devices VALUES (?, '')", (device,))
                    count, = db.execute("SELECT COUNT(*) FROM sessions WHERE device = ?", (device,)).fetchone()
                    result = {"sessions": count}
        except (ValueError, RecursionError):
            self.reply(400, {"error": "Invalid device or session data"})
            return
        except sqlite3.Error:
            self.reply(503, {"error": "Storage temporarily unavailable"})
            return
        self.reply(200, result)

    @staticmethod
    def read_library(db, account):
        stored = db.execute("SELECT payload FROM libraries WHERE account = ?", (account,)).fetchone()
        return json.loads(stored[0]) if stored else {"games": {}, "collections": {}}

    def game_files(self, upload=False):
        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                account = self.account(db)
                if account is None:
                    return
                if upload:
                    data = self.body(MAX_FILE_BODY)
                    if data is None:
                        return
                    kind, name, label = (data.get(key) for key in ("kind","name","game"))
                    location = data.get("folder","")
                    if not isinstance(location,str) or not re.fullmatch(r"[^\\\x00-\x1f]{0,500}",location):
                        raise ValueError()
                    if kind not in ("save","screenshot") or not isinstance(name,str) or name in (".","..") or not re.fullmatch(r"[^/\\\x00-\x1f]{1,180}",name) or not isinstance(label,str) or not 1 <= len(label) <= 120:
                        raise ValueError()
                    payload = base64.b64decode(data.get("content",""),validate=True)
                    if not 0 < len(payload) <= MAX_FILE:
                        self.reply(413,{"error":"Maximum file size is 32 MiB"})
                        return
                    if kind=="screenshot" and not payload.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")):
                        raise ValueError()
                    db.execute("BEGIN IMMEDIATE")
                    digest=hashlib.sha256(payload).hexdigest()
                    existing=db.execute("SELECT id FROM game_files WHERE account=? AND kind=? AND name=? AND game=? AND folder=? AND (digest=? OR (digest IS NULL AND payload=?))",
                                        (account,kind,name,label,location,digest,payload)).fetchone()
                    if existing:
                        if location:
                            db.execute("UPDATE game_files SET created=? WHERE id=?",(int(time.time()),existing[0]))
                            db.commit()
                        self.reply(200,{"id":existing[0]})
                        return
                    # Automatic backups name the folder. They keep a number of versions, uploads by hand stay.
                    old=[]
                    if kind=="save" and location:
                        old=db.execute("SELECT id FROM game_files WHERE account=? AND kind=? AND name=? AND game=? AND folder=? ORDER BY created DESC, rowid DESC LIMIT -1 OFFSET ?",
                                       (account,kind,name,label,location,SAVE_VERSIONS-1)).fetchall()
                        db.executemany("DELETE FROM game_files WHERE id=?",old)
                    used, = db.execute("SELECT COALESCE(SUM(COALESCE(size,length(payload))),0) FROM game_files WHERE account=?",(account,)).fetchone()
                    if used+len(payload)>self.server.file_storage:
                        db.rollback()
                        self.reply(413,{"error":"File storage quota reached"})
                        return
                    key=secrets.token_hex(16)
                    folder=Path(self.server.database).parent/"files"/str(account)/kind/key
                    folder.mkdir(parents=True,mode=0o700)
                    target=folder/name
                    try:
                        target.write_bytes(payload)
                        db.execute("INSERT INTO game_files (id,account,kind,name,game,created,payload,size,digest,folder) VALUES(?,?,?,?,?,?,?,?,?,?)",
                                   (key,account,kind,name,label,int(time.time()),b"",len(payload),digest,location))
                        db.commit()
                    except (OSError,sqlite3.Error):
                        target.unlink(missing_ok=True)
                        folder.rmdir()
                        raise
                    for gone, in old:
                        shutil.rmtree(folder.parent/gone,ignore_errors=True)
                    self.reply(201,{"id":key})
                elif self.path=="/v1/files":
                    rows=db.execute("SELECT id,kind,name,game,created,COALESCE(size,length(payload)),folder FROM game_files WHERE account=? ORDER BY created DESC",(account,))
                    self.reply(200,{"maxFile":MAX_FILE,"files":[dict(zip(("id","kind","name","game","created","size","folder"),row)) for row in rows]})
                else:
                    key=self.path.rsplit("/",1)[1]
                    row=db.execute("SELECT name,payload,size,kind FROM game_files WHERE account=? AND id=?",(account,key)).fetchone()
                    if not row:
                        self.reply(404,{"error":"File not found"})
                        return
                    payload=row[1] if row[2] is None else (Path(self.server.database).parent/"files"/str(account)/row[3]/key/row[0]).read_bytes()
                    self.reply(200,{"name":row[0],"content":base64.b64encode(payload).decode("ascii")})
        except (ValueError,TypeError,binascii.Error):
            self.reply(400,{"error":"Invalid file metadata or unsupported image"})
        except (sqlite3.Error,OSError):
            self.reply(503,{"error":"Storage temporarily unavailable"})

    def do_PATCH(self):
        if self.path != "/v1/library":
            self.reply(404, {"error": "Not found"})
            return
        data = self.body()
        if data is None:
            return
        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                account = self.account(db)
                if account is None:
                    return
                library = library_patch(self.read_library(db, account), data)
                payload = json.dumps(library, allow_nan=False)
                if len(payload) > MAX_BODY:
                    self.reply(413, {"error": "Library is too large"})
                    return
                db.execute(
                    """INSERT INTO libraries VALUES (?, ?) ON CONFLICT(account) DO UPDATE SET payload = excluded.payload""",
                    (account, payload),
                )
        except (ValueError, RecursionError):
            self.reply(400, {"error": "Invalid library data"})
            return
        except sqlite3.Error:
            self.reply(503, {"error": "Storage temporarily unavailable"})
            return
        self.reply(200, library)


class NexusServer(ThreadingHTTPServer):
    def may_sign_in(self, address, username):
        now = time.monotonic()
        with self.attempts_lock:
            for key, times in list(self.attempts.items()):
                if now - times[-1] > SIGN_IN_WINDOW:
                    del self.attempts[key]
            times = self.attempts.setdefault((address, username), [])
            times[:] = [at for at in times if now - at <= SIGN_IN_WINDOW]
            if len(times) >= SIGN_IN_ATTEMPTS:
                return False
            times.append(now)
            return True


def server(address, database, token):
    with closing(sqlite3.connect(database)) as db, db:
        db.executescript("""CREATE TABLE IF NOT EXISTS sessions (
            device TEXT NOT NULL, game TEXT NOT NULL, start INTEGER NOT NULL,
            elapsed REAL NOT NULL, done INTEGER NOT NULL, payload TEXT NOT NULL,
            PRIMARY KEY (device, game, start)
        );
        CREATE TABLE IF NOT EXISTS accounts (
            id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
            salt BLOB NOT NULL, password BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS login_tokens (
            digest BLOB PRIMARY KEY, account INTEGER NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS claimed_devices (device TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS devices (device TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS inventory (device TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS libraries (account INTEGER PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS game_files (
            id TEXT PRIMARY KEY, account INTEGER NOT NULL, kind TEXT NOT NULL,
            name TEXT NOT NULL, game TEXT NOT NULL, created INTEGER NOT NULL, payload BLOB NOT NULL
        );
        """)
        db.executescript(SCHEMA)
        columns={column[1] for column in db.execute("PRAGMA table_info(game_files)")}
        if "size" not in columns:
            db.execute("ALTER TABLE game_files ADD COLUMN size INTEGER")
        if "digest" not in columns:
            db.execute("ALTER TABLE game_files ADD COLUMN digest TEXT")
        if "folder" not in columns:
            db.execute("ALTER TABLE game_files ADD COLUMN folder TEXT NOT NULL DEFAULT ''")
    result = NexusServer(address, ActivityHandler)
    result.attempts, result.attempts_lock = {}, threading.Lock()
    result.database = database
    result.tracker = SteamTracker(database)
    result.authorization = ("Bearer " + token).encode("utf-8")
    storage = os.environ.get("NEXUS_FILE_STORAGE_MB", "")
    result.file_storage = (int(storage) if storage.isascii() and storage.isdigit() else 2048) * 1024 * 1024
    result.password_signup = os.environ.get("NEXUS_ALLOW_PASSWORD_SIGNUP") == "1"
    return result


def setup_token():
    """Only servers from before accounts existed need this token. Without a file, nothing matches it."""
    try:
        token = Path(os.environ.get("NEXUS_TOKEN_FILE", "/run/secrets/nexus-token")).read_text().strip()
    except FileNotFoundError:
        return secrets.token_urlsafe(32)
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
        raise SystemExit("Supply a 32–128 character URL-safe token file")
    return token


def leave_root(data):
    """The container starts as root only to find out who owns the data, and then runs as that user."""
    if os.getuid() != 0:
        return
    database = data / "nexus.sqlite3"
    owner = (database if database.exists() else data).stat()
    user, group = owner.st_uid, owner.st_gid
    if user == 0:
        user, group = 99, 100  # Unraid's nobody and users
        for path in (data, *data.rglob("*")):
            os.chown(path, user, group, follow_symlinks=False)
    os.setgroups([])
    os.setgid(group)
    os.setuid(user)


if __name__ == "__main__":
    data, token = Path("/data"), setup_token()
    leave_root(data)
    os.umask(0o077)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit())
    try:
        service = server(("0.0.0.0", 8080), data / "nexus.sqlite3", token)
    except sqlite3.OperationalError as error:
        raise SystemExit(f"User {os.getuid()} cannot use the data folder: {error}")
    with service:
        print(f"Nexus server is running as user {os.getuid()}", flush=True)
        service.tracker.start()
        service.serve_forever()
