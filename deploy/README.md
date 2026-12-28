# VPS deployment (same layout as Devflow)

- Server: `cicd@169.58.121.243`
- Folder: `~/apps/cpg-studio`
- URL: `https://cpg-studio.miladev.site`
- Image: `ghcr.io/tsiresymila1/checkpoint-configurator`

## Server setup (once)

Use Linux with Docker/Compose installed. The `cicd` account needs Docker access
and read access to the private Git repository and GHCR image, just as for Devflow.
Reuse the existing server registry login or configure a read-packages login once.

```bash
git clone https://github.com/tsiresymila1/checkpoint-configurator.git ~/apps/cpg-studio
cd ~/apps/cpg-studio
cp deploy/vps.env.example .env.vps
chmod 600 .env.vps
bash deploy.sh
```

The app uses host networking, listens only on `127.0.0.1:18080`, and runs as the
non-root deployment user's UID/GID so it can write to `.cpg-studio/`. This folder
contains SQLite and uploaded files and is retained when the container restarts.
Migrations run at app startup. Keep backups before schema changes.

Add `deploy/Caddyfile` to the existing host Caddy configuration and reload it.
No new Caddy service or certificate volume is deployed by this project.

## GitHub Actions

The workflow has three jobs: **validate → publish → deploy**. It publishes the
commit SHA as the image tag. SSH enters the project folder, runs `git pull`, and
executes `bash deploy.sh <commit-sha>`. The script pulls the image, recreates the
app, waits for its health check and prunes old unused images of this application.
A failed health check stops before cleanup and prints application logs.

In the `production` environment, add the same secret names as Devflow:

- `VPS_SSH_KEY`: dedicated SSH private key authorized for `cicd`.
- `VPS_KNOWN_HOSTS`: independently verified host-key entry for the server.

Repository variables `DEPLOY_HOST` and `DEPLOY_USER` are already set. Enable
`DEPLOY_ENABLED=true` after the server and secrets are ready. No registry token
is forwarded through SSH: the server uses its existing Docker registry login.

## Second deployment: cpg-ovh

A second, independent instance runs on `cicd@148.113.156.87` (SSH alias
`cpg-ovh`) in `~/apps/studio`, served at `https://cpg-studio.omni-point.ca`
through the host Caddy (`reverse_proxy 127.0.0.1:18080`). It has its own
`.env.vps` and its own `.cpg-studio/` data (SQLite and uploads): the two
instances do not share data. Set `COOKIE_SECURE=true`,
`ALLOWED_ORIGINS=https://cpg-studio.omni-point.ca` and
`CHECKPOINT_SETUP_ENABLED=false` in that `.env.vps`.

Server prerequisites: `cicd` must belong to the `docker` group, and
`docker login ghcr.io` must be done once with a read-only (`read:packages`)
token. Do not embed a token in the Git remote URL; use a read-only deploy key.

The workflow job `deploy-ovh` runs in parallel with `deploy`, in the GitHub
environment `production-ovh`. Configure there the secrets `VPS_SSH_KEY` and
`VPS_KNOWN_HOSTS` (dedicated key, verified host key), and the variables
`DEPLOY_HOST=148.113.156.87` and `DEPLOY_USER=cicd`. It runs on every push to
`master`, with no enable variable.

## First administrator

Public account setup is disabled in production. After the first deploy:

```bash
cd ~/apps/cpg-studio
CPG_UID=$(id -u) CPG_GID=$(id -g) docker compose --env-file .env.vps -f docker-compose.vps.yml exec app \
  python -m backend.cli bootstrap-admin --email you@example.com --name "Your name"
```

Enter the password at the hidden prompt, then sign in through HTTPS. Bootstrap
succeeds only once. To redeploy an earlier version, run `bash deploy.sh <old-sha>`;
this changes the image, not the database schema.

## Backups and manual deployment

- `deploy/backup.sh` makes a consistent compressed copy of the SQLite database in `~/backups/studio` (kept 14 days).
  Schedule it on the server: `crontab -e` → `15 3 * * * bash $HOME/apps/studio/deploy/backup.sh >> $HOME/backups/backup.log 2>&1`
- `deploy/backup-files.sh` copies the files (documents of the client projects, pictures) in `~/backups/studio-files`.
  Schedule it too: `45 3 * * * bash $HOME/apps/studio/deploy/backup-files.sh >> $HOME/backups/backup-files.log 2>&1`
- `scripts/deploy-manual.sh` deploys without GitHub Actions (tests, image build, transfer over SSH, backup, restart, check).

## Reference skills for the chat assistant

The assistant reads Markdown skills from the server's data folder: `.cpg-studio/skills/<name>/SKILL.md`
(front matter `name` and `description`) plus optional `.md` files beside it. They are not part of the
repository or the image, so private and licensed notes go here. No restart is needed. Copy one with:

```bash
ssh <host> 'mkdir -p ~/apps/studio/.cpg-studio/skills'
scp -r .claude/skills/<name> <host>:apps/studio/.cpg-studio/skills/
```

Scripts in a skill are never run by the server.
