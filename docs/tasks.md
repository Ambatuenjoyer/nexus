# Nexus tasks

- [x] Restore v0.2 and initialize Git.
- [x] Fix recent ordering, add player-count sorting and fuzzy search, preserve collection filters and restore focus on Back.
- [x] Check navigation and all 25 game pages in headless Chromium.
- [ ] Verify native startup with the .NET 8 SDK and Windows build tools. Initial build stopped before compilation because no SDK was detected.
- [ ] Test 125% and 150% scaling, missing artwork and contrast themes.
- [ ] Add saved views and benchmark search with 5,000 games.
- [ ] Prototype read-only Steam discovery with fixture manifests.
- [x] Verify Hybrid motion controls, sample activity charts and web destinations in Chromium. Render the library in an isolated Firefox profile.
- [ ] Connect Twitch through a server-side provider with category matching, timestamps and historical snapshots. Live data has not been tested.
- [ ] Verify the Firefox launcher shortcut with a normal interactive window. No default browser or homepage changes requested.
- [x] Compile the Windows Forms WebView2 preview and verify two local tabs, switching, library return and close in the native test.
- [x] Check browser controls, compact layout, manual sidebar selection, bookmark toggling and all 25 games in Chromium.
- [ ] Verify public sites, sign-ins, media, downloads, popup handling and native accelerator keys with focus inside websites. Test high DPI and multiple monitors. WinUI remains a separate unverified host.
- [x] Verify native live page transfer with retained JavaScript state, plus installation, disable, enable and removal of an isolated no-permission test extension.
- [x] Check the Unraid root redirect and UI destination. No server login or settings changes.
- [ ] Test physical drag gestures, maximized dragging, high-DPI cursor behavior, third-party extension compatibility, and performance under load.
- [ ] Replace sample game scores, review counts, news and gameplay with authorized sources. External links were not individually verified.
- [x] Tested custom Store, Wishlist, journal, chart navigation and Unraid routing with a mocked server response in Chromium. Native browser test passed for Nexus Desktop.exe.
- [ ] Verify Unraid sign-in and embedding on the LAN, and inspect Windows title-bar rendering at different display scales. No live server access tested in this build.
- [ ] Check the galaxy logo in WinUI/WebView2 on Windows with the .NET 8 SDK. No SDK was installed during the logo update.
- [x] Native Windows test checked both title rows and exercised maximize, restore, minimize and close in a detached window. Verified eight readings using the test process and the local NVIDIA GPU.
- [x] Verified persisted recording history, missing metrics and rolling samples with test data, Chromium layout at 780–1440px and all 25 games.
- [ ] Verify manual selection, process exit and recording overhead during a real gaming session. Check native drag, snapping and resizing across mixed DPI displays. WinUI remains untested without the .NET SDK.
- [ ] Verify animated galaxy and motion toggle in native WebView2 and WinUI. The .NET SDK is unavailable.

