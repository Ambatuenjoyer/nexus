# Nexus server

The optional home server for the [Nexus launcher](../README.md). It backs up your play sessions, shares favorites, notes and statuses between your PCs, stores game saves and screenshots, and tracks Steam playtime for **My stats** while your PC is off. It has no web page of its own.

The container is `ghcr.io/ambatuenjoyer/nexus-server`, for 64-bit Intel and AMD servers.

## Install on Unraid

1. Open **Apps**, search for **nexus-server** and choose **Install**. While it isn't listed there, open a terminal on the server, run the line below, and pick **nexus-server** under **Docker > Add Container > Template**.
   ```bash
   wget -O /boot/config/plugins/dockerMan/templates-user/my-nexus-server.xml https://raw.githubusercontent.com/Ambatuenjoyer/nexus/main/templates/nexus-server.xml
   ```
2. Keep the suggested settings and choose **Apply**. A Steam Web API key is optional and can be added later.
3. Give the server an HTTPS address, as described below.
4. In Nexus on your PC, open **Connections**, enter that address, a username and a password of at least 12 characters, and choose **Create account**.

**The first account is yours, and sign-up closes after it.** Create it right after installing, because until then anyone who can reach the server could. To add someone else, set **Allow more accounts** to 1, let them create their account, and set it back to 0.

### HTTPS address

Nexus sends your password only over HTTPS, so `http://` and the server's IP address don't work. Two ways to get an address:

- **Tailscale**, without opening anything to the internet: install the Tailscale plugin on Unraid and Tailscale on your PC, turn on HTTPS certificates in Tailscale's admin console, and run `tailscale serve --bg --https=8443 http://127.0.0.1:8086` in the server's terminal. The address is `https://<server>.<your tailnet>.ts.net:8443`.
- **A reverse proxy you already use**, such as Nginx Proxy Manager or SWAG: forward a name to port 8086. It must pass GET, POST, PUT, PATCH and OPTIONS, keep the Authorization header, allow request bodies up to 8 MiB, and have a certificate that Windows trusts.

Keep the server inside your home network or VPN. After ten wrong passwords for an account from one address, that address waits 15 minutes. Behind a proxy, everyone shares the proxy's address.

If your PC has SSH access to the server, a tunnel works as well: `ssh -N -L 127.0.0.1:18086:127.0.0.1:8086 root@<server>`, with `http://127.0.0.1:18086` as the address in Nexus. Nexus opens this tunnel by itself when the PC has an SSH key named `nexus-unraid` and the server's address is in **Settings > Server**.

## Install with Docker Compose

Copy [compose.yaml](compose.yaml) to a folder on the server and run `docker compose up -d`. It keeps its data in `data` next to it, or in `NEXUS_DATA_PATH`, and only the server itself can reach the port, so put a reverse proxy in front.

## Settings

