"""Builds the gaming profile from saved sessions, the synced library and Steam tracking."""
import json
import re
import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
if __package__:
    from .steam_tracker import read_key, zone
else:
    from steam_tracker import read_key, zone

PROFILE_ROUTE = "/v1/profile"
STEAM_KEY = re.compile(r"steam:([0-9]{1,10})")
# What the game is about. The rest, such as "Free To Play", says nothing about taste.
GENRES = {"Action", "Adventure", "Casual", "Indie", "Massively Multiplayer", "Racing", "RPG",
          "Simulation", "Sports", "Strategy"}
FINISHED = {"Completed", "Endless", "Archived"}
SKIPPED = FINISHED | {"Dropped"}


def update_settings(db, account, data):
    """Applies {steamId, tracking, timezone, dismiss, restore}. Every field is optional."""
    if not data or data.keys() - {"steamId", "tracking", "timezone", "dismiss", "restore"}:
        raise ValueError("Invalid profile settings")
    db.execute("INSERT OR IGNORE INTO steam_accounts (account) VALUES (?)", (account,))
    if "steamId" in data:
        steam_id = data["steamId"]
        if not isinstance(steam_id, str) or not re.fullmatch(r"7656119[0-9]{10}", steam_id):
            raise ValueError("Invalid SteamID")
        current, = db.execute("SELECT steam_id FROM steam_accounts WHERE account=?", (account,)).fetchone()
        if current != steam_id:
            # Another person's totals must not mix with the previous ones.
            for table in ("steam_games", "steam_days", "steam_unlocks", "profile_dismissed"):
                db.execute(f"DELETE FROM {table} WHERE account=?", (account,))
            db.execute(
                "UPDATE steam_accounts SET steam_id=?, enabled=1, baseline=NULL, last_success=NULL, "
                "last_attempt=NULL, error=NULL, person=NULL WHERE account=?", (steam_id, account))
    if "tracking" in data:
        if type(data["tracking"]) is not bool:
            raise ValueError("Invalid tracking setting")
        db.execute("UPDATE steam_accounts SET enabled=?, last_attempt=NULL, error=NULL WHERE account=?",
                   (int(data["tracking"]), account))
    if "timezone" in data:
        name = data["timezone"]
        if not isinstance(name, str) or len(name) > 64 or (name != "UTC" and not hasattr(zone(name), "key")):
            raise ValueError("Invalid time zone")
        db.execute("UPDATE steam_accounts SET timezone=? WHERE account=?", (name, account))
    for field, statement in (("dismiss", "INSERT OR IGNORE INTO profile_dismissed VALUES (?, ?)"),
                             ("restore", "DELETE FROM profile_dismissed WHERE account=? AND app=?")):
        if field in data:
            match = isinstance(data[field], str) and STEAM_KEY.fullmatch(data[field])
            if not match:
                raise ValueError("Invalid game")
            db.execute(statement, (account, int(match[1])))


def load_sessions(db, account):
    rows = db.execute(
        """SELECT game, start, elapsed, json_extract(payload, '$.name'), json_extract(payload, '$.active')
           FROM sessions WHERE device LIKE ? AND elapsed > 0 ORDER BY start""", (f"{account}:%",))
    for game, start, elapsed, name, active in rows:
        key = json.loads(game)
        yield {
            "key": key if isinstance(key, str) else f"steam:{key}",
            "name": name if isinstance(name, str) and name else None,
            "start": start / 1000, "end": start / 1000 + elapsed,
            "active": min(active, elapsed) if type(active) in (int, float) and active >= 0 else None,
        }


def split_hours(start, end, tz):
    """Yields (local datetime, seconds) for each clock hour a session touches."""
    while start < end:
        moment = datetime.fromtimestamp(start, tz)
        step = min(end, start + 3600 - (moment.minute * 60 + moment.second + moment.microsecond / 1e6))
        if step <= start:
            return
        yield moment, step - start
        start = step


def streaks(days, today):
    """The current streak survives until a whole day passes without play."""
    best = run = 0
    previous = None
    for day in sorted(days):
        run = run + 1 if previous and day - previous == timedelta(days=1) else 1
        best, previous = max(best, run), day
    current = run if previous and today - previous <= timedelta(days=1) else 0
    return {"current": current, "best": best}