- [x] Tested local discovery in the Windows build, internal Store and News navigation, simulated Connections actions, library overflow at six widths and detached tab scrolling.
- [ ] Verify Steam OpenID end to end using a real account and owned-games sync with an authorized key. No accounts were connected in testing.
- [x] Reproduced the .NET Framework TLS handshake error with a credential-free Steam verification POST. The same POST reached Steam and received HTTP 200 with TLS 1.2.
- [x] Tested Steam Connections waiting, cancellation, retry and linked states in Chromium with simulated host messages.
- [ ] Verify the Steam callback in Windows WebView2. The patched launcher compiled, but its native smoke test timed out. The separate WinUI build requires the .NET 8 SDK, which is unavailable here.
- [x] Add Epic Games and GOG sign-in and owned-library sync to the Windows Forms launcher using community-documented store services. Chromium covered the Connections controls, keyboard focus, 390px layout, installed-game deduplication and disconnect. Mock provider responses exercised pagination, DLC filtering and delisted GOG metadata. The Windows Forms smoke test and separate .NET 8 WinUI build passed.
- [ ] Verify Epic and GOG sign-in with real accounts, including MFA, complete owned-game lists, refresh after restart and disconnect. The native smoke test used an isolated profile without signing in. The separate WinUI preview does not host account connections.
- [ ] Identify authorized account-linking interfaces for Ubisoft Connect and Square Enix.
- [ ] Test game launch handoff, restricted drives and manual EXE selection. Test privacy controls against real websites, cookie clearing and exit behavior in a disposable profile.
- [x] Add paginated Steam and GOG Store search. Verified two live pages per provider and GOG sale search. Chromium covered the WebView2 message flow with mock responses, Store and News themes, a 390px Store viewport and the standalone storefront fallback.
- [ ] Exercise live Store loading inside the Windows WebView2 launcher. The Windows Forms build and its local native smoke test passed. WinUI requires the .NET 8 SDK.
- [x] Restore the preview’s Discover layout with a live featured game and add internal Steam and GOG detail pages. Chromium exercised search-to-product navigation, screenshots, the video control, DLC and edition matching with mock provider responses.
- [ ] Verify playback of live Steam and GOG trailers inside native WebView2. Provider metadata and prices were queried directly.
- [ ] Replace sample News stories and add live provider pricing to the sample comparison pages.
- [x] Use the preview library and full game-page layout for discovered and synced titles. Chromium checked keyboard navigation, installed and owned actions, per-game data, and narrow layouts. The Windows Forms WebView2 smoke test passed game discovery and game-page navigation.
- [ ] Verify a live game launch and a recording started from its game page with a real game process. Steam ownership and activity in the new layout were tested with simulated account data. WinUI remains unverified because the .NET 8 SDK is unavailable.
- [x] Browser Tools with persistent bookmarks, per-window history, plugins, disk cache and optional enhanced protection. Chromium passed check.cjs for the library, browser and hybrid bundle and check-browser.cjs at 390px. Windows Forms WebView2 test passed plugin listing, protection settings and cache clearing in the test profile.
- [ ] Verify tracking prevention against live sites, sign-in and playback compatibility, and bookmark updates across simultaneous windows. WinUI remains untested because no .NET 8 SDK is installed.
- [x] News reader, Steam announcements, release details and dated offline edition. Chromium passed check.cjs for both source pages and bundles, plus check-store.cjs. Steam endpoints checked separately. Both Windows projects compiled with the WinUI BuildTools dependency aligned to the Windows App SDK minimum.
- [ ] Verify live News loading inside the running WebView2 launcher and WinUI preview. Chromium reader tests use simulated responses. File URLs and the WinUI preview may fall back to the offline edition when cross-origin requests are blocked. The feed follows the bundled game list and its sample recent games.
- [x] Rebuilt bin/Nexus Launcher.exe and both previews. Chromium passed check.cjs, check.cjs Nexus-Hybrid.html and check-store.cjs. WebView2 --test with NEXUS_TEST_STORE=1 passed Library player counts, Store round-trip, Steam reviews, prices and artwork and GOG details. Local scan found 105 games, 104 cached images or icons and 93 Steam playtime records.
- [ ] Verify first Steam owned-game sync, offline cache restore, disconnect and steam://install handoff with a linked account and NEXUS_STEAM_WEB_API_KEY. Chromium tested simulated account switching, filtering and install request only. Other platforms have local discovery only. WinUI remains untested without the .NET 8 SDK.
- [x] Verified live Steam ownership sync, library playtime widgets, sidebar durations, per-game achievements and personalized discovery in Windows Forms WebView2 with the linked account. Verified matching Steam and GOG prices, savings, Metacritic and Steam review summaries. Chromium passed check.cjs for source, browser and hybrid bundle plus check-store.cjs. Rebuilt both previews and the default launcher.
- [ ] Verify offline ownership restore after a network outage, disconnect, installation handoff and a game publishing custom numeric Steam stats. The live game tested returned achievements without custom counters. Twitch and completion estimates lack a connected source. WinUI remains unverified without the .NET 8 SDK.
- [x] GameStar and PC Gamer RSS summaries and a seven-date Steam Popular Upcoming calendar. Playwright and Chromium passed both source pages and both bundles, plus the Store checks. Both Windows projects compile. The Windows Forms build is available as bin/Nexus News.exe because the standard executable was running.
- [ ] Verify live feeds and calendar requests from within running Windows Forms and WinUI WebView2 windows. The public endpoints were verified separately. File previews use the saved edition when cross-origin requests are blocked.
- [x] Compact All games calendar with three release dates and a link to the full seven-date calendar. Expanded the saved GameStar and PC Gamer edition to 12 stories. Chromium checks cover loading more stories on scroll, returning from an article and both calendar layouts at 390px. WinUI built with the .NET 8 SDK.
- [ ] Verify publication feed refresh and continuous scrolling in running Windows WebView2 windows with live network responses.
- [x] Rebuilt launcher and standalone previews. Chromium passed check.cjs for source and hybrid pages and check-store.cjs including hours-only sidebar, 14-day switching, Twitch and reseller filtering. WebView2 verified 14 Steam chart days, public Twitch category counts, Steam, Metacritic and GOG ratings, GOG excerpts and Eneba/Kinguin prices via Keyfinder on Cyberpunk 2077. WinUI built with obj/sdk/dotnet.exe using .NET 8.
- [ ] Verify WinUI runtime and reseller handoff through final checkout. No purchases made. Twitch category coverage and third-party review availability vary. Personal event history uses Nexus launches and Steam unlocks because daily playtime is unavailable. Tag counts are local to the current page.
- [x] Removed Nexus game launch prompts and successful-launch dialogs. Added per-game launch options, minimize and folder controls. Prioritized matching Eneba PC keys above lower-priced sellers. Chromium passed check.cjs for source, browser and hybrid bundle, plus check-store.cjs. WebView2 smoke test passed command construction. WinUI built with .NET 8.
- [ ] Verify actual game startup, platform-specific prompts, minimizing after handoff and Explorer folder opening interactively. No games were launched during verification. Epic and Ubisoft arguments remain managed by their own clients.
- [x] Browser toolbar, extension pinning, session downloads, tab groups and context menus. Playwright Chromium passed check.cjs (library, source browser, hybrid), check-browser.cjs and check-tabs.cjs (source and hybrid). Windows WebView2 passed split view, InPrivate container, plugin pinning and local download verification. WinUI built with .NET 8.
- [ ] Verify printing, selected-text menus on remote sites, screenshot saving, QR scanning, network pause/resume and real extension artwork. WebView2 does not expose extension action popups or live toolbar badges. Mini window moves a full tab. Browser-specific inspector panels, Firefox Actions and third-party extension commands depend on runtime support. WinUI runtime untested.
- [x] Library home switch, installed-only Epic and GOG entries, gaming-filtered Google News and official Steam storefront navigation. Playwright Chromium passed both source pages and both standalone previews. Store tests covered the Steam add-on using simulated player counts, reviews and reseller prices. The Windows Forms WebView2 smoke test and WinUI .NET 8 build passed.
- [ ] Verify live Steam chart loading, Google News navigation and Steam storefront styling, stats and comparison prices in the running Windows browser. Direct provider requests from the test environment could not resolve external hosts. WinUI runtime and real Epic and GOG installations remain untested.
- [x] Rebuilt the launcher and both standalone previews with compact sidebar groups, artwork fallbacks, inactivity statuses and movable browser tabs. Chromium covered both Restart thresholds, manual status overrides, missing images, both tab strips and wheel scrolling from the title bar and window controls. WinUI compiled with the Windows .NET 8 SDK.
- [ ] Verify physical tab dragging and detaching, title-bar scrolling and live provider artwork in Windows WebView2. The latest native smoke test timed out, and WinUI exited during its startup probe.
- [x] Library Home keeps a fixed shelf size while rotating every ten seconds between Continue playing and the Steam Top played and New & trending lists. Sidebar filters honor the selected collection and expand matching groups. Added controls for grouping and saved collections. Known playtime under two hours excludes a game from Playing and Continue playing.
- [ ] Verify both live Steam lists in the Windows launcher. Chromium used simulated catalog responses and checked rotation, shelf geometry at desktop and narrow widths, sidebar filters and the two-hour boundary. The local test environment could not resolve the Steam Store host.
- [x] Rebuilt the standalone previews, compiled WinUI with the Windows .NET 8 SDK and passed the Windows Forms WebView2 smoke test using bin/Nexus Library.exe. The standard launcher executable was in use.
- [x] Replaced the Nexus logo with a spiral galaxy and rebuilt both standalone previews. Chromium passed check.cjs for both source pages and both bundles after retrying intermittent Store player-count timeouts.
- [ ] Confirm the updated galaxy logo and motion toggle in native WebView2. The .NET 8 WinUI build included the updated SVG. The runtime probe could not connect to the local debugging port.
- [x] Store and News render inside Nexus with separate theme accents. The Store shows Steam player counts and matched prices when available, and Connections supports local lists of owned Epic and GOG titles. Regenerated both previews and built WinUI with .NET 8.
- [ ] Verify Store prices, player counts and live News feeds in Windows WebView2. Chromium uses simulated provider responses. Epic and GOG account sync still needs an authorized account-wide entitlement source, and real Epic/GOG installs were not exercised in this change.
- [x] Activity ranks games by locally recorded playtime over the last 30 days and shows session counts, last-played dates and per-game performance averages and peaks. Chromium passed check.cjs for both source pages and both regenerated previews, including saved-session reloads, the cutoff, retention, keyboard access and a narrow layout. The Windows Forms WebView2 smoke test passed. WinUI built with .NET 8 and displayed its sample Activity page in WebView2.
- [ ] Verify Activity with a real game recording and live NVIDIA readings. Chromium used simulated gaming sessions and the Windows Forms smoke test sampled its own process.
- [x] Library filters now update the game grid and sidebar. The Group by status setting controls both views. The home shelf has a left-to-right countdown with keyboard controls to advance or pause. Rebuilt both previews and the Windows launcher. Chromium checked source and standalone pages, the Windows WebView2 smoke test passed on retry, and WinUI compiled with the Windows .NET 8 SDK.
- [ ] Verify on-demand library metadata with live Steam and GOG responses in the Windows launcher. Chromium tested the Single-player match, grouping changes and countdown with simulated data. WinUI runtime was not exercised.
- [x] Add a persistent Store cart with per-game Steam links and a link to Steam's checkout cart. Chromium verified both source pages and both standalone previews, including keyboard navigation, 390px layouts, saved items, removal and the simulated desktop WebView2 handoff. The WinUI .NET 8 build and isolated WebView2 cart check passed.
- [x] Repair Steam catalog requests and add automatic Steam cart additions to the Windows browser plugin. The isolated Windows WebView2 launcher loaded live discovery and title search and showed the signed-out cart handoff. Chromium verified the simulated Steam addition, retry, and standalone fallback. The WinUI .NET 8 build and isolated local cart check passed.
- [ ] Verify an actual item appears in the Steam cart after signing in. The authenticated add was simulated and checkout was not exercised.
- [x] Remove continuous Library animations, make shelf rotation opt-in, and load the HLS player only when an HLS trailer is selected. Headless Chromium reported eight infinite animations at idle before the change and none afterward.
- [x] Restore delivery of Epic and GOG connection updates, add a browser sign-in fallback, and refresh libraries on request and every 15 minutes. Keep installed titles' launch IDs stable across refreshes.
- [x] Add an in-Store cart and Steam checkout view, a Store search fallback for Library misses, and automatic local performance recording for detected games. Use On hold after 60 days by default and preserve an explicit 30-day preference.
- [x] Verify both rebuilt previews and source pages with Chromium, plus Store checkout routing with simulated Steam responses, the sidebar, and browser tabs. The Windows Forms smoke test passed. The separate .NET 8 WinUI build opened the Library and a game page.
- [ ] Measure GPU utilization in native WebView2 during idle, browser playback and Store trailer playback on the same hardware and settings. Verify physical mouse Back and Forward buttons and game detection during a real gaming session.
- [ ] Verify Epic and GOG sign-in and new purchases with authorized accounts, including the browser fallback. Verify an authenticated Steam cart addition and checkout routing with a real Steam account.
- [ ] Connect Activity recordings to Unraid when a session storage endpoint and its authentication are available. Recordings currently use local storage.
- [x] Match Epic and GOG library titles to Steam App IDs for filters and artwork. Cache verified matches by source title. Preserve the original platform, ownership, playtime and launch information. Leave ambiguous matches, add-ons and games with no Steam listing unassigned.
- [x] Show Steam and GOG results for Library search misses, graph recorded playtime by day, and link each title to its latest available performance graph. Use detected sessions to inform Backlog and On hold in the local library.
- [x] Chromium passed Library, sidebar, Store and tab regression checks on the rebuilt frontend and previews. Windows Forms passed its isolated smoke test using `bin/Nexus Launcher Updated.exe` because the running launcher held the original file open. The separate .NET 8 WinUI build opened the Library and a game page.
- [ ] Confirm metadata coverage with a real Epic and GOG library, including unmatched editions and Steam age-gated listings. Verify physical side buttons and signed-in Steam cart additions. Automated tests use simulated provider responses and mouse input.
- [x] Replace sample Store pages with a joint Steam and GOG search. Verify source filters, mixed results, unavailable providers, and a wide Windows viewport. Refresh sidebar filters while Browser or Unraid is open and keep the logo visible with the sidebar closed.
- [x] Give the Nexus cart Steam thumbnails, prices, and icon actions. Test automatic sequential checkout, sign-in, ambiguous offers, HTTPS routing, cart receipt checks, and the browser fallback with mocked Steam responses. Rebuild both previews and verify the Windows Forms and WinUI hosts.
- [ ] Confirm authenticated Steam adds and the reported Access Denied response on the affected Steam account. The Store and checkout tests used simulated responses.
- [x] Restore explicit Home, Steam, and GOG Store tabs. Preserve combined search and Steam’s advanced filters. Show live GOG discovery when mocked Steam requests fail.
- [x] Use the linked Steam App ID throughout matched Epic and GOG game details, including artwork, Store pages, news, reviews, DLC and player charts. Use Steam playtime and achievements when the linked Steam account has them. Keep source launch commands and recordings tied to the original installed title.
- [x] Add an Activity timeline for retained PC readings on one time axis, with separate session bands and visible pauses. Persist reading times for new recordings and estimate times for older retained samples.
- [ ] Recheck live Steam availability and linked game data after the network denial clears. Native catalog requests pause after an access denial or rate limit. Verification uses isolated profiles and mocked or blocked Steam requests.
- [x] Append browser tabs on the right, open extension toolbar popups, and add a tracking blocker under Privacy. Move the Steam cart action below the price and keep public catalog throttling separate from cart requests.
- [x] Simplify Library game pages with compact artwork and a static default accent. Read icons and installer details for non-Steam games when available. Minimize the main Windows launcher on close and embed the Nexus icon in both executables.
- [x] Regenerate both standalone previews and verify them with Chromium. Build the WinForms launcher and build WinUI separately with the Windows .NET 8 SDK. Verify the executable icons and minimize behavior, and run the isolated WebView2 smoke test with separate extension popup and Settings pages and a Steam cart fixture.
- [ ] Verify signed-in Steam cart additions, uBlock Origin itself, the tracking blocker against live sites, and metadata coverage with real non-Steam installations.
- [x] Restore game header wallpaper while keeping the content below it solid. Anchor extension popups under their toolbar buttons. Start the Steam transfer when the Store’s Add to cart button first queues an item.
- [ ] Confirm extension popup placement with uBlock Origin and test a live signed-in Steam transfer. The isolated Windows smoke test uses a local extension and a Steam storefront fixture.
- [x] Add an opt-in Activity backup to the Unraid Docker service. Recordings remain local and the launcher remembers the endpoint and device ID without saving the token.
- [ ] Deploy the service to Unraid and verify a launcher upload through the HTTPS reverse proxy. Plan a separate server dashboard with Docker status and Home Assistant controls to replace the Unraid tab.
- [x] Require authenticated Unraid access at Windows launcher startup. Add URL and setup-token checks, automatic Activity backups, per-PC restore and inventory, and account-wide sync for favorites, collections, notes, ratings, and status. Retain launch arguments and paths locally.
- [x] Replace the duplicate game-page thumbnail with a logo when available. Put the main launcher in the notification area on close and provide Open and Quit actions.
- [x] Deploy the authenticated API to the existing Unraid Compose service after taking a SQLite snapshot. Verify the native WebView2 bridge through a local SSH tunnel, plus automatic backup, library sync, and restore between fresh test profiles against the live service.
- [ ] Enable a permanent private HTTPS route for PCs without an SSH tunnel, and verify sync from a second physical PC.
- [ ] Add weekly and per-PC performance comparisons, including a before/after session view. Replace the Unraid tab with the Server dashboard and add a separate Steam archive inventory for a configured share.
- [x] Show only login at desktop startup. Automatically check the known Unraid tunnel and remembered HTTPS endpoint, and start the configured SSH tunnel if needed.
- [x] Store selected game saves and screenshots on Unraid under the signed-in account, with download for manual restore.
- [x] Verify automatic discovery, sign-in, save upload and restore, and PNG upload and download against live Unraid using the Windows WebView2 launcher. The automated test supplies the restore destination in place of interacting with the Windows file picker and compares the written and downloaded bytes.
- [ ] Verify the restore picker manually with a real game and add optional per-game save-folder mappings and screenshot import.
- [x] Create the private Unraid Nexus share and migrate the database with an integrity check. Store uploaded files as individual files in the share and preserve the original Docker volume for rollback.
- [x] Add per-game save and screenshot folder selection and automatic upload when a detected game process exits. Verify the native launcher against live Unraid using a test process, with byte-identical download and checks of both files on the share.
- [ ] Verify automatic uploads during a real installed game session after selecting its folders on that PC.
- [x] Keep sign-in open on Escape and recover from an unexpected dialog close. Enable username-and-password registration on the private Unraid deployment and verify it live. Keep legacy migration authorization separate.
- [ ] Verify the Server dashboard's DreamView switch against the live Home Assistant entity after provisioning its token and operator. Then add device and scene pinning plus read-only Unraid and Docker status.

