#!/bin/bash
# Checks a built image: a fresh install, sign-up, and data from an earlier version. Usage: check-container.sh <image>
set -euo pipefail
image=$1
work=$(mktemp -d)
name=nexus-check-$$
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; docker run --rm -v "$work:/work" "$image" rm -rf /work/data || true; rm -rf "$work"' EXIT
pass() { echo "ok  $1"; }
fail() { echo "FAILED  $1" >&2; docker logs "$name" >&2 || true; exit 1; }
is() { if [[ $2 == "$3" ]]; then pass "$1"; else fail "$1: expected $3, got $2"; fi; }
as_root() { docker run --rm -v "$work:/work" "$image" "$@"; }
start() {
    docker rm -f "$name" >/dev/null 2>&1 || true
    docker run -d --name "$name" --read-only -p 127.0.0.1::8080 -v "$work/data:/data" "$@" "$image" >/dev/null
    url=http://$(docker port "$name" 8080/tcp | head -1)
    for _ in {1..40}; do curl -sf "$url/healthz" >/dev/null && return; sleep 0.25; done
    fail "the server answers"
}
post() { curl -s -o "$work/reply" -w '%{http_code}' -H 'Content-Type: application/json' -d "$2" "$url$1"; }
owner() { as_root stat -c %u:%g "/work/data/$1"; }
runs_as() { docker exec "$name" awk '/^Uid:/{print $2}' /proc/1/status; }
first='{"username":"first","password":"a long test password"}'
second='{"username":"second","password":"a long test password"}'

# Unraid creates the folder as 99:100, Docker itself as root.
for creator in 99:100 0:0; do
    as_root sh -c "rm -rf /work/data && mkdir /work/data && chown $creator /work/data"
    start
    is "a folder made by $creator runs as Unraid's user" "$(runs_as)" 99
    is "the database belongs to that user" "$(owner nexus.sqlite3)" 99:100
done
is "the first account can be created" "$(post /v1/auth/register "$first")" 201
is "sign-up is closed after that" "$(post /v1/auth/register "$second")" 403
start
is "the account is still there after a new container" "$(post /v1/auth/login "$first")" 200
for _ in {1..10}; do post /v1/auth/login '{"username":"first","password":"wrong"}' >/dev/null; done
is "guessing passwords is stopped" "$(post /v1/auth/login "$first")" 429
start -e NEXUS_ALLOW_PASSWORD_SIGNUP=1
is "sign-up can be opened" "$(post /v1/auth/register "$second")" 201

# Servers from before the published container ran as 65532 in a folder of another user.
as_root sh -c 'chown -R 65532:65532 /work/data && chown 99:100 /work/data && chmod 777 /work/data'
start
is "existing data keeps its owner" "$(runs_as)" 65532
is "existing accounts still work" "$(post /v1/auth/login "$first")" 200
is "the files are still theirs" "$(owner nexus.sqlite3)" 65532:65532
start --user 65532:65532
is "a fixed user works too" "$(post /v1/auth/login "$first")" 200
SECONDS=0
docker stop "$name" >/dev/null
[[ $SECONDS -lt 5 ]] || fail "it stops at once"
pass "it stops at once"
echo PASS