def build_profile(db, database, account, username, now=None):
    now = time.time() if now is None else now
    row = db.execute("SELECT steam_id, enabled, timezone, baseline, last_success, error, person "
                     "FROM steam_accounts WHERE account=?", (account,)).fetchone()
    steam_id, enabled, zone_name, baseline, success, error, person = row or (None, 0, "UTC", None, None, None, None)
    tz = zone(zone_name)
    today = datetime.fromtimestamp(now, tz).date()
    stored = db.execute("SELECT payload FROM libraries WHERE account=?", (account,)).fetchone()
    library = json.loads(stored[0])["games"] if stored else {}
    names = {}
    steam = {}
    for app, name, minutes, played, unlocked, total in db.execute(
            "SELECT app, name, minutes, last_played, unlocked, achievements FROM steam_games WHERE account=?", (account,)):
        steam[f"steam:{app}"] = {"minutes": minutes, "played": played, "unlocked": unlocked or 0, "total": total or 0}
        names[f"steam:{app}"] = name
    facts = {f"steam:{app}": [genre for genre in json.loads(genres) if genre in GENRES] for app, genres in db.execute(
        "SELECT app, genres FROM game_facts WHERE app IN (SELECT app FROM steam_games WHERE account=?)", (account,))}

    # Seconds per day and game. Steam's count replaces sessions while the server was watching, because
    # both would describe the same play. Everything else comes from sessions.
    days = defaultdict(Counter)
    hours, weekdays = [0] * 24, [0] * 7
    sessions, active, measured, lengths = 0, 0, 0, []
    first = None
    session_last = {}
    for session in load_sessions(db, account):
        key = session["key"]
        if session["name"]:
            names.setdefault(key, session["name"])
        sessions += 1
        lengths.append(session["end"] - session["start"])
        session_last[key] = max(session_last.get(key, 0), session["end"])
        if session["active"] is not None:
            measured += 1
            active += session["active"]
        first = min(first or session["start"], session["start"])
        for moment, seconds in split_hours(session["start"], session["end"], tz):
            hours[moment.hour] += seconds
        parts = [(session["start"], session["end"])]
        if key in steam and baseline:
            parts = [(session["start"], min(session["end"], baseline)), (max(session["start"], success), session["end"])]
        for start, end in parts:
            for moment, seconds in split_hours(start, end, tz):
                days[moment.date()][key] += seconds
    for day, app, minutes in db.execute("SELECT day, app, minutes FROM steam_days WHERE account=?", (account,)):
        days[date.fromisoformat(day)][f"steam:{app}"] += minutes * 60
    if baseline:
        first = min(first or baseline, baseline)
    totals = {day: sum(games.values()) for day, games in days.items()}
    played_days = {day for day, seconds in totals.items() if seconds >= 300}
    for day, seconds in totals.items():
        weekdays[day.weekday()] += seconds

    def named(key, **extra):
        return {"id": key, "name": names.get(key, "Game"), **extra}

    def period(start):
        games = Counter()
        for day, played in days.items():
            if day >= start:
                games.update(played)
        return games

    week, month, year = today - timedelta(days=6), today - timedelta(days=29), date(today.year, 1, 1)
    this_month, this_year = period(month), period(year)
    lifetime = Counter({key: game["minutes"] * 60 for key, game in steam.items() if game["minutes"]})
    recorded = period(date.min)
    for key, seconds in recorded.items():
        if key not in lifetime:
            lifetime[key] = seconds

    def taste(games):
        weights = Counter()
        for key, seconds in games.items():
            for genre in facts.get(key, []):
                weights[genre] += seconds / len(facts[key])
        whole = sum(weights.values())
        return [{"genre": genre, "share": round(seconds / whole, 3), "seconds": round(seconds)}
                for genre, seconds in weights.most_common(8)] if whole else []

    def details(key):
        entry = steam.get(key, {})
        return {"seconds": round(lifetime.get(key, 0)),
                "last": round(max(entry.get("played", 0), session_last.get(key, 0))) or None,
                "unlocked": entry.get("unlocked", 0), "achievements": entry.get("total", 0)}

    def state(key):
        return library.get(key, {}).get("status") or ""

    long_ago = now - 90 * 86400
    dropped, close, unplayed = [], [], []
    for key, game in steam.items():
        info = details(key)
        if not game["minutes"] and not info["seconds"]:
            unplayed.append(key)
        elif state(key) == "Dropped" or (30 <= game["minutes"] < 600 and info["last"] and info["last"] < long_ago
                                          and state(key) not in FINISHED):
            dropped.append(key)
        if game["total"] >= 5 and .6 <= game["unlocked"] / game["total"] < 1:
            close.append(key)
    dropped.sort(key=lambda key: -(details(key)["last"] or 0))
    close.sort(key=lambda key: -steam[key]["unlocked"] / steam[key]["total"])

    start_of_year = datetime(today.year, 1, 1, tzinfo=tz).timestamp()
    unlocks = db.execute(
        "SELECT app, name, unlocked FROM steam_unlocks WHERE account=? ORDER BY unlocked DESC LIMIT 6", (account,)).fetchall()
    year_unlocks, = db.execute("SELECT COUNT(*) FROM steam_unlocks WHERE account=? AND unlocked>=?",
                               (account, start_of_year)).fetchone()
    lengths.sort()
    best_day = max(((seconds, day) for day, seconds in totals.items() if day >= year), default=None)
    summary = {
        "generatedAt": round(now * 1000), "timezone": zone_name, "since": round(first * 1000) if first else None,
        "person": {"username": username, "steam": json.loads(person) if person else None},
        "tracking": {"steamId": steam_id, "enabled": bool(enabled and steam_id), "keyReady": bool(read_key(database)),
                     "since": baseline and baseline * 1000, "lastCheck": success and success * 1000, "error": error,
                     "factsReady": len(facts), "games": len(steam)},
        "totals": {
            "week": round(sum(period(week).values())), "month": round(sum(this_month.values())),
            "year": round(sum(this_year.values())), "lifetime": round(sum(lifetime.values())),
            "gamesPlayed": len(lifetime), "sessions": sessions, "activeSeconds": round(active), "activeSessions": measured,
        },
        "days": [round(totals.get(today - timedelta(days=age), 0)) for age in range(29, -1, -1)],
        "habits": {"hours": [round(value) for value in hours], "weekdays": [round(value) for value in weekdays],
                   "typicalSession": round(lengths[len(lengths) // 2]) if lengths else None,
                   "longestSession": round(lengths[-1]) if lengths else None},
        "streak": streaks(played_days, today),
        "taste": {"lifetime": taste(lifetime), "month": taste(this_month)},
        "games": {
            "most": [named(key, **details(key)) for key, _ in lifetime.most_common(6)],
            "month": [named(key, seconds=round(seconds)) for key, seconds in this_month.most_common(5)],
            "close": [named(key, **details(key)) for key in close[:5]],
            "dropped": [named(key, **details(key)) for key in dropped[:5]],
            "unplayed": len(unplayed),
        },
        "achievements": {"unlocked": sum(game["unlocked"] for game in steam.values()), "year": year_unlocks,
                         "recent": [named(f"steam:{app}", title=title, at=at * 1000) for app, title, at in unlocks]},
        "year": {
            "year": today.year,
            "months": [round(sum(seconds for day, seconds in totals.items() if (day.year, day.month) == (today.year, number)))
                       for number in range(1, 13)],
            "days": sum(day >= year for day in played_days), "games": len(this_year),
            "top": [named(key, seconds=round(seconds)) for key, seconds in this_year.most_common(5)],
            "bestDay": {"day": best_day[1].isoformat(), "seconds": round(best_day[0])} if best_day else None,
        },
    }
    summary["playNext"] = play_next(db, account, steam, library, facts, lifetime, set(dropped), now, named, details)
    return summary


def play_next(db, account, steam, library, facts, lifetime, dropped, now, named, details, limit=6):
    """Scores owned games by the genres that keep this player playing. Each pick says why."""
    likes = Counter()
    for key, seconds in lifetime.items():
        genres = facts.get(key, [])
        entry = library.get(key, {})
        # Square roots keep one game with a thousand hours from deciding everything.
        weight = (seconds / 3600) ** .5
        if key in dropped or entry.get("status") == "Dropped":
            weight = -1.5
        if entry.get("rating"):
            weight += (entry["rating"] - 50) / 10
        if entry.get("fav"):
            weight += 3
        for genre in genres:
            likes[genre] += weight / len(genres)
    top = max(likes.values(), default=0)
    if top <= 0:
        return []
    hidden = {f"steam:{app}" for app, in db.execute("SELECT app FROM profile_dismissed WHERE account=?", (account,))}
    picks = []
    for key, game in steam.items():
        entry, genres = library.get(key, {}), facts.get(key, [])
        status = entry.get("status")
        if key in hidden or key in dropped or status in SKIPPED or not genres:
            continue
        info = details(key)
        # Games in progress are already on the Library page.
        if game["minutes"] >= 120 and (not info["last"] or info["last"] > now - 30 * 86400):
            continue
        if game["total"] and game["unlocked"] == game["total"]:
            continue
        if game["minutes"] >= 1200 and status != "Want to play":
            continue
        fit = sum(max(0, likes[genre]) for genre in genres) / len(genres) / top
        wanted = status == "Want to play"
        score = fit + (.5 if wanted else 0) + (.15 if entry.get("fav") else 0) + (.1 if game["minutes"] else 0)
        best = [genre for genre in sorted(genres, key=lambda genre: -likes[genre]) if likes[genre] > 0][:2]
        if not best and not wanted:
            continue
        reason = "You marked it Want to play" if wanted else "You play a lot of " + " and ".join(best)
        reason += ", and you already started it" if game["minutes"] else ", and you haven't started it"
        picks.append((score, key, reason))
    picks.sort(key=lambda pick: (-pick[0], named(pick[1])["name"].casefold()))
    return [named(key, reason=reason, **details(key)) for _, key, reason in picks[:limit]]