### Store presentation update (2026-12-17)
- Native Steam landing now includes featured carousel, screenshot previews and discount shelf; product pages expose official-store and key-reseller comparison views.
- Rebuilt both standalone previews. JavaScript syntax checked. Playwright dependency unavailable in this environment; browser interaction, live price feeds and Windows WebView2 remain unverified. Featured items and discounts come from existing catalog results, not Steam's personalized homepage feed.

### Reseller comparison refinement (2026-12-17)
- Added lowest-price (default), preferred-seller and seller-name sorting, activation-platform filtering and lowest-listed-price labels. Retain the cheapest offer per seller and activation platform; do not imply fees or region eligibility are verified.
- Added `check-resellers.cjs` parser fixture; passed along with JS syntax check. Regenerated both previews. Browser checks blocked by missing Playwright; live Keyfinder and Windows testing remain pending.

### Store update V3
- Added a purchase-area shortcut showing the lowest listed key price and activation platform, with fee caveat; opens the reseller comparison.
- Added arrow/Home/End keyboard navigation to product media thumbnails and narrow purchase layout refinements.
- Native Windows, live pricing and browser interaction remain unverified.

### Store update V4
- Added accessible shelf paging controls, disabled boundary states, improved card hierarchy, focus outlines and reduced-motion handling. Fixed missing asynchronous featured player-count element.
- Syntax and reseller fixture checked; standalone previews rebuilt. Browser, live feeds and native Windows remain unverified.

