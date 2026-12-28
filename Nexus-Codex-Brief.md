# Nexus | Personal Windows gaming library

## First assignment for Codex

Implement milestone 1 below in the current repository. Inspect existing instructions and files first. Preserve existing work. Start with a short plan, then build, test and document the working path. Keep future milestones in the backlog. Do not deploy to the live server or change existing containers. Provide a Compose example, a Windows setup guide and reproducible verification steps. Report which tests actually ran and identify anything requiring Windows, hardware or account access. Never present sample data as live.

## Product and constraints

One user, Windows 11, and a home Unraid server that also runs other containers. Confirm actual share paths, free space, available ports, Unraid version and cache pool before deployment. Assume neither a GPU on Unraid nor dedicated resources. Keep all games launchable locally whenever their own storefront allows offline play.

Primary user journeys in order of frequency

1. Open the library, resume a game or type a few letters and launch.
2. Decide what to play by progress, available time, installation status and genre.
3. Review a session, achievement progress or save backup.
4. Discover a release or decide if a sale is worth it.

## Screen contract

- Open Library by default. Keep Library, Store, Wishlist, News and Activity in a collapsible left pane. Put the Steam profile behind the avatar. Group Appearance, Plugins, Integrations and Server under Settings. Home can be an optional start page later.
- Keep a search box visible across screens. Ctrl+K focuses it. Match titles, aliases and abbreviations. Rank exact matches ahead of prefixes, then fuzzy matches. Group installed games above other matches within a rank. Do not let a storefront search bury local matches. Enter opens details, Ctrl+Enter launches the preferred installed copy, Escape closes results. Never launch an ambiguous match automatically.
- Default Library shows a compact Continue row of up to four recently played games, followed by the library. Hide that row when filtering or searching. Show All, Playing, Paused, Want to play, Backlog and Completed as quick views. More contains Replaying, On hold, Dropped, Endless and Archived. Derive Never played and All achievements separately. Allow manual completion independent of achievements.
- Put result count, sort, filter and grid/list toggle on a single toolbar when space permits. Show every applied filter as a removable chip with Clear all. Combine options within a facet with OR and across facets with AND. Preserve scroll, focus, filter and sort on Back. Make empty states explain the cause. Offer Search all games if a filter hides a match.
- Grid cards show cover, title and one context-dependent detail such as last played or estimated main story time. Provide a keyboard-accessible Play action. List columns are configurable. Offer saved views such as Installed + Backlog + Main story under 10h. Unknown duration is distinct from zero.
- Game header shows Play or Install, preferred platform, status, playtime and last played. Overview holds summary, player count with scope and timestamp, tags, completion estimates, DLC and a short achievement preview. Secondary tabs are Achievements, Performance and Activity. Group saves, mods, media, notes, updates and community links under More. Use deep links where native data is unavailable.
- Use WinUI system typography, spacing, focus cues and theme resources. Keep Mica on the window background and use a solid fallback. Respect contrast themes, text scaling and reduced motion. Label every icon action for screen readers. Avoid color-only status indicators, autoplay video and hover-only commands. Test narrow windows, 125% and 150% scaling, keyboard-only navigation and missing art.

## Milestone 1 | Launch a game and see its session on Unraid

Use C# with WinUI 3 and MVVM, a portable domain library, SQLite for local state, ASP.NET Core for the server and PostgreSQL in Docker Compose. Separate Windows-only adapters so domain and server tests run on Linux. Start with two containers. Defer extra services until needed.

1. Read installed Steam games from local library manifests, including secondary libraries. Handle missing drives and malformed entries without losing the previous import. Allow a manually added executable. Use stable platform identifiers and separate game, ownership and installation records. Allow manual merge and split. Never merge by title alone.
2. Implement the working Library, search, progress status, installed toggle, sorting and game details. Hide unbuilt sections. Launch Steam titles via their official client with a validated numeric app ID. Manual shortcuts use explicitly selected local executables. Never execute server-supplied commands.
3. Support a configured game executable for session detection. Monitor the actual game process, including launches outside Nexus while the agent runs. Do not time the lifetime of Steam. Distinguish launcher handoff, cancelled launch, crash and process exit. Store UTC timestamps and monotonic elapsed time. Persist a heartbeat for interrupted sessions. Mark uncertain end times. Allow correction.
4. Commit session and pending sync event in one SQLite transaction. Upload to an authenticated PUT /v1/sessions/{sessionId} with device ID, game ID, start, end, duration and revision. Enforce unique session IDs and reject stale edits. Retry with bounded exponential backoff and jitter. Mark delivered only after acknowledgement. Report queued count, last success and actionable errors under Server. Include an authenticated recent sessions endpoint to verify persistence independently of the PC.
5. Keep the API private to the LAN or VPN with TLS for real credentials. Use Windows Credential Manager for the client token. Keep secrets out of Git and logs. Keep PostgreSQL internal to Compose. Use dedicated persistent storage and configurable host port. No Docker socket, host admin key or broad mount of the array. Include migrations, health checks and a tested backup/restore procedure using a disposable database.

