import json
import sqlite3
import tempfile
import threading
import time
import unittest
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

from unraid.gaming_profile import PROFILE_ROUTE, build_profile, streaks, update_settings
from unraid.server import server, token_hash
from unraid.steam_tracker import CHECK_EVERY, KEY_FILE, SteamTracker

KEY = "0123456789abcdef0123456789ABCDEF"
STEAM_ID = "76561198000000001"
DEVICE = "254ca210-5087-47a2-abcf-930273f2519f"
HOUR = 3600
NOON = int(datetime(2026, 6, 10, 12, tzinfo=timezone.utc).timestamp())


class FakeSteam:
    def __init__(self):
        self.games = [
            {"appid": 10, "name": "Alpha", "playtime_forever": 6000, "rtime_last_played": NOON - 5 * HOUR},
            {"appid": 20, "name": "Beta", "playtime_forever": 0, "rtime_last_played": 0},
            {"appid": 30, "name": "Gamma", "playtime_forever": 60, "rtime_last_played": NOON - 200 * 24 * HOUR},
            {"appid": 40, "name": "Delta", "playtime_forever": 0, "rtime_last_played": 0},
        ]
        self.genres = {"10": ["RPG"], "20": ["RPG", "Free To Play"], "30": ["Racing"], "40": ["Racing"]}
        self.fail = None
        self.calls = []

    def __call__(self, url, key=None):
        path, query = urlsplit(url).path, {name: values[0] for name, values in parse_qs(urlsplit(url).query).items()}
        self.calls.append((path, key))
        assert KEY not in url
        if path == "/api/appdetails":
            assert key is None, "The store must never receive the key"
            genres = self.genres[query["appids"]]
            return {query["appids"]: {"success": True, "data": {"genres": [{"description": name} for name in genres]}}}
        assert key == KEY
        if self.fail:
            raise HTTPError(url, self.fail, "", {}, None)
        if "GetOwnedGames" in path:
            return {"response": {"games": [dict(game) for game in self.games]}}
        if "GetPlayerSummaries" in path:
            return {"response": {"players": [{"personaname": "<b>Player", "timecreated": 1300000000,
                                              "avatarfull": "https://avatars.fastly.steamstatic.com/ab12_full.jpg"}]}}
        if "GetSteamLevel" in path:
            return {"response": {"player_level": 12}}
        if query["appid"] == "10":
            return {"playerstats": {"achievements": [
                {"apiname": f"A{number}", "name": f"Goal {number}", "achieved": int(number < 4), "unlocktime": NOON - number * HOUR}
                for number in range(5)]}}
        raise HTTPError(url, 400, "", {}, None)


class ProfileTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.database = Path(folder.name) / "nexus.sqlite3"
        self.service = server(("127.0.0.1", 0), self.database, "test-only-setup")
        self.addCleanup(self.service.server_close)
        self.database.with_name(KEY_FILE).write_text(KEY + "\n")
        self.steam, self.now = FakeSteam(), NOON
        self.tracker = SteamTracker(self.database, self.steam, lambda: self.now, 0)
        with self.connect() as db, db:
            for account, name in ((1, "player"), (2, "guest")):
                db.execute("INSERT INTO accounts VALUES (?, ?, ?, ?)", (account, name, b"", b""))
                db.execute("INSERT INTO login_tokens VALUES (?, ?, ?)", (token_hash(name.encode()), account, int(time.time()) + 600))
            db.execute("INSERT INTO devices VALUES (?, 'PC')", (f"1:{DEVICE}",))

    def connect(self):
        return closing(sqlite3.connect(self.database))

    def settings(self, account=1, **data):
        with self.connect() as db, db:
            update_settings(db, account, data)

    def session(self, game, start, seconds, **extra):
        payload = {"id": game, "name": "From PC", "start": start * 1000, "elapsed": seconds, "done": True, **extra}
        with self.connect() as db, db:
            db.execute("INSERT INTO sessions VALUES (?, ?, ?, ?, 1, ?)",
                       (f"1:{DEVICE}", json.dumps(game), start * 1000, seconds, json.dumps(payload)))

    def profile(self, account=1):
        with self.connect() as db:
            return build_profile(db, self.database, account, "player", self.now)

    def play(self, app, minutes, at):
        game = next(game for game in self.steam.games if game["appid"] == app)
        game["playtime_forever"] += minutes
        game["rtime_last_played"] = at

    def test_first_check_only_sets_the_starting_point(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        profile = self.profile()
        self.assertEqual(profile["totals"]["week"], 0)
        self.assertEqual(profile["totals"]["lifetime"], 6060 * 60)
        self.assertEqual(profile["person"]["steam"]["name"], "<b>Player")
        self.assertEqual(profile["person"]["steam"]["level"], 12)
        self.assertEqual((profile["achievements"]["unlocked"], profile["achievements"]["year"]), (4, 4))
        self.assertNotIn(KEY, json.dumps(profile))

    def test_play_while_the_pc_is_off_lands_on_the_right_day(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        self.play(10, 90, NOON + 11 * HOUR)
        self.now = NOON + 13 * HOUR
        self.tracker.tick()
        days = self.profile()["days"]
        self.assertEqual(days[-2:], [90 * 60, 0])

    def test_steam_and_a_session_of_the_same_play_count_once(self):
        self.settings(steamId=STEAM_ID)
        self.session("steam:10", NOON - 2 * HOUR, HOUR)
        self.tracker.tick()
        self.assertEqual(self.profile()["totals"]["week"], HOUR)  # Before tracking, the session counts.
        self.session("steam:10", NOON + HOUR, HOUR)
        self.now = NOON + 2.5 * HOUR
        self.assertEqual(self.profile()["totals"]["week"], 2 * HOUR)  # Not checked since, so the session counts.
        self.play(10, 60, NOON + 2 * HOUR)
        self.now = NOON + CHECK_EVERY
        self.tracker.tick()
        self.assertEqual(self.profile()["totals"]["week"], 2 * HOUR)
        self.session("gog:1", NOON + HOUR, 600)
        self.assertEqual(self.profile()["totals"]["week"], 2 * HOUR + 600)

    def test_a_shared_game_with_old_hours_is_not_todays_play(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        self.steam.games.append({"appid": 50, "name": "Old", "playtime_forever": 9000, "rtime_last_played": NOON})
        self.steam.games.append({"appid": 60, "name": "New", "playtime_forever": 45, "rtime_last_played": NOON + HOUR})
        self.steam.genres.update({"50": [], "60": []})
        self.now += CHECK_EVERY
        self.tracker.tick()
        self.assertEqual(self.profile()["totals"]["week"], 45 * 60)

    def test_checks_are_spaced_and_errors_are_explained(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        owned = lambda: sum("GetOwnedGames" in path for path, _ in self.steam.calls)
        self.now += 60
        self.tracker.tick()
        self.assertEqual(owned(), 1)
        self.steam.fail = 403
        self.now += CHECK_EVERY
        self.tracker.tick()
        self.tracker.tick()
        self.assertEqual(owned(), 2)
        tracking = self.profile()["tracking"]
        self.assertIn("key", tracking["error"])
        self.assertEqual(tracking["lastCheck"], NOON * 1000)
        self.steam.fail = None
        self.now += CHECK_EVERY
        self.tracker.tick()
        self.assertIsNone(self.profile()["tracking"]["error"])

    def test_hidden_games_do_not_erase_anything(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        self.steam.games = None
        self.tracker.fetch = lambda url, key=None: {"response": {}} if "GetOwnedGames" in url else self.steam(url, key)
        self.now += CHECK_EVERY
        self.tracker.tick()
        profile = self.profile()
        self.assertIn("privacy", profile["tracking"]["error"])
        self.assertEqual(profile["totals"]["lifetime"], 6060 * 60)

    def test_without_a_key_nothing_is_asked(self):
        self.database.with_name(KEY_FILE).unlink()
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        self.assertEqual([call for call in self.steam.calls if call[1]], [])
        self.assertFalse(self.profile()["tracking"]["keyReady"])

    def test_stopping_and_switching(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        self.settings(tracking=False)
        before = len(self.steam.calls)
        self.now += CHECK_EVERY
        self.tracker.tick()
        self.assertEqual(len(self.steam.calls), before)
        self.assertFalse(self.profile()["tracking"]["enabled"])
        with self.assertRaises(sqlite3.IntegrityError):
            self.settings(2, steamId=STEAM_ID)
        self.settings(steamId="76561198000000002")
        self.assertEqual(self.profile()["totals"]["lifetime"], 0)

    def test_play_next_follows_taste_and_can_be_dismissed(self):
        self.settings(steamId=STEAM_ID)
        self.tracker.tick()
        picks = self.profile()["playNext"]
        self.assertEqual([pick["name"] for pick in picks], ["Beta"])  # Gamma was dropped, so Racing is no match.
        self.assertIn("RPG", picks[0]["reason"])
        self.settings(dismiss="steam:20")
        self.assertEqual(self.profile()["playNext"], [])
        self.settings(restore="steam:20")
        self.assertEqual(len(self.profile()["playNext"]), 1)

    def test_active_time_habits_and_local_time(self):
        self.settings(timezone="Europe/Berlin")
        start = int(datetime(2026, 6, 9, 21, 30, tzinfo=timezone.utc).timestamp())  # 23:30 in Berlin
        self.session("gog:1", start, HOUR, active=600)
        self.session("gog:2", start + 2 * HOUR, 600)
        profile = self.profile()
        self.assertEqual((profile["habits"]["hours"][23], profile["habits"]["hours"][0]), (1800, 1800))
        self.assertEqual(profile["days"][-2:], [1800, 1800 + 600])
        self.assertEqual((profile["totals"]["activeSeconds"], profile["totals"]["activeSessions"]), (600, 1))
        self.assertEqual(profile["streak"], {"current": 2, "best": 2})
        self.assertEqual(streaks([], datetime(2026, 1, 1).date()), {"current": 0, "best": 0})

    def test_an_empty_account_has_a_profile(self):
        profile = self.profile(2)
        self.assertEqual(profile["totals"]["lifetime"], 0)
        self.assertEqual(profile["playNext"], [])

    def test_route(self):
        thread = threading.Thread(target=self.service.serve_forever)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.service.shutdown)

        def ask(token, body=None):
            request = Request(f"http://127.0.0.1:{self.service.server_port}{PROFILE_ROUTE}",
                              None if body is None else json.dumps(body).encode(),
                              {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
                              method="GET" if body is None else "PUT")
            try:
                with urlopen(request, timeout=5) as reply:
                    return reply.status, json.load(reply)
            except HTTPError as error:
                with error:
                    return error.code, json.load(error)

        self.assertEqual(ask("wrong")[0], 401)
        self.assertEqual(ask("player")[1]["person"]["username"], "player")
        status, profile = ask("player", {"steamId": STEAM_ID, "timezone": "Europe/Berlin"})
        self.assertEqual((status, profile["tracking"]["steamId"], profile["timezone"]), (200, STEAM_ID, "Europe/Berlin"))
        self.assertEqual(ask("guest", {"steamId": STEAM_ID})[0], 409)
        self.assertIsNone(ask("guest")[1]["tracking"]["steamId"])
        for bad in ({"steamId": "1"}, {"steamId": 5}, {"timezone": "../etc/passwd"}, {"dismiss": "gog:1"},
                    {"tracking": 1}, {"other": 1}, {}):
            self.assertEqual(ask("player", bad)[0], 400, bad)


if __name__ == "__main__":
    unittest.main()