- V5: official Steam/GOG storefront tabs use existing restricted WebView2; Steam product page comparison injected below purchase area. Native Windows navigation, live pricing and GOG login/checkout unverified. Official price tab shows Steam only. Offline preview opens official sites externally.

- V6: injected Steam comparison now defaults to Steam activation when available, supports platform filtering, displays structured price rows and lowest-listed labels, and links to manual lookup when no offers load. Added fallback insertion anchor and idempotent rendering. JS syntax and existing parser fixture passed; live DOM and Windows testing pending.
- [x] Merge Store V7 source. Keep separate embedded Steam and GOG storefronts, official checkout, and browser fallback. Retain the launcher catalog, wishlist, and price comparisons.
- [x] Move server monitoring and Home Assistant controls into Activity. Add stacked 30-day playtime, per-game artwork, PC readings outside game sessions, gaming and non-gaming averages, and optional session FPS collection through PresentMon. Deploy the rolling Unraid CPU and memory collector.
- [x] Add the News layout with article cards, community feed, Gmail shortcut, and release calendar. Restore game header motion, smooth the Library shelf rotation, and honor extension popup close requests.
- [x] Verify the separate Home Assistant Gaming dashboard shows PC online status, DreamView, and the existing startup automation. Verify the existing Overview is unchanged.
- [ ] Confirm PresentMon FPS readings during a real gaming session, uBlock active-tab behavior, live Reddit availability, and signed-in official Store checkout. The Gmail card is a shortcut. Publisher articles open at their source.