### Required checks

- Import fixture libraries twice without duplicates. Verify missing manifests, duplicate titles, Unicode names and offline drives.
- Search a generated 5,000-game collection and measure input-to-results latency. Target under 100 ms warm on the target PC. Virtualize scrolling and fetch covers lazily.
- Find a game hidden by filters, clear them and launch using only the keyboard. Return from details without losing position.
- Run a test executable with the server offline. Close it, restart the client and reconnect. Simulate a lost acknowledgement and verify exactly one server session even after retries. Restart the containers and verify persistence.
- Reject unauthorized requests. Verify no token appears in logs. Confirm game launch does not wait for the network.

## Later milestones

### 2. Accounts and enrichment

Add GOG and Epic first. Evaluate Playnite as an optional import bridge if maintaining account connectors proves expensive. Add Ubisoft Connect, XIVLauncher as a launch target, and EA only if confirmed. Track integration capabilities separately for installed discovery, owned library, install, launch, achievements and playtime. Preserve source IDs and manual overrides.

Use IGDB for metadata and duration estimates where present. Use permitted Steam interfaces for profile, friends, owned titles, achievement timestamps, rarity, playtime and current Steam player count. Show source scope, missing permissions and last refresh. Link to Steam for chat, inventory, badges, guides, Workshop, discussions, market and checkout when required. Never collect platform passwords.

Maintain separate local sessions and platform lifetime snapshots. Never sum overlapping totals. Start with platform lifetime and separately label sessions tracked on this PC. Provide an activity heatmap, annual report, goals, completion stats, cost per hour and an optional AFK estimate.

### 3. Performance and saves

Use PresentMon on Windows for supported processes. Add optional hardware sensors for CPU, GPU, VRAM, RAM, clocks, power and temperatures. Record available driver, resolution and game version context. Missing measurements are unknown. Show median frametime, average FPS, a precisely defined 1% low and a frametime graph. Compare like-for-like sessions and flag correlations only. Benchmark capture overhead on the target system.

Batch one-second summaries locally and sync after play. Retain raw frame captures only for opt-in benchmarks with a configurable retention limit. Avoid per-frame writes to Unraid. Label component energy estimates separately from wall power. Add versioned saves and configuration backups with checksums, conflict review, restore previews and retention. Keep backups separate from live cloud-sync directories. Verify restores before automatic cleanup.

### 4. Personalization and Windows

Theme Manager supports System, Light, Dark and validated JSON theme packs. Provide previews, reset, export and automatic rollback. No scripts or arbitrary XAML in themes. Plugin Manager lists versions, compatibility, requested access, errors and enable/disable controls. Start with trusted built-ins. Define contracts for game sources, metadata, prices, notifications and post-session actions. Isolate third-party code in separate restricted processes before claiming enforceable permissions. Provide safe mode and rollback after startup failures.

Add a tray menu, taskbar Jump List, optional Start shortcuts, configurable global search shortcut, notifications and controller mode. Add reversible per-game actions for audio, display, lighting and downloads. Restore previous state after abnormal exits. Keep each integration optional.

### 5. Store, news and home automation

Default to Germany and EUR, editable. Compare official offers and keyshops separately. Check actual provider coverage for Eneba and Instant Gaming before displaying offers. Track edition, activation platform, region, fees and timestamps. Flag unknown final prices. Use GG.deals and IsThereAnyDeal within access limits. Link to SteamDB for further research. Track price thresholds, historical lows, bundles, free weekends, DLC, subscriptions and budget. Deduplicate alerts.

Run scheduled refreshes on Unraid with rate limits and caching. Rank releases and patch notes using explicit preferences, ratings, completion and play history. Include Why shown, mute, spoiler controls and a chronological feed. Add a mobile dashboard, ntfy alerts and opt-in MQTT for Home Assistant. Publish session state changes and sparse summaries only. Keep optional read-only Unraid host monitoring separate from Nexus sync. Defer archives and other large transfers while gaming or streaming.

## Design references

- [Microsoft NavigationView](https://learn.microsoft.com/windows/apps/design/controls/navigationview)
- [Microsoft contrast themes](https://learn.microsoft.com/en-us/windows/apps/design/accessibility/high-contrast-themes)
- [Nielsen Norman Group on progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/)
- [Baymard on visible applied filters](https://baymard.com/research-articles/how-to-design-applied-filters)
