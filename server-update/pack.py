# Packs the server update for a PC. Usage: python server-update/pack.py <file.zip>
import sys, zipfile
from pathlib import Path
here = Path(__file__).resolve().parent
server = here.parent / "unraid"
files = [here / name for name in ("Update Nexus server.cmd", "Undo last server update.cmd", "update.ps1", "update.sh")]
files += [server / name for name in ("server.py", "server_status.py", "home_assistant.py", "gaming_profile.py", "steam_tracker.py", "Dockerfile", ".dockerignore")]
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as package:
    for file in files:
        package.write(file, f"Nexus server update/{file.name}")