### Offline start (2026-12-28)
- [x] Open the library, launch games and record sessions without signing in or reaching the server. Sign-in is optional, the remembered session reconnects in the background, and offline edits sync afterwards. This replaces the required login at startup.
- [x] Keep recordings the server has not confirmed when the 30-day cleanup runs.
- [x] Chromium passed all check scripts, including the new check-offline.cjs with a simulated Windows host. A Windows WebView2 build with a separate profile opened the installed library with an unreachable server.
- [ ] Start a real game with the server offline, then confirm the sync against live Unraid.
- [x] Make the Windows --test run reliable. The unreliable browser plugin step was removed with the browser.
- [ ] Rebuild WinUI. It was not built for this change.

### Session recording (2026-12-28)
- [x] Record active play beside time open: the game's window is in front and there was keyboard, mouse or XInput input in the last 10 minutes. Older sessions stay unknown and are not counted as zero.
- [x] Confirm backups per session from what was sent, so a session that finishes during an upload or was interrupted is sent again. Split uploads at the server's 5000-session and 8 MiB limits. The server is unchanged.
- [x] When browser storage is full, drop the oldest detailed graphs and retry. Session summaries are kept.
- [ ] Verify active play in a real game, including exclusive fullscreen, a game whose launcher owns the recorded process, anti-cheat, an Xbox controller, and sleep during a session. Controllers without XInput are not detected.
- [ ] Confirm a new session with active play against live Unraid.
- [ ] Build the launcher with this change and run check-active.cs with --window and the Windows --test run. Held back while a game was running.
- [ ] Rebuild WinUI. It was not built for this change.

