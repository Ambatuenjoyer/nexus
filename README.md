<h1><img src="ui/orbit.svg" width="34" alt=""> Nexus</h1>

**One launcher for all your PC games. It opens your Steam, Epic, GOG and other games from one library, records how you play, and suggests what to play next.**

[**Download Nexus for Windows**](https://github.com/Ambatuenjoyer/nexus/releases/latest/download/Nexus-Setup.exe)

![The Nexus library: a large picture of the last game with a Play button, recent games below it, and the full list at the side](docs/screenshots/library.jpg)

## What you get

| | |
|---|---|
| **Library** | Installed and owned games in one place, sorted by what you are playing, paused or saving for later. Press Ctrl+K to find a game |
| **Game pages** | Playtime, achievements, notes for the next session, player counts and reviews |
| **Store and Community** | Steam's own store and community pages inside Nexus |
| **Activity** | Records your sessions: time open, active play, FPS, and processor, graphics card and memory use |
| **My stats** | Your habits, genres and streaks, and what to play next. Needs [your own server](server/README.md) |
| **Luma** | Your recent games in the top bar of [Luma](https://github.com/Ambatuenjoyer/Luma), in the same design |

### Game pages

![A game page with playtime, achievements, a chart of the last weeks and a note for the next session](docs/screenshots/game-page.jpg)

### Activity

![Activity: playtime for each of the last 30 days and the most played games](docs/screenshots/activity.jpg)

### My stats

![My stats: a summary of the last 30 days and six suggested games](docs/screenshots/my-stats.jpg)

The pictures show Nexus itself with made-up games and sample numbers.

## Install

1. Download [Nexus-Setup.exe](https://github.com/Ambatuenjoyer/nexus/releases/latest/download/Nexus-Setup.exe) and open it. You need 64-bit Windows. It needs no administrator rights.
2. Windows may warn about it, because Nexus is not signed: **More info**, then **Run anyway**.
3. Nexus finds your installed games by itself. Open **Connections** to add the games you own on Steam, Epic Games and GOG. Steam also needs [a key](docs/guide.md#connections-and-library) for that.

**Updates come by themselves** and never during a game. If a new version does not work, the one before comes back.

Your library, notes and recordings stay on your PC, unless you connect a server of your own.

## Folders

| | |
|---|---|
| [`src`](src) | The Windows program |
| [`ui`](ui) | The pages it shows |
| [`server`](server) | The optional home server for sync, backups and My stats |
| [`installer`](installer) | The setup and its update check |
| [`templates`](templates) | The Unraid entry for the server |
| [`tests`](tests) | Checks that run before every release |
| [`tools`](tools) | Screenshots, icon and browser preview |
| [`docs`](docs) | [How Nexus works](docs/guide.md), [building and testing](docs/development.md), [roadmap](docs/roadmap.md) |

## Licence

Nexus is free software under the [AGPL-3.0](LICENSE). You may use, change and share it. Share changed versions under the same licence, with their source code. It includes:

- Icons: [Lucide](installer/licenses/Lucide-LICENSE.txt), ISC
- FPS readings: [PresentMon](installer/licenses/PresentMon-LICENSE.txt) by Intel, MIT
