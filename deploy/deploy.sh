#!/usr/bin/env bash
set -euo pipefail
umask 077

DEPLOY_DIR=${1:?Usage: deploy.sh /absolute/deploy/path image@sha256:digest ghcr-user source-url}
IMAGE=${2:?An immutable image digest is required}
REGISTRY_USER=${3:?GHCR username is required}
SOURCE_URL=${4:?GitHub source URL is required for scoped cleanup}
RELEASE_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ "$DEPLOY_DIR" =~ ^/[a-zA-Z0-9_./-]+$ ]] || { echo 'Invalid deployment path.' >&2; exit 2; }
[[ "$IMAGE" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]] || { echo 'Use an immutable GHCR digest.' >&2; exit 2; }
[[ "$SOURCE_URL" =~ ^https://github\.com/[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$ ]] || exit 2
[[ -f "$DEPLOY_DIR/.env" ]] || { echo 'Create the server .env before deployment.' >&2; exit 2; }
command -v flock >/dev/null
exec 9>"$DEPLOY_DIR/deploy.lock"
flock -n 9 || { echo 'Another deployment is already running.' >&2; exit 75; }

DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'rm -f -- "$DOCKER_CONFIG/config.json"; rmdir -- "$DOCKER_CONFIG" 2>/dev/null || true' EXIT
IFS= read -r REGISTRY_TOKEN
printf '%s' "$REGISTRY_TOKEN" | docker login ghcr.io --username "$REGISTRY_USER" --password-stdin
unset REGISTRY_TOKEN

compose() {
  local image=$1 release=$2
  shift 2
  APP_IMAGE="$image" docker compose --project-name cpg-studio --env-file "$DEPLOY_DIR/.env" -f "$release/compose.yaml" "$@"
}

PREVIOUS_RELEASE=$RELEASE_DIR
if [[ -f "$DEPLOY_DIR/current-release" ]]; then
  candidate=$(cat "$DEPLOY_DIR/current-release")
  [[ "$candidate" == "$DEPLOY_DIR"/release-* && -f "$candidate/compose.yaml" ]] || { echo 'Invalid previous release path.' >&2; exit 2; }
  PREVIOUS_RELEASE=$candidate
fi
CURRENT_CONTAINER=$(compose "$IMAGE" "$PREVIOUS_RELEASE" ps --quiet app)
PREVIOUS_IMAGE=''
if [[ -n "$CURRENT_CONTAINER" ]]; then
  PREVIOUS_IMAGE=$(docker inspect --format '{{.Config.Image}}' "$CURRENT_CONTAINER")
fi

# Pull first: a registry failure leaves the running version untouched.
compose "$IMAGE" "$RELEASE_DIR" pull
if [[ -n "$CURRENT_CONTAINER" ]]; then
  docker exec "$CURRENT_CONTAINER" python -c '
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
source=Path("/data/studio.sqlite")
if source.exists():
    backup=source.parent/"backups"/("predeploy-"+datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+".sqlite")
    backup.parent.mkdir(exist_ok=True)
    with sqlite3.connect(source) as live, sqlite3.connect(backup) as target:
        live.backup(target)
    print("SQLite backup completed.")
'
fi

if ! compose "$IMAGE" "$RELEASE_DIR" up --detach --wait --wait-timeout 180 --remove-orphans; then
  compose "$IMAGE" "$RELEASE_DIR" logs --tail 100 app >&2 || true
  if [[ -n "$PREVIOUS_IMAGE" ]]; then
    echo 'Health check failed; attempting the previous image.' >&2
    compose "$PREVIOUS_IMAGE" "$PREVIOUS_RELEASE" up --detach --wait --wait-timeout 180 --remove-orphans || {
      echo 'Automatic image rollback failed. Inspect logs and the database backup.' >&2
      exit 1
    }
  fi
  exit 1
fi

if [[ -n "$PREVIOUS_IMAGE" ]]; then printf '%s\n' "$PREVIOUS_IMAGE" > "$DEPLOY_DIR/previous-image"; fi
printf '%s\n' "$IMAGE" > "$DEPLOY_DIR/current-image.tmp"
mv -- "$DEPLOY_DIR/current-image.tmp" "$DEPLOY_DIR/current-image"
printf '%s\n' "$RELEASE_DIR" > "$DEPLOY_DIR/current-release.tmp"
mv -- "$DEPLOY_DIR/current-release.tmp" "$DEPLOY_DIR/current-release"

# Application images only, after health succeeds. No container/volume/system prune.
docker image prune --all --force --filter "label=org.opencontainers.image.source=$SOURCE_URL" --filter 'until=168h' || {
  echo 'Deployment is healthy; image cleanup could not finish.' >&2
}
echo 'CPG Studio deployment is healthy.'
