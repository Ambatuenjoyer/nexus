#!/bin/bash
# Updates the Nexus service on the Unraid host. Run by "Update Nexus server.cmd" over SSH, or by hand:
#   bash update.sh            install the files next to this script
#   bash update.sh undo       go back to the version before the last update
# It backs up the database first and goes back by itself if the new version does not answer.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
files=(server.py server_status.py home_assistant.py gaming_profile.py steam_tracker.py Dockerfile .dockerignore)

stop() { echo "$*" >&2; exit 1; }
compose() { (cd "$app" && docker compose "$@"); }

mapfile -t found < <(docker ps -aq --filter label=com.docker.compose.service=nexus-stats)
[[ ${#found[@]} -eq 1 ]] || stop "Expected one Nexus service on this server, found ${#found[@]}. Nothing was changed."
container=${found[0]}
label() { docker inspect -f "{{index .Config.Labels \"com.docker.compose.$1\"}}" "$container"; }
app=$(label project.working_dir)
export COMPOSE_PROJECT_NAME
COMPOSE_PROJECT_NAME=$(label project)
export COMPOSE_FILE
COMPOSE_FILE=$(label project.config_files | tr , :)
[[ -f "$app/server.py" ]] || stop "The folder of the Nexus service was not found. Nothing was changed."
# Keep the settings the running service was started with, wherever they came from.
export NEXUS_DATA_PATH NEXUS_ALLOW_PASSWORD_SIGNUP
NEXUS_DATA_PATH=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$container")
[[ -d "$NEXUS_DATA_PATH" ]] || stop "The Nexus data folder was not found. Nothing was changed."
NEXUS_ALLOW_PASSWORD_SIGNUP=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$container" | sed -n 's/^NEXUS_ALLOW_PASSWORD_SIGNUP=//p')
image=$(docker inspect -f '{{.Config.Image}}' "$container")
backups="$app/backups"

answers() {
    local id
    for _ in {1..20}; do
        sleep 1.5
        id=$(compose ps -q nexus-stats 2>/dev/null) || continue
        docker exec "$id" python -c "
import urllib.request
urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=3)" 2>/dev/null && return 0
    done
    return 1
}

restore() {
    local from=$1 file
    for file in "${files[@]}"; do
        if [[ -f "$from/$file" ]]; then cp -p "$from/$file" "$app/$file"; else rm -f -- "$app/$file"; fi
    done
    # Docker's clean-up may have deleted the old image; its files are enough to build it again.
    docker tag "$(cat "$from/image")" "$image" 2>/dev/null || compose build --quiet nexus-stats
    compose up -d --no-build --force-recreate nexus-stats
}

if [[ ${1:-} == undo ]]; then
    last=$(cat "$backups/latest" 2>/dev/null) || stop "There is no earlier version to go back to."
    restore "$last"
    answers || stop "The earlier version did not answer. Its files and database copy are in $last"
    echo "The earlier version is running again. Your sessions and history were kept."
    exit 0
fi

for file in "${files[@]}"; do [[ -f "$here/$file" ]] || stop "The update is incomplete: $file is missing. Nothing was changed."; done
[[ $(docker inspect -f '{{.State.Running}}' "$container") == true ]] || stop "The Nexus service is not running. Start it, then run the update again. Nothing was changed."

backup="$backups/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"
echo "Backing up the database..."
copy="backup-$(basename "$backup").sqlite3"
docker exec "$container" python -c "
import sqlite3, sys
source, copy = sqlite3.connect('/data/nexus.sqlite3'), sqlite3.connect(sys.argv[1])
source.backup(copy)
assert copy.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
copy.close()" "/data/$copy" || { rm -f -- "$NEXUS_DATA_PATH/$copy"; stop "The database backup failed. Nothing was changed."; }
mv -- "$NEXUS_DATA_PATH/$copy" "$backup/nexus.sqlite3"
for file in "${files[@]}"; do if [[ -f "$app/$file" ]]; then cp -p "$app/$file" "$backup/$file"; fi; done
docker inspect -f '{{.Image}}' "$container" > "$backup/image"
# A tag keeps Docker's clean-up from deleting the version to go back to.
docker tag "$(cat "$backup/image")" nexus-stats-before-update:latest

echo "Installing the new version..."
for file in "${files[@]}"; do install -m 644 "$here/$file" "$app/$file"; done
if ! compose build --quiet nexus-stats || ! compose up -d --no-build nexus-stats || ! answers; then
    echo "The new version did not start. Going back..." >&2
    restore "$backup"
    answers || stop "The earlier version did not answer either. Everything needed to repair it is in $backup"
    stop "The update failed and the earlier version is running again. Nothing was lost."
fi
echo "$backup" > "$backups/latest"

# The key arrives on standard input, never as an argument that other programs could see.
key="$NEXUS_DATA_PATH/steam-web-api.key"
if [[ ${1:-} == with-key ]]; then
    read -r value || true
    if [[ $value =~ ^[0-9a-fA-F]{32}$ ]]; then
        printf '%s\n' "$value" > "$key.new"
        chown 65532:65532 "$key.new"
        chmod 600 "$key.new"
        mv -f -- "$key.new" "$key"
        echo "Saved the Steam Web API key on your server."
    fi
fi
[[ -f "$key" ]] || echo "No Steam Web API key is saved yet, so Steam tracking waits."
echo "Done. The backup is in $backup"