### Library and Activity only (2026-12-28)
- [x] Add the Luma look as the default theme. Chromium passed every check with it. The Windows executable did not need a rebuild, because only ui files changed.
- [x] Show in Activity why FPS was not recorded, using PresentMon's error output.
- [ ] Confirm FPS readings in a real game after signing out of Windows and back in with the Performance Log Users membership.
- [x] Remove the Store, News and Browser tabs with their carts, reseller prices, extensions, privacy tools and detached windows. Earlier entries about them are history. Links now open in the default browser.
- [x] Chromium passed check.cjs on both source pages and both bundles, plus check-library, check-sidebar, check-server, check-sync and check-offline. The Windows Forms build compiled and passed --test.
- [ ] Click a store link in the running Windows launcher and confirm it opens in the default browser. The --test run does not open links.
- [ ] Rebuild WinUI. It was not built for this change.
- Existing browsing data in %LOCALAPPDATA%\Nexus\Profiles\Web is no longer used and was not deleted.

## Luma glass and page redesign

- [x] Redesigned Library, game page and Activity. Scrollbars are hidden and the page panel scrolls in the Luma look. All Chromium checks passed.
- [x] Blur behind the window, proven by check-glass.ps1 on Windows Server 2022.
- [ ] Look at the glass on Windows 11 with a real graphics card, also while dragging, resizing and maximizing.

