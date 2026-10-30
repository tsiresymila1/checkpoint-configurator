# Backend architecture

FastAPI handles HTTP, SQLModel maps the existing relational tables, and Granian
runs the ASGI application. The app is created by a factory, not by importing
routers with side effects. Each request receives one SQLModel session through
`Depends`; each app instance owns its engine and settings.

```text
backend/
  main.py                  # compatibility ASGI entry point
  app.py                   # factory, lifespan, router registration, static files
  core/
    config.py              # environment settings and storage paths
    database.py            # engine, table bootstrap, request dependencies
    errors.py              # service errors translated to HTTP in one place
    transactions.py        # @transactional write-service decorator
  features/
    projects/
      router.py            # HTTP paths, request/response schemas, dependencies
      handler.py           # use-case orchestration
      service.py           # business rules and SQLModel queries
      models.py            # Project table
      schemas.py           # API payloads and public responses
    documents/
      router.py
      handler.py           # bounded asynchronous upload read, worker handoff
      service.py           # document queries and file/database coordination
      parser.py            # PDF/TXT validation and extraction; no queries
      models.py
      schemas.py
    analysis/              # legacy API, not called by the active UI
      router.py
      handler.py           # provider input and use-case orchestration
      service.py           # document selection, atomic usage reservation
      provider.py          # OpenAI call and extraction validation
      models.py
      schemas.py
    layout/                # legacy static-racking calculation
      router.py
      schemas.py
      service.py           # pure calculation, no database
    health/
      router.py
      service.py
```

The normal flow is `router → handler → service → model/database`. A handler does
not execute queries. A service does not import FastAPI or return HTTP responses;
it raises `ServiceError`, converted centrally to the existing `{detail: ...}`
contract. Small read-only/calculation features can call a service directly rather
than adding a handler with no orchestration to perform. There is no generic CRUD
repository or base-service inheritance: queries stay near their feature rules.

## Decorators and transactions

`@router.get`, `@router.post`, etc. declare HTTP operations. `@transactional` wraps
write services, commits before the service returns, and rolls back on any error.
It preserves the wrapped function through `functools.wraps`. Its first argument
is the request session. Decorated write services must not be nested.

Usage reservations use `@transactional(immediate=True)` to serialize SQLite
read/check/write operations across processes. The external provider call happens
after that reservation commits, so no write lock is held while waiting for it.
Successful/failed attempts are recorded in separate short transactions.

Documents use explicit transactions because database state and files must be
coordinated. Upload failure rolls back the row and removes the just-written file.
The count-and-insert operation obtains a SQLite write lock before checking the
10-document limit. Deletion commits metadata before removing the physical file.
A process crash between filesystem and database operations can still leave an
orphan file; full crash-safe storage needs a durable cleanup/outbox mechanism.

Sync SQLModel operations run in FastAPI worker threads. The upload handler reads
the bounded body asynchronously and hands the synchronous service to the thread
pool; a session is used sequentially, never concurrently.

## Existing data and schema changes

The default remains `data/studio.sqlite`. Table names and column names match the
previous backend (`projects`, `documents`, `usage`). The JSON requirements column
can read the JSON text already stored by sqlite3. Uploaded files keep their UUID
paths. No records are reset or copied during startup.

Schema evolution uses Alembic revisions in `backend/migrations/versions/`.
Revision `0001_accounts` adopts the three legacy tables without dropping their
records, adds user/session/attempt tables and project ownership, and creates
indexes. Startup upgrades to the latest revision. Back up SQLite first; run
migrations once before increasing Granian worker count in a shared deployment.
Downgrading this initial account migration is deliberately disabled because it
would discard account/ownership data.

## Accounts and authorization

When public setup is enabled, the first `/api/auth/setup` request creates the initial administrator. It is
available only while no user exists and assigns ownerless legacy projects to
that administrator. The setup check and write are serialized for SQLite. There
is no public registration after setup. Administrators create accounts, change
roles, deactivate accounts and reset passwords through `/api/users`.

