# CPG Studio production deployment

Target: `cicd@169.58.121.243`, directory `~/apps/cpg-studio`, URL
`https://cpg-studio.miladev.site`. The server already has Caddy: this Compose
project runs **only the application**, behind that existing reverse proxy.

## What the pipeline does

Pull requests run frontend/backend tests, validate deployment files, build the
Linux image and smoke-test it as UID 10001 with a read-only root filesystem.
Successful pushes to the repository's default branch publish to
`ghcr.io/tsiresymila1/checkpoint-configurator`. Deployment uses the resulting
immutable `@sha256:...` digest, never a mutable `latest` tag.

The SSH job uploads a versioned release directory, pulls the image, backs up the
existing SQLite database, recreates the application and waits for its health
check. A failed health check attempts to restart the previous image and leaves
the successful-release markers unchanged. After success, Docker prunes only
unused images carrying this repository's source label and older than seven days.
It never prunes volumes or runs `docker system prune`.

## Server preparation (once)

Requires a Linux x86-64 server, Docker Engine, Docker Compose v2.20+ with
`up --wait`, Bash and `flock` (util-linux). The `cicd` account must be able to run
Docker without interactive sudo. Docker group access is privileged; use a
dedicated deployment SSH key.

On the server:

```bash
mkdir -p "$HOME/apps/cpg-studio"
chmod 700 "$HOME/apps/cpg-studio"
```

Copy `deploy/.env.example` to `~/apps/cpg-studio/.env` and run `chmod 600` on it.
The example already sets the selected domain and loopback port 18080. Add a DNS
A record pointing `cpg-studio.miladev.site` to `169.58.121.243`.

Integrate `deploy/Caddyfile` into the **existing** Caddy configuration, validate
it and reload Caddy using the server's existing procedure. For a host-installed
Caddy, the upstream is `127.0.0.1:18080`; no public Docker port is opened. If
Caddy itself runs in a container, adapt the upstream/network to that existing
setup instead of using container-local `127.0.0.1`.

`TRUSTED_PROXIES` must contain only the actual proxy peer addresses seen by the
app. For host Caddy, inspect the application network gateway after the first
deploy, then set that address in the server `.env` and recreate the app:

```bash
DEPLOY_DIR="$HOME/apps/cpg-studio"
RELEASE_DIR=$(cat "$DEPLOY_DIR/current-release")
APP_CONTAINER=$(bash "$RELEASE_DIR/manage.sh" "$DEPLOY_DIR" ps --quiet app)
docker inspect --format '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}' "$APP_CONTAINER"
# Set the verified address in .env: TRUSTED_PROXIES=<gateway-address>
bash "$RELEASE_DIR/manage.sh" "$DEPLOY_DIR" up --detach --wait app
```

Forwarded client IPs are accepted only from configured proxies. Until configured,
login rate limits treat the proxy as one client; email-based limits still apply.

## GitHub configuration

Repository variables:

| Variable | Value |
| --- | --- |
| `DEPLOY_HOST` | `169.58.121.243` |
| `DEPLOY_USER` | `cicd` |
| `DEPLOY_PORT` | `22` |
| `DEPLOY_PATH` | `apps/cpg-studio` (resolved against the remote account's HOME) |
| `DEPLOY_URL` | `https://cpg-studio.miladev.site` |
| `DEPLOY_ENABLED` | `false` until secrets/server configuration are ready; then `true` |

Create the `production` environment with these secrets:

| Secret | Contents |
| --- | --- |
| `SSH_PRIVATE_KEY` | Dedicated deployment key; matching public key is authorized for `cicd` |
| `SSH_KNOWN_HOSTS` | Verified OpenSSH known-hosts entry for this server/port |

Verify the host-key fingerprint through an already trusted server console before
storing the known-hosts entry. Do not disable strict host-key checking. For an
ED25519 host key, the trusted console can display its fingerprint with
`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.

No long-lived GHCR token is required by the workflow. Publishing uses the job's
`GITHUB_TOKEN` with `packages:write`; deployment receives a separate short-lived
`packages:read` token over SSH stdin. The temporary Docker login file is removed
after deployment. The private package must allow this repository's Actions
access (normally automatic when initially published by its workflow).

The deploy job is skipped until `DEPLOY_HOST` exists and `DEPLOY_ENABLED=true`.
Once secrets and the server are configured, enable that variable: a successful
default-branch push then deploys automatically. Use
GitHub's production-environment reviewers if manual release approval is wanted.
The workflows/actions are pinned to verified commit SHAs.

## First administrator

Public account setup is disabled in production. After the first healthy deploy,
run this interactively on the server:

```bash
DEPLOY_DIR="$HOME/apps/cpg-studio"
RELEASE_DIR=$(cat "$DEPLOY_DIR/current-release")
bash "$RELEASE_DIR/manage.sh" "$DEPLOY_DIR" exec app \
  python -m backend.cli bootstrap-admin --email you@example.com --name "Your name"
```

Enter the password at the hidden prompt; it is never a CLI argument or an image
environment variable. Bootstrap succeeds only while no account exists. Existing
ownerless projects are assigned to this account. Sign in through HTTPS, then
create other accounts from Users.

## Data, updates and rollback

The named `cpg-studio-data` volume stores `/data/studio.sqlite`, uploaded files and
pre-deploy backups. Container recreation preserves the volume. To import the
local pilot database, back it up consistently and copy its SQLite file and UUID
document files into this volume **before** bootstrapping a different production
account; preserve UID/GID 10001 ownership.

`current-image`, `previous-image` and `current-release` record deployment state.
Use the `manage.sh` helper in the recorded release for `logs`, `ps`, `exec` and
other Compose operations. The SQLite backup uses the live database backup API.
Keep separate off-server backups and monitor volume/backup growth.

Image rollback does not undo a schema migration. Additive migrations are the
expected deployment path; a destructive schema change requires a reviewed data
restore plan. A single-container update can briefly interrupt requests. This is
a single-host SQLite deployment, not a zero-downtime or multi-host setup.

## Local image check

```bash
docker build -t cpg-studio:test .
docker run --rm --name cpg-studio-test -p 127.0.0.1:18081:8000 \
  -e CHECKPOINT_SETUP_ENABLED=false cpg-studio:test
curl --fail http://127.0.0.1:18081/api/ready
```

For Python tests install `requirements-dev.txt`; the image installs runtime
requirements only. No `.env`, database, uploaded document, `.git` directory or
test screenshot is sent to the builder: `.dockerignore` is an allow-list.
