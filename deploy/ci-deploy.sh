#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${SSH_HOST:?Set the DEPLOY_HOST repository variable}"
: "${SSH_USER:?Set the DEPLOY_USER repository variable}"
: "${SSH_PRIVATE_KEY:?Set the production SSH_PRIVATE_KEY secret}"
: "${SSH_KNOWN_HOSTS:?Set the verified SSH_KNOWN_HOSTS secret}"
: "${IMAGE:?Image digest is required}"
: "${GHCR_TOKEN:?Registry token is required}"
: "${GHCR_USER:?Registry user is required}"
: "${SOURCE_URL:?Source URL is required}"
SSH_PORT=${SSH_PORT:-22}
DEPLOY_DIR=${DEPLOY_DIR:-apps/cpg-studio}
[[ "$SSH_HOST" =~ ^[a-zA-Z0-9.-]+$ && "$SSH_USER" =~ ^[a-z_][a-z0-9_-]*$ ]] || exit 2
[[ "$SSH_PORT" =~ ^[0-9]+$ ]] && ((10#$SSH_PORT>0 && 10#$SSH_PORT<65536)) || exit 2
[[ "$DEPLOY_DIR" =~ ^/?[a-zA-Z0-9_./-]+$ && "$DEPLOY_DIR" != / && "$DEPLOY_DIR" != *..* ]] || exit 2
[[ "$IMAGE" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]] || exit 2
[[ "$SOURCE_URL" =~ ^https://github\.com/[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$ && "$GHCR_USER" =~ ^[a-zA-Z0-9_.-]+(\[bot\])?$ ]] || exit 2
[[ "${GITHUB_SHA:-}" =~ ^[a-f0-9]{40}$ ]] || exit 2
[[ "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]] || exit 2
SSH_TEMP=$(mktemp -d)
trap 'rm -f -- "$SSH_TEMP/key" "$SSH_TEMP/known_hosts"; rmdir -- "$SSH_TEMP" 2>/dev/null || true' EXIT
printf '%s\n' "$SSH_PRIVATE_KEY" > "$SSH_TEMP/key"
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$SSH_TEMP/known_hosts"
chmod 600 "$SSH_TEMP/key" "$SSH_TEMP/known_hosts"
OPTS=(-i "$SSH_TEMP/key" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$SSH_TEMP/known_hosts" -o ConnectTimeout=15)
DEST="$SSH_USER@$SSH_HOST"
if [[ "$DEPLOY_DIR" != /* ]]; then
  REMOTE_HOME=$(ssh "${OPTS[@]}" -p "$SSH_PORT" "$DEST" 'printf "%s" "$HOME"')
  [[ "$REMOTE_HOME" =~ ^/[a-zA-Z0-9_./-]+$ ]] || exit 2
  DEPLOY_DIR="$REMOTE_HOME/$DEPLOY_DIR"
fi
RELEASE="$DEPLOY_DIR/release-$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
ssh "${OPTS[@]}" -p "$SSH_PORT" "$DEST" "mkdir -p -- '$RELEASE'"
scp "${OPTS[@]}" -P "$SSH_PORT" deploy/compose.yaml deploy/Caddyfile deploy/deploy.sh deploy/manage.sh "$DEST:$RELEASE/"
# The short-lived token travels only over SSH stdin, never as a command argument.
printf '%s\n' "$GHCR_TOKEN" | ssh "${OPTS[@]}" -p "$SSH_PORT" "$DEST" \
  "bash '$RELEASE/deploy.sh' '$DEPLOY_DIR' '$IMAGE' '$GHCR_USER' '$SOURCE_URL'"