### One layout for Library, game page and Activity (2026-12-28)
- [x] Shared artwork stage (ui/stage.js, ui/pages.css), covers that preview games, a bar that keeps tabs and Play in view, and motion that stops while a game records. All Chromium checks passed.
- [ ] Look at it in the Windows launcher with glass on, and with Steam's own artwork and logos, which were blocked in testing.
- [ ] Watch the launch and "Playing now" states with a real game.

### Games menu in Luma (2026-12-28)
- [x] Local connection for Luma's top bar, checked by check-luma.ps1 with a test game, another program and another Windows account.
- [ ] Start a real game from Luma and see it as playing and recorded there.

### Store and Steam profile tabs (2026-12-28)
- [x] Show Steam's own store and community pages in two tabs, in a separate browser profile that cannot message Nexus. check-steam.cjs covers the launcher side with a simulated Windows host. The GitHub build runs --test with NEXUS_TEST_STEAM=1, which opens both live sites signed out and checks blocked addresses, dialogs and switching tabs.
- [ ] Sign in once in Store and confirm it also covers Steam profile and survives a restart.
- [ ] Buy something, including PayPal or a bank confirmation page. Only the addresses in SteamCheckout may lead away from Steam.
- [ ] Try a play or install button on a store page, a full-screen trailer and a display scaled above 100%.

