# Nexus Launcher

Open **bin/Nexus Launcher.exe** on Windows. The executable needs its sibling WebView2 DLLs and the adjacent ui directory. Rebuild with ./Build-Browser.ps1. The checks are node check.cjs, node check-sync.cjs, node check-offline.cjs, node check-library.cjs, node check-sidebar.cjs, node check-server.cjs, node check-updates.cjs, node check-steam.cjs, node check-stats.cjs, node check.cjs Nexus-Hybrid.html and the Windows executable with --test. The native test reads installed game metadata and uses an isolated profile. No sign-in or game starts during the test.

## Install and update

Run Nexus-Setup.exe, the only file in a release. It installs for your Windows user in %LOCALAPPDATA%\Programs\Nexus and needs no administrator rights. Library, sign-ins and recordings stay in %LOCALAPPDATA%\Nexus\Profiles, outside the program, through updates and removal.

An installed Nexus looks for a new build every three hours in this repository's releases. It downloads that same setup, compares it with GitHub's SHA-256 checksum, unpacks it next to the program and installs it at the next start, from **Settings > Updates**, or after ten minutes in the tray. It waits while a game, a full-screen program or a recording runs. If the new build does not show a working page, the updater brings the previous one back and skips that build. Marking a release as a pre-release holds it back for everyone. Copies that were unpacked or built by hand do not update themselves.

Build with NEXUS_BUILD set to a number, then run installer/Build-Installer.ps1. installer/check-update.ps1 tests installing, updating and going back on GitHub. installer/check-private.py stops a build that holds a home address, an email address, a user folder or a secret. installer/icon.py draws the icon from ui/orbit.svg.

Every push to main that passes all checks becomes a release.

The home server's address is set in **Settings > Server** and saved on this PC only. Never put it in the code.

## Connections

Open **Connections** or the profile avatar in **bin/Nexus Launcher.exe**. Connect Steam, Epic Games or GOG to see your owned games, including games you haven’t installed. Epic and GOG sign-in opens the provider’s page in a private window. Nexus encrypts the connection and last synced library for your Windows user and refreshes the library at startup. Use **Sync games** to refresh on demand or **Disconnect** to remove a saved connection. Epic and GOG use community-documented store services, which can change independently of Nexus.

Use **Import Epic and GOG games** to paste titles manually, one per line. Owned games without a local installation appear under **Not installed**. Rescan after installation or use Add game to select an executable. Select a card to open its game page, then choose Play for an installed game. The page shows Steam playtime when synced, Nexus launch activity, notes and locally recorded PC performance. Imported lists, favorites, game status and notes stay on this device.

Connect Steam opens Steam OpenID in the system browser. Nexus checks the signed response with Steam via a temporary loopback callback. It stores only the verified SteamID in the local profile for linking. Disconnect removes that association. To sync owned games, a Steam Web API user key must be available to the process via NEXUS_STEAM_WEB_API_KEY. Keep keys out of project files and chat. Private game visibility can restrict results. Other providers have no direct account sync in this build.

Library home switches between Continue playing and Popular on Steam. Popular uses Steam's charts and shows labeled samples if they are unavailable.

Nexus has four views: Library, Store, Steam profile and Activity. Store and Steam profile show Steam's own website inside Nexus, and Steam links open there. Other links open in your default browser. Searching for a game that is not in the library offers a Steam search in Store or a GOG search in your browser.

Sign in on Steam's page once. The pages use their own browser profile (%LOCALAPPDATA%\Nexus\Profiles\Steam), which keeps Steam's sign-in cookies but does not save passwords. Nexus does not read the pages, and they cannot send commands to Nexus. They can only show Steam addresses, except during checkout, where PayPal and bank pages may open too. The address is always shown above the page. Sign out from Steam's own menu. Downloads are blocked. If a Steam page crashes, Nexus opens it again. This sign-in is separate from Connect Steam, which only links your SteamID.

Preview library opens the 25-title sample collection. Use My library in the sidebar to return to your games. The sample collection has its own game status, favorites and notes.

# Nexus desktop UI preview

Open ui/index.html in a current desktop browser. The UI runs offline. Use Ctrl+K, type cp2077, press Enter, then change the game status. Filters, favorites, themes and list/grid views are interactive. Local persistence depends on browser storage support. The downloadable single-file preview uses the same UI. Regenerate it with Python 3.11+ by running python build.py from the project directory.

The Windows host uses WinUI 3 and a local WebView2 frontend. On Windows 11 x64, install Visual Studio with Windows application development support, the Windows SDK, .NET 8 SDK and WebView2 Runtime. In a developer PowerShell run dotnet run --project Nexus.csproj -p:Platform=x64. Windows compilation and runtime are pending verification.

For the browser smoke test install Python Playwright, run python -m playwright install chromium and then python smoke.py.

