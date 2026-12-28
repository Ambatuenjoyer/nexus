"""Watches Steam playtime and achievements, so play counts while every PC with Nexus is off."""
import json
import os
import re
import sqlite3
import threading
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo

API = "https://api.steampowered.com/"
STORE = "https://store.steampowered.com/api/appdetails"
KEY_FILE = "steam-web-api.key"
CHECK_EVERY = 3 * 60 * 60
RETRY_AFTER = 30 * 60
FACTS_EVERY = 90 * 24 * 60 * 60

SCHEMA = """
CREATE TABLE IF NOT EXISTS steam_accounts (
    account INTEGER PRIMARY KEY, steam_id TEXT UNIQUE, enabled INTEGER NOT NULL DEFAULT 1,
    timezone TEXT NOT NULL DEFAULT 'UTC', baseline INTEGER, last_success INTEGER,
    last_attempt INTEGER, error TEXT, person TEXT
);
CREATE TABLE IF NOT EXISTS steam_games (
    account INTEGER NOT NULL, app INTEGER NOT NULL, name TEXT NOT NULL, minutes INTEGER NOT NULL,
    last_played INTEGER NOT NULL, achievements_checked INTEGER NOT NULL DEFAULT 0,
    unlocked INTEGER, achievements INTEGER, PRIMARY KEY (account, app)
);
CREATE TABLE IF NOT EXISTS steam_days (
    account INTEGER NOT NULL, day TEXT NOT NULL, app INTEGER NOT NULL, minutes INTEGER NOT NULL,
    PRIMARY KEY (account, day, app)
);
CREATE TABLE IF NOT EXISTS steam_unlocks (
    account INTEGER NOT NULL, app INTEGER NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL,
    unlocked INTEGER NOT NULL, PRIMARY KEY (account, app, key)
);
CREATE TABLE IF NOT EXISTS game_facts (
    app INTEGER PRIMARY KEY, checked INTEGER NOT NULL, found INTEGER NOT NULL, genres TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profile_dismissed (
    account INTEGER NOT NULL, app INTEGER NOT NULL, PRIMARY KEY (account, app)
);
"""


class SteamError(Exception):
    """Its text is shown to the user, so it never holds an address or the key."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(url, key=None):
    headers = {"Accept": "application/json", "User-Agent": "Nexus"}
    if key:
        headers["x-webapi-key"] = key
    with build_opener(NoRedirect()).open(Request(url, headers=headers), timeout=20) as reply:
        return json.loads(reply.read(8 * 1024 * 1024))


def read_key(database):
    """The key comes from the container's settings, or from a file beside the database."""
    try:
        key = os.environ.get("STEAM_WEB_API_KEY", "").strip() or Path(database).with_name(KEY_FILE).read_text().strip()
    except (OSError, UnicodeDecodeError):
        return None
    return key if re.fullmatch(r"[0-9a-fA-F]{32}", key) else None


def zone(name):
    try:
        return ZoneInfo(name)
    except (KeyError, ValueError, OSError):
        return timezone.utc


def local_day(seconds, name):
    return datetime.fromtimestamp(seconds, zone(name)).strftime("%Y-%m-%d")


def record_library(db, account, games, now):
    """Turns Steam's running totals into minutes per day. The first look only sets the starting point."""
    baseline, last, tz = db.execute(
        "SELECT baseline, last_success, timezone FROM steam_accounts WHERE account=?", (account,)).fetchone()
    known = dict(db.execute("SELECT app, minutes FROM steam_games WHERE account=?", (account,)))
    for game in games:
        app, name = game["appid"], str(game.get("name") or f"Steam app {game['appid']}")[:256]
        minutes = max(0, int(game.get("playtime_forever") or 0))
        played = max(0, int(game.get("rtime_last_played") or 0))
        if baseline:
            gained = max(0, minutes - known.get(app, 0))
            # A title that was hidden or shared before can appear with years of playtime.
            if app not in known and gained > (now - last) / 60 + 5:
                gained = 0
            if gained:
                # Steam says when the game was last open, so play from before midnight lands on that day.
                day = local_day(played if last <= played <= now else now, tz)
                db.execute(
                    """INSERT INTO steam_days VALUES (?, ?, ?, ?)
                       ON CONFLICT(account, day, app) DO UPDATE SET minutes = minutes + excluded.minutes""",
                    (account, day, app, gained))
        # New playtime makes the stored achievements out of date.
        db.execute(
            """INSERT INTO steam_games (account, app, name, minutes, last_played) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(account, app) DO UPDATE SET name = excluded.name, last_played = excluded.last_played,
                   achievements_checked = CASE WHEN excluded.minutes != minutes THEN 0 ELSE achievements_checked END,
                   minutes = excluded.minutes""",
            (account, app, name, minutes, played))
    db.execute(
        """UPDATE steam_accounts SET baseline = COALESCE(baseline, ?), last_success = ?, error = NULL
           WHERE account = ?""", (now, now, account))


