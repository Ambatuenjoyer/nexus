# How Nexus works

- [Connections and library](#connections-and-library)
- [Recording and Activity](#recording-and-activity)
- [Your own server](#your-own-server)
- [Updates](#updates)
- [Games menu in Luma](#games-menu-in-luma)

## Connections and library

Open **Connections** or the profile avatar in Nexus. Connect Steam, Epic Games or GOG to see your owned games, including games you haven’t installed. Epic and GOG sign-in opens the provider’s page in a private window. Nexus encrypts the connection and last synced library for your Windows user and refreshes the library at startup. Use **Sync games** to refresh on demand or **Disconnect** to remove a saved connection. Epic and GOG use community-documented store services, which can change independently of Nexus.

Use **Import Epic and GOG games** to paste titles manually, one per line. Owned games without a local installation appear under **Not installed**. Rescan after installation or use Add game to select an executable. Select a card to open its game page, then choose Play for an installed game. The page shows Steam playtime when synced, Nexus launch activity, notes and locally recorded PC performance. Imported lists stay on this device. So do favorites, game status and notes, unless you sign in to your own server.

Connect Steam opens Steam OpenID in the system browser. Nexus checks the signed response with Steam via a temporary loopback callback. It stores only the verified SteamID in the local profile for linking. Disconnect removes that association. To sync owned games, a Steam Web API user key must be available to the process via NEXUS_STEAM_WEB_API_KEY. Keep keys out of project files and chat. Private game visibility can restrict results.

Library home switches between Continue playing and Popular on Steam. Popular uses Steam's charts and shows labeled samples if they are unavailable.

Nexus has five views: Library, Store, Community, Activity and My stats. Store and Community show Steam's own website inside Nexus, and Steam links open there. Steam profile in the menu behind the round button at the top right opens your own profile in Community. Other links open in your default browser. Searching for a game that is not in the library offers a Steam search in Store or a GOG search in your browser.

Sign in on Steam's page once. The pages use their own browser profile (%LOCALAPPDATA%\Nexus\Profiles\Steam), which keeps Steam's sign-in cookies but does not save passwords. Nexus does not read the pages, and they cannot send commands to Nexus. They can only show Steam addresses, except during checkout, where PayPal and bank pages may open too. The address is always shown above the page. Sign out from Steam's own menu. Downloads are blocked. If a Steam page crashes, Nexus opens it again. This sign-in is separate from Connect Steam, which only links your SteamID.

A game without a status of its own gets one from its play history: Playing, Paused after 14 days, and On hold after 60 days (or 30, in Settings > Library). Nexus then sorts On hold games further. Games go to Completed with the achievement for the ending or at least 80% of all achievements, and online games without a single-player mode go to Endless. Games not touched for a year go to Archived, because playtime alone does not show whether they were finished. Nexus never picks Dropped by itself. Right-click a game in the sidebar or the library to move it to another category without opening it. Hold Ctrl or Shift while clicking, or choose **Select games**, to move several at once. Undo is offered for a few seconds. **Mark finished games** in the library lists the played games that are not in Completed, so you can tick the ones you finished. The rest stays in On hold. The game page shows the reason. Achievements and store details are looked up in the background, one game at a time, so the first sorting of a large library takes a few minutes. Automatic statuses are never saved or synced, and a status you choose always wins. Turn the sorting off in Settings > Library.

Preview library opens the 25-title sample collection. Use My library in the sidebar to return to your games. The sample collection has its own game status, favorites and notes.

## Recording and Activity

Open Activity > Record session after starting a game. Pick the library title and the running process, then start. The game page Performance tab preselects that game. The window list is fetched on demand. A red dot appears on Activity while recording. Stop from Activity or exit the selected process. Keep Nexus open. If interrupted, the last saved sample is retained.

Activity ranks games by the time they were open in the last 30 days and shows session counts and last-played dates. It also shows active play: time with the game's window in front and keyboard, mouse or XInput controller input in the last 10 minutes. Sessions recorded before active play was measured show it as unknown and are left out of its total. PlayStation and other controllers that do not use XInput are not detected, so sessions played only with them show less active play than there was. Expand a game to see its average and peak PC readings or choose a recording under Recorded sessions to inspect one session. Playtime includes the portion of a saved recording within the 30-day window.

Every five seconds Nexus samples the selected process CPU share across all logical processors and its working set, system CPU load and physical memory in use. NVIDIA GPU 0 load, temperature, memory use and power are device-wide readings from nvidia-smi, when available. Averages use valid samples only. Nexus keeps summaries for the 30-day window, the latest 30 sessions, and every session the server has not confirmed. If browser storage fills up, it drops the oldest detailed graphs first and keeps the summaries. Each of the latest 30 sessions keeps up to 120 readings for its graph. Tracking uses manually started recordings and the available sensors.

Game FPS comes from Intel's PresentMon, which is installed with Nexus.

## Your own server

The library, game launching and recording work without a server. With one, Nexus backs up Activity, shares favorites, notes and statuses between your PCs, keeps game saves and screenshots, and builds **My stats**. Setting it up is described in [server/README.md](../server/README.md).

Enter the server's address in **Settings > Server**. It is saved on this PC only. Sign in from **Connections** or **Activity > Sync and restore**, which also shows backups and installations by PC. When a sign-in is remembered, Nexus connects in the background, retries while the server is away, and then syncs.

### Game saves

When a recorded game closes, Nexus copies its saves to your server. It finds them with the [Ludusavi manifest](https://github.com/mtkennerly/ludusavi-manifest), a public list of save locations compiled from [PCGamingWiki](https://www.pcgamingwiki.com). Nexus downloads the whole list once a week, so nobody learns which games you have. The game's **Properties** show what was found and have a **Back up now** button.

A folder you choose there always replaces the one Nexus found. Turn the search off for one game there, or for all games in **Settings > Library**.

Because nothing is asked, Nexus skips a location that could hold other files: a folder shared by several games or programs, a game's whole folder, or a game it can't identify for certain. It also skips programs, logs, and files over the server's limit, and takes at most the 500 newest files or 256 MB at a time. Saves in the Windows registry and saves that exist only in a store's cloud are not backed up. **Cloud files** restores one file at a time: it opens the folder the file came from when it exists on this PC, and asks before replacing anything.

## Updates

An installed Nexus looks for a new build every three hours in this repository's releases. It downloads the same setup, compares it with GitHub's SHA-256 checksum, unpacks it next to the program and installs it at the next start, from **Settings > Updates**, or after ten minutes in the tray. In the tray it waits while a game with a window, a full-screen program or a recording runs. **Restart to update** names the running game and offers **Update anyway**, which leaves the game open. If the new build does not show a working page, the updater brings the previous one back and skips that build. Copies that were unpacked or built by hand do not update themselves.

Library, sign-ins and recordings stay in `%LOCALAPPDATA%\Nexus\Profiles`, outside the program, through updates and removal.

## Games menu in Luma

[Luma](https://github.com/Ambatuenjoyer/Luma) shows the five games played last, the running game and whether it is being recorded in its top bar. Nexus answers it over the local pipe `\\.\pipe\Nexus.v1` (src/LumaPipe.cs) while it runs, also from the tray. Requests are `{"op":"list"}`, `{"op":"now"}`, `{"op":"open"}` and `{"op":"launch","key":"steam:570"}`.

Windows lets only the signed-in user on this PC connect, and Nexus answers only a program that runs from one of Luma's two install folders. Everything else gets an error. A key must belong to a game Nexus found itself; paths and arguments are not accepted. Luma never gets notes, sign-ins, playtime or recorded readings. tests/check-luma.ps1 proves this on GitHub.
