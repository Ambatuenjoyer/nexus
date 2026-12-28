# Working on Nexus

The launcher is a Windows Forms window (`src/`) that shows the pages in `ui/` with WebView2. The pages are plain HTML, CSS and JavaScript without a build step.

## Build

On Windows, in the project folder:

```powershell
.\build.ps1
```

It uses the C# compiler that comes with Windows and downloads WebView2 and PresentMon on first use. The result is `bin\Nexus Launcher.exe`. Keep `bin` and `ui` next to each other: the launcher loads the pages from `ui`.

For the setup, install [Inno Setup 6](https://jrsoftware.org/isinfo.php), set `NEXUS_BUILD` to a number, run `build.ps1` and then `installer\Build-Installer.ps1`.

## Check

Run everything from the project folder. The page checks need Node with Playwright and Chromium, and simulate the Windows part and the server. Set `CHROME_PATH` to use another Chromium.

| Check | What it covers |
|---|---|
| `node tests/check.cjs` | Library, navigation and every game page, with sample games |
| `node tests/check-*.cjs` | One area each: library, sidebar, sync, game saves, offline use, recording, My stats, Steam tabs, updates |
| `python -m unittest tests.test_profile tests.test_dashboard tests.test_home_assistant tests.test_accounts tests.test_files` | The server |
| `tests/check-saves.cs` | Which save folders are found. Compile it with `src/SaveFolders.cs` |
| `tests/check-container.sh <image>` | The built container: new install, sign-up, and data from an earlier version |
| `& 'bin\Nexus Launcher.exe' --test` | The real launcher with an isolated profile. The result is in `bin\test.txt`. No sign-in or game starts |
| `tests\check-glass.ps1`, `check-recovery.ps1`, `check-luma.ps1` | The glass window, a lost page coming back, and the connection to Luma |
| `installer\check-update.ps1` | Installing, updating, going back and removing |
| `server\update\check.ps1` | The Windows side of the server update |

The last three rows open windows or change the installed Nexus, so leave them to GitHub, which runs them on every push.

## Release

Every push to `main` that passes all checks becomes a public release, and installed copies update themselves. Work on a branch. Marking a release as a pre-release holds it back for everyone.

The repository is public. Keep home addresses, account names and keys out of it. `installer/check-private.py` stops a build that holds a home address, an email address, a user folder or a secret.

## Tools

- `node tools/screenshots.cjs` takes the pictures in the README with the made-up games from `tools/sample-art.cjs`.
- `python tools/icon.py` draws `ui/orbit.ico` from `ui/orbit.svg`.
- `python tools/build-preview.py --hybrid` packs the pages into one file, `Nexus-Hybrid.html`, that opens in any browser. Without `--hybrid` it packs the older classic layout as `Nexus-Preview.html`. `node tests/check.cjs Nexus-Hybrid.html` tests the file.
- `src/winui/` holds an earlier WinUI 3 window. It shows only the classic preview and is not part of a release. Build it with `dotnet build src/winui/Nexus.csproj -p:Platform=x64`.

What is planned is in [roadmap.md](roadmap.md), what was tested and what still needs a try on a real PC in [tasks.md](tasks.md), where older entries use the file names from before the folders were sorted.