class SteamTracker:
    def __init__(self, database, fetch=fetch, clock=time.time, pause=1.5):
        self.database, self.fetch, self.clock, self.pause = str(database), fetch, clock, pause
        self.wake, self.stopped = threading.Event(), False
        self.facts_after = self.achievements_after = 0

    def connect(self):
        return closing(sqlite3.connect(self.database, timeout=30))

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()

    def stop(self):
        self.stopped = True
        self.wake.set()

    def run(self):
        while not self.stopped:
            self.wake.clear()
            try:
                self.tick()
            except Exception as error:  # Tracking must never end the backup service.
                print("Steam tracking:", type(error).__name__, flush=True)
            self.wake.wait(60)

    def tick(self):
        now = int(self.clock())
        key = read_key(self.database)
        with self.connect() as db:
            accounts = db.execute(
                "SELECT account, steam_id, last_success, last_attempt, error FROM steam_accounts "
                "WHERE enabled=1 AND steam_id IS NOT NULL").fetchall()
        if key:
            for account, steam_id, success, attempt, error in accounts:
                wait = RETRY_AFTER if error else CHECK_EVERY
                if attempt and 0 <= now - attempt < wait:
                    continue
                self.check(account, steam_id, key, now)
            for account, steam_id, *_ in accounts:
                self.achievements(account, steam_id, key)
        if accounts:
            self.facts()

    def ask(self, method, key, **query):
        try:
            return self.fetch(API + method + "/?" + urlencode(query), key)
        except HTTPError as error:
            with error:
                if error.code in (401, 403):
                    raise SteamError("Steam refused the Web API key. Check the key on your server.") from None
                if error.code == 429:
                    raise SteamError("Steam asked for fewer requests. The next check is in half an hour.") from None
                raise SteamError(f"Steam answered with an error ({error.code}).") from None
        except (URLError, OSError, ValueError):
            raise SteamError("Your server could not reach Steam.") from None

    def check(self, account, steam_id, key, now):
        try:
            reply = self.ask("IPlayerService/GetOwnedGames/v1", key,
                             steamid=steam_id, include_appinfo=1, include_played_free_games=1)
            games = reply.get("response", {}).get("games")
            if not isinstance(games, list) or not all(type(game.get("appid")) is int for game in games):
                raise SteamError("Steam did not share your games. Set Game details to Public in Steam's privacy settings.")
            person = self.person(steam_id, key)
        except (SteamError, AttributeError) as error:
            text = str(error) if isinstance(error, SteamError) else "Steam sent an unexpected answer."
            with self.connect() as db, db:
                db.execute("UPDATE steam_accounts SET last_attempt=?, error=? WHERE account=? AND steam_id=?",
                           (now, text, account, steam_id))
            return
        with self.connect() as db, db:
            db.execute("BEGIN IMMEDIATE")
            # The account may have been switched or stopped while Steam answered.
            if not db.execute("SELECT 1 FROM steam_accounts WHERE account=? AND steam_id=? AND enabled=1",
                              (account, steam_id)).fetchone():
                return
            record_library(db, account, games, now)
            db.execute("UPDATE steam_accounts SET last_attempt=?, person=COALESCE(?, person) WHERE account=?",
                       (now, json.dumps(person) if person else None, account))

    def person(self, steam_id, key):
        """Name, picture and level are extras, so failing to read them does not fail the check."""
        try:
            player = self.ask("ISteamUser/GetPlayerSummaries/v2", key, steamids=steam_id)["response"]["players"][0]
            level = self.ask("IPlayerService/GetSteamLevel/v1", key, steamid=steam_id)["response"].get("player_level")
        except (SteamError, KeyError, IndexError, TypeError, AttributeError):
            return None
        avatar = str(player.get("avatarfull") or "")
        return {
            "name": str(player.get("personaname") or "")[:128],
            "avatar": avatar if re.fullmatch(r"https://avatars\.[a-z.]*steamstatic\.com/[0-9a-f_]+\.jpg", avatar) else None,
            "since": player["timecreated"] if type(player.get("timecreated")) is int else None,
            "level": level if type(level) is int else None,
        }

    def achievements(self, account, steam_id, key, limit=15):
        if self.clock() < self.achievements_after:
            return
        with self.connect() as db:
            due = db.execute(
                "SELECT app FROM steam_games WHERE account=? AND minutes>0 AND achievements_checked=0 "
                "ORDER BY last_played DESC LIMIT ?", (account, limit)).fetchall()
        for app, in due:
            if self.stopped:
                return
            try:
                stats = self.fetch(API + "ISteamUserStats/GetPlayerAchievements/v1/?" + urlencode(
                    {"steamid": steam_id, "appid": app, "l": "english"}), key)["playerstats"]
                rows = stats.get("achievements") or []
                rows = [(account, app, str(row["apiname"])[:256], str(row.get("name") or row["apiname"])[:256],
                         int(row.get("unlocktime") or 0), row.get("achieved") == 1) for row in rows]
            except HTTPError as error:
                error.close()
                if error.code in (401, 403, 429):
                    self.achievements_after = self.clock() + RETRY_AFTER
                    return
                # Steam answers 400 for games without achievements. After other errors, keep what is known.
                rows = [] if error.code == 400 else None
            except (URLError, OSError, ValueError):
                self.achievements_after = self.clock() + RETRY_AFTER
                return
            except (KeyError, TypeError, AttributeError):
                rows = []
            if rows is None:
                with self.connect() as db, db:
                    db.execute("UPDATE steam_games SET achievements_checked=? WHERE account=? AND app=?",
                               (int(self.clock()), account, app))
                time.sleep(self.pause)
                continue
            with self.connect() as db, db:
                db.executemany("INSERT OR REPLACE INTO steam_unlocks VALUES (?, ?, ?, ?, ?)",
                               [row[:5] for row in rows if row[5]])
                db.execute("UPDATE steam_games SET achievements_checked=?, unlocked=?, achievements=? "
                           "WHERE account=? AND app=?",
                           (int(self.clock()), sum(row[5] for row in rows), len(rows), account, app))
            time.sleep(self.pause)

    def facts(self, limit=10):
        """Genres come from Steam's store, played games first. The store allows few requests, so this is slow on purpose."""
        now = int(self.clock())
        if now < self.facts_after:
            return
        with self.connect() as db:
            due = db.execute(
                """SELECT app FROM steam_games LEFT JOIN game_facts USING (app)
                   WHERE checked IS NULL OR checked < ?
                   GROUP BY app ORDER BY checked IS NOT NULL, MAX(minutes) DESC LIMIT ?""",
                (now - FACTS_EVERY, limit)).fetchall()
        for app, in due:
            if self.stopped:
                return
            try:
                reply = self.fetch(STORE + "?" + urlencode({"appids": app, "l": "english"}))
                entry = reply[str(app)]
                genres = [str(genre["description"])[:64] for genre in entry["data"].get("genres", [])] if entry.get("success") else []
                found = bool(entry.get("success"))
            except HTTPError as error:
                error.close()
                self.facts_after = now + RETRY_AFTER
                return
            except (URLError, OSError, ValueError):
                self.facts_after = now + RETRY_AFTER
                return
            except (KeyError, TypeError, AttributeError):
                genres, found = [], False
            with self.connect() as db, db:
                db.execute("INSERT OR REPLACE INTO game_facts VALUES (?, ?, ?, ?)",
                           (app, now, int(found), json.dumps(genres[:12])))
            time.sleep(self.pause)