The classic preview uses sample data. The hybrid preview matches the Windows launcher layout. Installed-game discovery and launching require the Windows build.

Private UI evaluation only. Nexus stores no game artwork. Sample games load their pictures from Steam and show a plain cover without a connection. Icons from lucide-static 0.468.0, see Lucide-LICENSE.txt.

## 0.2 game pages

Select any game in the left list to open a full detail page. Back or Escape returns to the previous collection. Settings > Appearance controls game colors, artwork blur, animated lighting and particles. Accent colors are hand-assigned for each sample game. Library uses the first recent game. The sidebar uses sample metrics. Logos use the same Steam asset path with logo.png. The graph and achievement symbols are illustrative. No live process detection or Steam UI plugins are installed.

Run node check.cjs with Playwright and Chromium installed to check library navigation and all game pages. Set CHROME_PATH for a custom Chromium executable. Run python build.py to generate Nexus-Preview.html in this folder.

## Hybrid preview
Run `python build.py --hybrid` to create Nexus-Hybrid.html alongside Nexus-Preview.html. The alternate layout uses ui/hybrid.js and ui/hybrid.css with the shared library code. It stores preview preferences separately. Settings > Appearance > Library density changes sidebar spacing and cover size. Run `node check.cjs Nexus-Hybrid.html` to test the generated file.


## Windows launcher

Run **bin/Nexus Launcher.exe** from the project. Keep the bin and ui directories together under the same parent. The preview uses Windows Forms and the installed WebView2 runtime. It is separate from the WinUI project. To rebuild with the Windows .NET Framework compiler, run ./Build-Browser.ps1 from PowerShell. The build downloads Microsoft's WebView2 package from NuGet on first use.

Run bin/Nexus Launcher.exe with --test to verify the title bar, window buttons, PC readings, installed-game scan, launch arguments and game page in a test profile. Check bin/test.txt for PASS.

GitHub builds every push, runs that test and check-glass.ps1, and publishes each main build as a release. check-glass.ps1 opens windows and proves that the gaps between the panels show what is behind Nexus.

The library, game launching and recording work without the server. When a sign-in is remembered, the launcher connects to the [Nexus Unraid backend](unraid/README.md) in the background, retries while it is unreachable, and then syncs Activity and shared library preferences. Sign in from **Connections** or **Activity → Sync and restore**. **Activity → Sync and restore** shows backups and installations by PC. The Activity page also shows Unraid, Docker, and configured Home Assistant status. Once an account has been used on the PC, Nexus samples PC usage in the background. Game FPS uses the official PresentMon CLI when `PresentMon.exe` is alongside the launcher. Preview metrics remain labeled as sample data.



### Games menu in Luma

[Luma](https://github.com/Ambatuenjoyer/Luma) shows the five games played last, the running game and whether it is being recorded in its top bar. Nexus answers it over the local pipe `\\.\pipe\Nexus.v1` (LumaPipe.cs) while it runs, also from the tray. Requests are `{"op":"list"}`, `{"op":"now"}`, `{"op":"open"}` and `{"op":"launch","key":"steam:570"}`.

Windows lets only the signed-in user on this PC connect, and Nexus answers only a program that runs from one of Luma's two install folders. Everything else gets an error. A key must belong to a game Nexus found itself; paths and arguments are not accepted. Luma never gets notes, sign-ins, playtime or recorded readings. check-luma.ps1 proves this on GitHub.

### Desktop recording

In Nexus Launcher.exe, open Activity > Record session after starting a game. Pick the library title and the running process, then start. The game page Performance tab preselects that game. The window list is fetched on demand. A red dot appears on Activity while recording. Stop from Activity or exit the selected process. Keep Nexus open. If interrupted, the last saved sample is retained.

Activity ranks games by the time they were open in the last 30 days and shows session counts and last-played dates. It also shows active play: time with the game's window in front and keyboard, mouse or XInput controller input in the last 10 minutes. Sessions recorded before active play was measured show it as unknown and are left out of its total. PlayStation and other controllers that do not use XInput are not detected, so sessions played only with them show less active play than there was. Expand a game to see its average and peak PC readings or choose a recording under Recorded sessions to inspect one session. Playtime includes the portion of a saved recording within the 30-day window.

Every five seconds Nexus samples the selected process CPU share across all logical processors and its working set, system CPU load and physical memory in use. NVIDIA GPU 0 load, temperature, memory use and power are device-wide readings from nvidia-smi, when available. Averages use valid samples only. Nexus keeps summaries for the 30-day window, the latest 30 sessions, and every session the server has not confirmed. If browser storage fills up, it drops the oldest detailed graphs first and keeps the summaries. Each of the latest 30 sessions keeps up to 120 readings for its graph. Tracking uses manually started recordings and the available sensors.