Passwords use Argon2 through pwdlib. Random opaque session tokens are stored only
in HttpOnly, SameSite=Lax cookies; the database stores their SHA-256 digests.
Sessions expire after eight hours. Logout revokes the current session; password
changes revoke other sessions; admin access changes revoke the affected user's
other sessions. Authentication reads the current user status and role on every
request. Persistent login-attempt limits apply per email and client IP.

Every project lookup enforces owner or workspace membership access in the service, including document
uploads/deletions and the legacy analysis endpoint. Administrator status does
not grant access to another user's private projects. Public API responses never
include password hashes, session digests or extracted document text.

Mutation requests must carry `X-Requested-With: checkpoint`. Browser Origin
headers must match `ALLOWED_ORIGINS`; no permissive cross-origin middleware is
installed. `/api/ready` is an unauthenticated database readiness check for containers; `/api/health` remains authenticated. All API responses are non-cacheable. Set `COOKIE_SECURE=true` and
configure the exact HTTPS origin before serving beyond localhost. TLS, email
verification, password-reset emails, MFA and an administrator recovery workflow
are not included in this iteration.

## Run and verify

From the repository root:

```powershell
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe -m granian --interface asgi --factory --host 127.0.0.1 --port 8000 backend.app:create_app
.venv/Scripts/python.exe -m pytest tests/test_backend.py tests/test_backend_architecture.py -q
```

Granian defaults to one worker here. ASGI lifespan applies schema migrations at
startup and disposes the engine at shutdown. The API stays under `/api`; a built
`dist/` is served at `/`. Configuration lives in `.env`, never in frontend code.
The `backend.main:app` import remains available for existing ASGI consumers.

To add a feature: create its package, define its models and schemas, implement
queries in its service, add a handler when orchestration is needed, register its
router in `app.py`, register new table models in `core/database.py`, and test its
behavior with `create_app(Settings(...))` and an isolated database.

The migration and permission tests are in `tests/test_auth.py` and
`tests/test_backend_architecture.py`.

Production disables public setup through `CHECKPOINT_SETUP_ENABLED=false`.
Initialize the first administrator interactively using
`python -m backend.cli bootstrap-admin --email you@example.com --name "Your name"`.
Passwords are read with getpass, never passed on the command line. Existing proxy
hostnames/IPs can be configured with `TRUSTED_PROXIES`; client IP headers from
other peers are ignored. See `deploy/README.md` for the production setup.

### Workspace settings and sharing



Migration `0002_workspaces` retains existing records and adds `projects.tool_settings`,

`projects.revision`, and the composite-key `project_members` table. Tool writes are

serialized on SQLite and require the current revision to prevent silent lost updates.



- `PUT /api/projects/{id}/tools/{configurator|pallet}`: `{revision, settings}`; returns the updated workspace.

- `PATCH /api/projects/{id}`: rename (owner only).

- `POST /api/projects/{id}/members`: `{email}` adds an existing active user (owner only).

- `DELETE /api/projects/{id}/members/{user_id}`: revoke access (owner only).

- `PATCH /api/auth/me`: update the current user's display name.



Router -> handler -> service remains the write path. Access checks apply to documents,

analysis, and settings as well as the workspace list. Unknown or inaccessible projects

return 404; membership administration by an editor returns 403. No public sharing links.


### Authorization decorators

Protected routers declare `dependencies=[Depends(current_user)]`. The users and
legacy analysis routers require `Depends(administrator)` instead. Public routes
are limited to sign-in/setup/status and the readiness probe. Cookie sessions are
validated server-side, and write requests also require the CSRF header and an
allowed Origin.

Workspace ownership is enforced by `@owner_required` in `features/projects/permissions.py`.
Place it below `@transactional`: the transaction starts first, then the decorator
checks ownership, then the service performs the write. Rename, sharing, sample
replacement and deletion use this guard. Members can edit settings but cannot
manage or delete a workspace, including through direct API calls.

`DELETE /api/projects/{id}` removes membership and document rows in the same
transaction. The handler removes associated upload files only after commit;
failed database writes preserve those files. Unknown or inaccessible IDs return
404, an editor attempting an owner action receives 403, and no session receives 401.
