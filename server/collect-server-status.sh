#!/bin/bash
# Run on the Unraid host. The web service never needs the Docker socket.
set -euo pipefail
umask 077

output=${NEXUS_STATUS_PATH:-/mnt/cache/Nexus/server-status.json}
work=$(mktemp -d)
next=$(mktemp "$(dirname "$output")/.server-status.XXXXXXXX")
trap 'rm -f -- "$next"; rm -rf -- "$work"' EXIT

ini_value() {
    awk -v key="$2" '
      tolower(substr($0,1,index($0,"=")-1))==tolower(key) {
        value=substr($0,index($0,"=")+1)
        sub(/^"/,"",value); sub(/"\r?$/,"",value); print value; exit
      }' "$1" 2>/dev/null || true
}

name=$(ini_value /var/local/emhttp/var.ini NAME)
version=$(ini_value /etc/unraid-version version)
array=$(ini_value /var/local/emhttp/var.ini mdState)
clock=$(date +%s)000
read -r cpu_total cpu_idle < <(awk '/^cpu /{sum=0; for(i=2;i<=9;i++)sum+=$i; print sum,$5+$6; exit}' /proc/stat)
ram=$(awk '/^MemTotal:/{total=$2} /^MemAvailable:/{free=$2} END{if(total) printf "%d",100*(total-free)/total;else print "null"}' /proc/meminfo)
if [[ -f "$output" ]]; then
    jq '{clock:.unraid.cpuClock,history:(.unraid.history//[])}' "$output" > "$work/previous" 2>/dev/null || echo '{}' > "$work/previous"
else
    echo '{}' > "$work/previous"
fi
jq --argjson at "$clock" --argjson total "$cpu_total" --argjson idle "$cpu_idle" --argjson ram "$ram" '
  ((.clock.total // 0) as $last | (if $last>0 and $last<$total
    then ((100*(($total-$last)-($idle-(.clock.idle // 0)))/($total-$last))|round|[0,.]|max|[100,.]|min)
    else null end)) as $cpu
  | {cpuClock:{total:$total,idle:$idle},history:(((.history//[])+[{at:$at,cpu:$cpu,ram:$ram}])[-60:])}
' "$work/previous" > "$work/telemetry"

# Report the aggregate user share and each mounted disk/pool only once.
df -kPl 2>/dev/null |
    awk 'NR > 1 && $6 ~ /^\/mnt\/[^/]+$/ && $6 !~ /^\/mnt\/(user0|disks|remotes|addons|rootshare)$/ &&
         $1 !~ /^(tmpfs|devtmpfs)$/ {print substr($6,6),$2,$3,$4}' |
    jq -Rn '[inputs | split(" ") | {name:.[0],total:(.[1]|tonumber*1024),used:(.[2]|tonumber*1024),free:(.[3]|tonumber*1024)}]' > "$work/storage"

if docker ps -a --format '{{json .}}' > "$work/docker-lines" 2>/dev/null; then
    jq -s '{available:true,containers:map({
      name:.Names,image:.Image,state:.State,status:.Status,
      health:(if (.Status | test("\\((healthy|unhealthy|health: starting)\\)"))
              then (.Status | capture("\\((?<value>healthy|unhealthy|health: starting)\\)").value)
              else null end)
    }) | sort_by(.name)}' "$work/docker-lines" > "$work/docker"
else
    printf '%s\n' '{"available":false,"containers":[]}' > "$work/docker"
fi

archive=${NEXUS_ARCHIVE_PATH:-}
if [[ -n "$archive" && -d "$archive/steamapps" ]]; then archive="$archive/steamapps"; fi
archive_available=false
: > "$work/archive-lines"
if [[ -n "$archive" && -d "$archive" ]]; then
    archive_available=true
    shopt -s nullglob
    for manifest in "$archive"/appmanifest_*.acf; do
        [[ -f "$manifest" && ! -L "$manifest" ]] || continue
        appid=${manifest##*/appmanifest_}
        appid=${appid%.acf}
        [[ "$appid" =~ ^[0-9]+$ ]] || continue
        title=$(awk -F '"' 'tolower($2)=="name" {print $4; exit}' "$manifest")
        bytes=$(awk -F '"' 'tolower($2)=="sizeondisk" {print $4; exit}' "$manifest")
        [[ "$bytes" =~ ^[0-9]+$ ]] || bytes=0
        mtime=$(stat -c %Y -- "$manifest")
        jq -cn --arg id "$appid" --arg name "${title:-Steam app $appid}" --arg bytes "$bytes" \
            --argjson mtime "$mtime" '{appId:$id,name:$name,bytes:($bytes|tonumber),modifiedAt:($mtime*1000)}' >> "$work/archive-lines"
    done
fi

jq -n --arg name "${name:-$(hostname)}" --arg version "$version" --arg array "$array" \
    --argjson updatedAt "$clock" --argjson archiveAvailable "$archive_available" \
    --slurpfile storage "$work/storage" --slurpfile docker "$work/docker" --slurpfile games "$work/archive-lines" --slurpfile telemetry "$work/telemetry" \
    '{updatedAt:$updatedAt,unraid:({name:$name,version:$version,array:$array,storage:$storage[0]}+$telemetry[0]),
      docker:$docker[0],archive:{available:$archiveAvailable,games:($games|sort_by(.name))}}' > "$next"
chmod 0640 "$next"
chown 65532:65532 "$next"
mv -f -- "$next" "$output"