### My stats and Steam tracking on the server (2026-12-28)
- [x] Server keeps daily Steam playtime and achievements and builds a gaming profile. Covered by unraid/test_profile.py with a simulated Steam.
- [x] My stats tab in the shared artwork layout. check-stats.cjs covers it with a simulated server, including a server without the update.
- [x] server-update tested with Docker on Linux: update from the earlier version, undo, undo after the old image was deleted, and going back by itself after a failed build or start. check.ps1 runs the Windows side against a stand-in for ssh.
- [ ] Run the update on the live Unraid server, whose files have not been compared with this repository.
- [ ] Check tracking against the real Steam API, including a private profile.
- [ ] Look at My stats in the Windows launcher with real data.
- [ ] Rebuild WinUI. It was not built for this change.

## Installer and updates

- [x] Installer for the signed-in user, Luma icon, automatic updates with checksum and automatic return to the previous build. installer/check-update.ps1 covers them on Windows Server 2022 with a local stand-in for GitHub.
- [x] The home server's address moved from the code to Settings > Server. Earlier installs take it from SSH's known_hosts when that holds exactly one home address.
- [ ] On the Windows 11 PC: install over the unpacked copy, confirm that sign-ins and the server connection carry over, and that FPS recording works with the bundled PresentMon 2.6.1.
- [x] A real update from GitHub: public build 1 updated itself to build 10 on Windows Server 2022.
- [x] Updates no longer wait for windowless helpers in game folders, a library scan or a recording whose program lost its window. Restart to update names what is running and offers Update anyway.
- [ ] See on the Windows 11 PC, with Luma running, that an update installs from the tray.

### Folders, README and pictures (2026-12-28)
- [x] Sort the files into src, ui, server, installer, tests, tools and docs. All Chromium and server checks passed from the new places, and the earlier WinUI window compiled on GitHub.
- [x] Take the README pictures from the launcher's own pages with made-up games (tools/screenshots.cjs).
- [x] Take the pictures again after the Settings and profile button changes.

### Sorting On hold games (2026-12-28)
- [x] Sort idle games into Completed, Backlog, Endless, Dropped and Archived with a visible reason, without saving or syncing the result. check-sorting.cjs covers the rules, the background lookups, manual statuses and the switch in Settings.
- [x] The first rules put too many games of a real library into Dropped and Backlog, finished ones included. Playtime no longer decides that, and the achievement for the ending counts as finished.
- [ ] Look at the corrected result with a real library, including how long the first round of Steam lookups takes.
- [x] Fade between the library and a game page as a whole and group the Overview into six panels. Every way to open a game was stepped through frame by frame in Chromium.
- [ ] Try the fade in the installed launcher with glass on, and with Steam's own pictures and logos.

### Finding save folders (2026-12-28)
- [x] Find the saves of an installed game with the Ludusavi manifest and back them up without setup. check-saves.cs covers matching, locations that are too broad and restore locations, check-cloud.cjs the page, test_files.py the server. The Windows run on GitHub finds and uploads a planted save.
- [x] Raise the server's limits to 32 MiB a file and 2 GiB an account, and keep ten versions of each automatically saved file.
- [ ] Look at what is found for the games of a real library, and restore one save with the Windows file dialog.

### Sorting by hand (2026-12-28)
- [x] The sidebar stays in place when a game changes category. Move one or several games from the sidebar or the library, with undo. check-moving.cjs covers mouse, keyboard and scroll positions.
- [ ] Try it in the installed launcher, where WebView2 has its own right-click menu setting.
