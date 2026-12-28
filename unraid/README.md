# Nexus Activity backup for Unraid

## Server statistics and DreamView

The launcher no longer shows server statistics or these switches; the service still answers the requests below for a signed-in Nexus account. To enable its Home Assistant switch, place `dashboard.json` beside the Nexus SQLite database in the backend's `/data` mount:

```json
{
  "operator": "your-nexus-username",
  "homeAssistantUrl": "http://homeassistant.local:8123",
  "dreamview": "switch.your_dreamview_entity"
}
```

In Home Assistant, find the actual DreamView switch in Developer Tools → States. Generate a long-lived access token from the Home Assistant account that will operate the switch. Store only the token in `home-assistant.token` beside `dashboard.json`. Make both files readable by container UID 65532 and set the token file to mode 0600. The backend checks the configured Nexus username before using that token. Keep the Home Assistant credentials outside the launcher.

The same configuration accepts `controllableDevices` for explicitly allowed switches, lights, fans, and input booleans. Use `statusEntities` for read-only binary sensors, sensors, and automations. Use `scenes` for Home Assistant scene entity IDs or `sceneSelectors` for selectors that expose a device’s current scene choices. The Server tab lists supported loaded integrations, including Gmail where installed. Nexus receives integration names and load status only.

The service stores per-device Activity recordings in SQLite. Retrying an upload preserves one record per device, game, and recording start. Later uploads can extend or finish a recording, while archived records stay available after the launcher prunes its local history.

## Deploy

1. Copy this directory to a private directory on the Unraid host. Generate a token with `umask 077; openssl rand -hex 32 > nexus-token` and grant container UID 65532 read access with `chown 65532:65532 nexus-token`.
2. Create a private, pool-only **Nexus** share and give UID 65532 read and write access to its directory. Compose uses `/mnt/cache/Nexus` by default. Set `NEXUS_DATA_PATH` to the direct pool path when the pool has a different name. Run `docker compose up -d --build`. The example binds the service to 127.0.0.1:8086. Send HTTPS traffic from a trusted reverse proxy to that loopback address, or connect a containerized proxy and the service on a private Docker network and remove the published port.
3. Check GET /healthz through the HTTPS endpoint. For a private installation, set `NEXUS_ALLOW_PASSWORD_SIGNUP=1` before starting Compose to allow users to create accounts with a username and a password of at least 12 characters. This setting defaults to off. Use the account to back up and restore Activity or sync library settings.

The proxy should pass OPTIONS, GET, POST, PUT, and PATCH, preserve Authorization, allow request bodies up to 8 MiB, and serve a certificate trusted by Windows. Restrict access to your LAN or private VPN and configure rate limits for the account endpoints at the proxy. The setup token grants account creation and access to legacy backups without an owner. Share it only with trusted users. Back up the Nexus share with the service stopped and retain the setup token separately.

## Update

**server-update** holds the update for a running service. `python server-update/pack.py <file.zip>` packs it with the server files. On the Windows PC that has the `nexus-unraid` SSH key, unpack the zip and open **Update Nexus server**. It finds the running container by its Compose labels, copies the database and the current files to `backups/` in the service folder, builds the new version and checks that it answers. If it doesn't, the earlier version starts again by itself. **Undo last server update** goes back later. Both keep the database, because new versions only add tables. Without Windows, copy the zip's files to the server and run `bash update.sh` or `bash update.sh undo` as root.

## Gaming profile and Steam tracking

`steam_tracker.py` checks Steam every three hours for accounts that turned tracking on in **My stats**, also while the PC is off. It needs a [Steam Web API key](https://steamcommunity.com/dev/apikey) in `steam-web-api.key` beside the database, readable by UID 65532 and with mode 0600. The key goes only to api.steampowered.com and is never returned to the launcher. The first check sets the starting point. Later growth in a game's total counts as playtime on that day. The Steam profile's game details must be public, or belong to the key's owner. Genres come from the Steam store.

`gaming_profile.py` turns that history and the recorded sessions into the profile. For a Steam game, Steam's count replaces recorded sessions from the starting point on, so nothing is counted twice.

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

The Windows launcher opens without the server and syncs once signed in. Open the sign-in from **Connections** or **Activity → Sync and restore**. Use **Test connection** to check the URL. Sign in with a username and password. The deployment token remains a server-side credential for authorized legacy migration and is separate from the launcher sign-in. After signing in, use **Activity → Sync and restore** to check the last successful upload, browse backed-up sessions by PC, and restore them.

On a PC with SSH access to the Unraid host, forward a loopback port with `ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18086:127.0.0.1:8086 root@your-unraid-host`. Keep the tunnel running and enter `http://127.0.0.1:18086` in Nexus. Traffic outside the PC travels through SSH. Use private HTTPS for PCs that do not have SSH access.

On the configured Windows PC, Nexus checks the existing tunnel and can start it with the installed `nexus-unraid` SSH key and known host. It also checks a previously saved HTTPS URL. New PCs can enter a private HTTPS URL on the login screen.

**Activity → Cloud files** uploads individually selected game saves and PNG or JPEG screenshots. Files are stored under the signed-in account, with a 5 MiB limit per file and 256 MiB per account. Each upload is a separate copy. Use **Restore save…** to select the destination in the game’s save folder. Nexus prompts before overwriting an existing file.

For automatic uploads, open an installed game’s **Properties → Automatic cloud backup**, then select its save and screenshot folders. Keep automatic game recording enabled so Nexus can detect when the process exits. The first upload includes existing eligible files in the selected folders. Later uploads check changes from the play session. Identical versions are reused, and pending uploads are retried while the launcher is signed in. Folder paths are PC-specific and stay on that PC.

The share contains `nexus.sqlite3` for account, Activity, library, and file metadata, plus `files/<account>/<save-or-screenshot>/<file-id>/<original-name>` for uploaded files. Avoid editing these files directly, since Nexus relies on the database to find them.
