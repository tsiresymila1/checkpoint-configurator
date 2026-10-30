#!/usr/bin/env bash
set -euo pipefail
DEPLOY_DIR=${1:?Usage: manage.sh /opt/cpg-studio compose-command...}
shift
[[ "$DEPLOY_DIR" =~ ^/[a-zA-Z0-9_./-]+$ ]] || exit 2
RELEASE=$(cat "$DEPLOY_DIR/current-release")
APP_IMAGE=$(cat "$DEPLOY_DIR/current-image")
[[ "$RELEASE" == "$DEPLOY_DIR"/release-* && -f "$RELEASE/compose.yaml" ]] || exit 2
export APP_IMAGE
exec docker compose --project-name cpg-studio --env-file "$DEPLOY_DIR/.env" -f "$RELEASE/compose.yaml" "$@"
