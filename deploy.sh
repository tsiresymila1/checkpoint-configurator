#!/usr/bin/env bash
set -Eeuo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
image_tag="${1:-master}"
environment_file="${2:-$project_root/.env.vps}"
[[ "$image_tag" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$ ]] || { echo 'Invalid image tag.' >&2; exit 1; }
[[ -f "$environment_file" ]] || { echo "Missing environment file: $environment_file" >&2; exit 1; }
environment_file="$(cd -- "$(dirname -- "$environment_file")" && pwd)/$(basename -- "$environment_file")"
command -v docker >/dev/null
cd "$project_root"
mkdir -p .cpg-studio
chmod 700 .cpg-studio
export CPG_ENV_FILE="$environment_file"
export CPG_IMAGE_TAG="$image_tag"
export CPG_UID="$(id -u)" CPG_GID="$(id -g)"
[[ "$CPG_UID" != 0 ]] || { echo 'Run this script as the non-root deployment account.' >&2; exit 1; }
compose=(docker compose --env-file "$environment_file" -f "$project_root/docker-compose.vps.yml")
trap '"${compose[@]}" logs --tail 100 app >&2 || true' ERR

"${compose[@]}" config --quiet
"${compose[@]}" pull app
"${compose[@]}" up --detach --no-build --pull never --force-recreate --wait --wait-timeout 120 app
# Only old unused images from this application; never prune data or other apps.
docker image prune --all --force --filter 'label=org.opencontainers.image.source=https://github.com/tsiresymila1/checkpoint-configurator' --filter 'until=72h' || true
"${compose[@]}" ps
echo "CPG Studio deployed: $image_tag"
