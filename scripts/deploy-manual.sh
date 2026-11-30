#!/usr/bin/env bash
# Manual deployment, for when GitHub Actions cannot run (billing, outage). It does what the workflow does: validate, build
# the image, put it on the server, back the database up, recreate the container, check the site.
# Needs: Docker running here, the SSH host "cpg-ovh" in ~/.ssh/config, and the commit pushed to master.
# Usage: bash scripts/deploy-manual.sh [--skip-tests]
set -Eeuo pipefail
cd "$(dirname "$0")/.."
host="${DEPLOY_SSH_HOST:-cpg-ovh}"
site="${DEPLOY_SITE:-https://cpg-studio.omni-point.ca}"
image="ghcr.io/tsiresymila1/checkpoint-configurator"
sha="$(git rev-parse HEAD)"
git diff --quiet HEAD -- || { echo "Uncommitted changes: commit first (the image is built from the working tree)." >&2; exit 1; }
git fetch -q origin master
[[ "$(git rev-parse origin/master)" == "$sha" ]] || { echo "HEAD is not origin/master: push first." >&2; exit 1; }

if [[ "${1:-}" != "--skip-tests" ]]; then
  node --test tests/*.test.mjs
  .venv/Scripts/python.exe -m pytest tests -q -p no:cacheprovider 2>/dev/null || .venv/bin/python -m pytest tests -q -p no:cacheprovider
fi

echo "== build $sha"
docker build --platform linux/amd64 --build-arg VCS_REF="$sha" -t "$image:$sha" .
echo "== ship to $host (several minutes)"
docker save "$image:$sha" | gzip -1 | ssh -o BatchMode=yes -o ServerAliveInterval=30 "$host" 'gunzip | docker load'
echo "== deploy"
ssh -o BatchMode=yes "$host" "set -e; cd ~/apps/studio; bash deploy/backup.sh >/dev/null 2>&1 || cp .cpg-studio/studio.sqlite .cpg-studio/studio.sqlite.before-\$(date +%s); git pull --ff-only origin master | tail -1
export CPG_ENV_FILE=\"\$PWD/.env.vps\" CPG_IMAGE_TAG=$sha CPG_UID=\$(id -u) CPG_GID=\$(id -g)
c=\"docker compose --env-file \$CPG_ENV_FILE -f \$PWD/docker-compose.vps.yml\"
\$c config --quiet; \$c up --detach --no-build --pull never --force-recreate --wait --wait-timeout 180 app | tail -2; \$c ps --format '{{.Name}} {{.Image}} {{.Status}}'"
echo "== check"
for path in /api/ready /; do curl -fsS -o /dev/null -w "$path %{http_code}\n" --max-time 30 "$site$path"; done
echo "Deployed $sha"