| Setting | Meaning |
|---|---|
| Port 8080 in the container | 8086 on the server. Nexus's own SSH tunnel expects 8086 |
| `/data` | Everything the server keeps. Back this folder up while the container is stopped |
| `STEAM_WEB_API_KEY` | Optional [Steam Web API key](https://steamcommunity.com/dev/apikey) for Steam tracking |
| `NEXUS_FILE_STORAGE_MB` | Space for the game saves and screenshots of one account. 2048 when not set |
| `NEXUS_ALLOW_PASSWORD_SIGNUP` | `1` lets anyone who can reach the server create an account |

The server runs as the user who owns the data: Unraid's `nobody` on a new install, or the earlier owner when you bring data along. It starts as root only to find that out. Nothing in the image is secret, and no password or key is preset.

## Move from the earlier Compose version

Accounts, sessions, saves and sign-ins stay, because the new container uses the same folder.

1. In the old container's details, note the folder that is mapped to `/data`, such as `/mnt/cache/Nexus`. Make a copy of it while the container is stopped.
2. Remove the old container, but not its data. Two servers must never use the same folder at once.
3. Install the new one as above and set **Data** to that folder. Keep port 8086, so that your PCs find it at the same address.

A `nexus-token` file is only needed for backups from before accounts existed. If you still have such backups, map it to `/run/secrets/nexus-token`.

## Update

The published container updates like any other: **Docker > Check for Updates** on Unraid, or `docker compose pull && docker compose up -d`. A new one appears when the server changes, and once a month with security fixes for Python and Debian. New versions keep the data.

For a server that still builds its own image with Compose, the **update** folder holds the update. `python server/update/pack.py <file.zip>` packs it with the server files. On the Windows PC that has the `nexus-unraid` SSH key, unpack the zip and open **Update Nexus server**. It finds the running container by its Compose labels, copies the database and the current files to `backups/` in the service folder, builds the new version and checks that it answers. If it doesn't, the earlier version starts again by itself. **Undo last server update** goes back later. Both keep the database, because new versions only add tables. Without Windows, copy the zip's files to the server and run `bash update.sh` or `bash update.sh undo` as root.

## Gaming profile and Steam tracking

`steam_tracker.py` checks Steam every three hours for accounts that turned tracking on in **My stats**, also while the PC is off. It needs a [Steam Web API key](https://steamcommunity.com/dev/apikey) in the `STEAM_WEB_API_KEY` setting, or in a file named `steam-web-api.key` beside the database that only the server's user can read. The key goes only to api.steampowered.com and is never returned to the launcher. The first check sets the starting point. Later growth in a game's total counts as playtime on that day. The Steam profile's game details must be public, or belong to the key's owner. Genres come from the Steam store.

`gaming_profile.py` turns that history and the recorded sessions into the profile. For a Steam game, Steam's count replaces recorded sessions from the starting point on, so nothing is counted twice.

## Stored recordings

The service stores per-device Activity recordings in SQLite. Retrying an upload preserves one record per device, game, and recording start. Later uploads can extend or finish a recording, while archived records stay available after the launcher prunes its local history.

## API

- GET /v1/profile returns the signed-in account's gaming profile. PUT accepts steamId, tracking, timezone, dismiss and restore. Changing steamId clears the earlier account's Steam history.

- GET /healthz reports process availability.
- POST /v1/auth/register accepts username, password, setupToken, and an optional device UUID. Supply the original backup device UUID to transfer its legacy recordings to the new account. The legacy token can no longer read or modify a claimed device.
- POST /v1/auth/login accepts username and password. Both auth endpoints return token and username. Use that token as a bearer credential for account routes. It expires after 30 days.
- POST /v1/auth/setup-check accepts setupToken and verifies it without creating an account.
- GET /v1/devices returns the account's device IDs, labels, recording counts, and optional game inventories. PUT /v1/clients/<lowercase-uuid>/device saves a name and optional inventory containing game IDs, titles, and last-played timestamps.
- PUT /v1/clients/<lowercase-uuid>/activity uploads a sessions array and returns the total retained recording count in the sessions field. GET on the same route returns a sessions array for restore.
- GET /v1/library returns the account's games and collections. PATCH merges changed game fields and entire named collections under those same properties. Set a game field or collection to null to remove it. Syncable game fields are fav, note, status, and rating.

An opt-in long-term playtime dashboard and backups of library tags or notes would build on the same deployment. Game binaries are better suited to a dedicated Unraid share. Use a share for a second copy or for moving installations and keep active games on client storage until each title and drive mapping has been tested. The statistics container only needs access to its own data volume.

A future launcher dashboard could replace the Unraid management tab with server and Docker status plus selected Home Assistant controls. Keep the status integration read-only and use separate credentials for device controls. The Activity backup service does not need the Docker socket or Home Assistant access.

The launcher works without the server and syncs once signed in. Use **Activity → Sync and restore** to check the last successful upload, browse backed-up sessions by PC, and restore them.

**Activity → Cloud files** uploads individually selected game saves and PNG or JPEG screenshots. Files are stored under the signed-in account, with a limit of 32 MiB per file and 2 GiB per account (`NEXUS_FILE_STORAGE_MB`). Each upload is a separate copy. Use **Restore save…** to select the destination in the game’s save folder. Nexus prompts before overwriting an existing file.

Game saves are uploaded automatically when a recorded game closes. Nexus looks up where the game keeps them, as described in [the guide](../docs/guide.md#game-saves). To use another folder, or to add screenshots, open the installed game’s **Properties → Automatic cloud backup**. The first upload includes the existing files. Later uploads check changes from the play session. The server keeps the newest ten versions of each file from an automatic upload, and pending uploads are retried while the launcher is signed in. The server learns the folder inside Documents, AppData or the game, which can include a store's user number, but not the full path or the Windows user name.

`GET /v1/files` lists the files with `maxFile`, the largest file the server takes. A save's `folder` is optional in `POST /v1/files`; only files with a folder are limited to ten versions.

The share contains `nexus.sqlite3` for account, Activity, library, and file metadata, plus `files/<account>/<save-or-screenshot>/<file-id>/<original-name>` for uploaded files. Avoid editing these files directly, since Nexus relies on the database to find them.

## Server statistics and DreamView

The launcher no longer shows server statistics or these switches; the service still answers the requests below for a signed-in Nexus account. To enable its Home Assistant switch, place `dashboard.json` beside the Nexus SQLite database in the backend's `/data` mount:

```json
{
  "operator": "your-nexus-username",
  "homeAssistantUrl": "http://homeassistant.local:8123",
  "dreamview": "switch.your_dreamview_entity"
}
```

In Home Assistant, find the actual DreamView switch in Developer Tools → States. Generate a long-lived access token from the Home Assistant account that will operate the switch. Store only the token in `home-assistant.token` beside `dashboard.json`. Make both files readable by the server's user and set the token file to mode 0600. The backend checks the configured Nexus username before using that token. Keep the Home Assistant credentials outside the launcher.

The same configuration accepts `controllableDevices` for explicitly allowed switches, lights, fans, and input booleans. Use `statusEntities` for read-only binary sensors, sensors, and automations. Use `scenes` for Home Assistant scene entity IDs or `sceneSelectors` for selectors that expose a device’s current scene choices. The Server tab lists supported loaded integrations, including Gmail where installed. Nexus receives integration names and load status only.
