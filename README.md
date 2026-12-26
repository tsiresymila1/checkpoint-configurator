# Checkpoint Configuration Studio

## Current configurator

The active Configurator is a manual automated-storage concept viewer inspired by
the Moffett marketing configurator. It uses live capacity and racking-dimension
sliders, editable inbound/outbound targets, orbit/zoom/pan, fullscreen, a 2D plan,
workspace persistence and JSON export. It makes no AI requests. Project documents
remain on the local backend; uploads do not configure the layout automatically.

`src/automation-model.ts` defines illustrative geometry: a continuous pallet grid
with 1.2 m lane pitch, 1.35 m pallet pitch, 2 m level pitch and transverse shuttle
lanes every 12 bays. The previous central split is removed. Individual loads,
pallet bases, narrow rails, bracing, moving multi-level shuttles and side lifts
are rendered. Deliberate occupancy gaps expose the internal frame. Transfer lanes
and conveyor entry cells are excluded from concept capacity.

Conveyor quantity uses a reference-style illustrative allowance of 40 pallets/h
per conveyor, limited by available lane positions. Incoming/outgoing groups are
independent. Conveyor decks align with the first storage level. Animation is an
accelerated visual preview, not a logistics simulation. Geometry, equipment rules
and achievable performance still require Checkpoint engineering validation.
Configurations persist in the workspace database and export to JSON. Legacy static-racking
and AI backend endpoints are not invoked by the active configurator.

Validation: `node --test tests/automation.test.mjs tests/camera.test.mjs`.

## Earlier prototype architecture

A local-first prototype for warehouse and pallet-racking configuration. React and
TypeScript provide the review interface and Three.js viewer; Python and FastAPI
handle documents, AI extraction and deterministic concept calculations.

The interface uses Tailwind CSS 4 and local shadcn/ui components from the official
registry, with Radix keyboard/focus behaviour. Brand assets and local Montserrat /
Roboto fonts come from the Checkpoint Group website. Source links are recorded in
`public/brand/SOURCES.md`. Specifications and brief/files share a compact input panel;
the warehouse viewport takes most of the desktop workspace. The 3D camera uses a
perspective projection and fits the unscaled building geometry; the 2D plan shows
the actual rectangular footprint without perspective.

The tools sidebar starts with **Workspaces**, followed by Configurator and Pallet
calculator. Its toggle switches between labels and an icon rail; hover or keyboard
focus reveals each icon's label. The preference is remembered in this browser.
Profile, Users (administrators) and Help sit below. On phones the tools open in a keyboard-accessible
drawer. New tools can be added to `src/components/tools-sidebar.tsx` when developed.

## Run locally

Requires Node.js 22+ with npm (or pnpm) and Python 3.11+.

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements-dev.txt
npm install
```

Run the backend in one terminal:

```powershell
.venv/Scripts/python.exe -m granian --interface asgi --factory --host 127.0.0.1 --port 8000 backend.app:create_app
```

Run the frontend in a second terminal:

```powershell
npm run dev
```

Open the local URL printed by Vite, usually http://127.0.0.1:5173.

Alternatively, `npm run build` creates `dist/`. Restart the backend after building
and open http://127.0.0.1:8000 to serve the frontend and API together.

## Pages and accounts

The frontend uses React Router with a shared application layout and lazy-loaded
pages: `/configurator`, `/pallet-calculator`, `/users` (admin only),
`/workspaces`, `/profile`, `/settings` (profile alias) and `/help`. Unknown routes render a 404 page; route rendering errors
have an error page with reload/navigation actions. FastAPI serves the SPA shell
for direct page loads while missing API paths and static assets remain 404.

On the first visit, `/setup` asks you to create the administrator account. No
password is preconfigured. Existing projects are assigned to that first account.
After setup, sign in at `/login`. Administrators add users from the Users page;
accounts have either Administrator or Member access. Project documents remain
private until the owner shares the workspace with an existing user. Warehouse
and pallet parameters are stored per workspace in SQLite, with a browser cache. Existing browser settings are migrated to
the first administrator when setup completes in that browser.

Frontend organization:

```text
src/app/router.tsx          # route tree and lazy page modules
src/layouts/               # shared shell and protected layout
src/pages/                 # tools, documents, auth, users, settings, 404/error
src/features/auth/         # identity/session state
src/features/projects/     # project operations and state
src/components/ui/         # shared shadcn/ui primitives
```

## Current workflow

The Configurator and Pallet calculator run manually in the browser. The Python API
stores project metadata and uploaded reference documents. Uploads do not change
the 3D layout automatically. Browser-local configuration can be exported as JSON.
The earlier `/api/layout` and `/api/projects/{id}/analyze` APIs remain compatible,
but the active interface does not call them. No AI key is needed.

## Backend architecture

The backend uses FastAPI, SQLModel and Granian (ASGI). See
[backend/README.md](backend/README.md) for folder ownership, transaction boundaries,
existing-database compatibility, and how to add a feature. SQLModel is the ORM; Alembic manages schema revisions.
SQLite is still the local database engine. The old database and uploaded files
remain in `data/`.

## Documents and storage

- PDF and UTF-8 TXT: upload and AI analysis. Scanned PDFs are labelled for visual
  review; no local OCR is installed.
- DWG, DXF, IFC and STEP: stored and explicitly labelled **CAD reader not connected**.
  No CAD geometry extraction is implemented yet. Test representative files before
  selecting Autodesk APS or ODA.
- Limits: 10 MB per file, 10 files per project, 60 PDF pages per file, 12 MB of
  documents per AI analysis. No external reference fetching or macro execution.
- `data/` stores SQLite records and files with generated IDs; this directory is
  ignored by Git. Set `CHECKPOINT_DATA_DIR` to change it.
- SQLite keeps the local pilot simple. PostgreSQL, object storage and reliable background jobs are future pilot work.

## Layout assumptions and limits

The deterministic concept engine uses 2.7 m bays, three pallets on each of two
faces, 2.2 m double-row depth, user-specified aisle width, 1 m perimeter clearance,
3.5 m access beyond the perimeter at both ends, and 1.6 m storage-level pitch plus
0.5 m overhead clearance. Levels include all storage positions including the floor.
Capacity is rows × bays × 6 × levels. Rows run parallel to the supplied building length;
the engine does not optimise orientation. At most 40 rack rows are shown/calculated.

It does not check columns, doors, structural loads, pallet dimensions, equipment
turning circles, sprinklers, fire regulations, throughput or site-specific compliance.
Results are **concept studies, not engineered or approved designs**. The 3D view
uses illustrative pallet loads and limits detail for performance; the capacity
metric is based on the calculation, not the count of displayed boxes.

## Validation

```powershell
.venv/Scripts/python.exe -m pytest tests -q
node --test tests/camera.test.mjs
npm run build
```

Tests cover layout containment and access, height/capacity checks, project
persistence, invalid uploads, document isolation, unconnected CAD status, missing
AI credentials, mocked structured extraction and the monthly request cap.

For local evaluation only. Bind the server to 127.0.0.1. Do not expose it publicly:
this prototype has no user authentication, access control or hardened upload worker.


## Pallet calculator
Open `http://127.0.0.1:8000/#pallet` or choose Pallet calculator in the sidebar. Five steps cover Box/Bag packaging, unit dimensions with mm/inch and kg/lbs conversion, four standard pallet formats (48×40, 54×40 inch, 1200×1000 and 1200×800 mm), custom dimensions, automatic/manual layer quantity, aligned/overhang patterns, load height/layer count, four alternating alignments and metric/imperial results. Cartons have tape and handling marks; filled bags have rounded, pinched geometry and seams; wooden pallets have deck boards, crossboards, blocks and fork openings. Packages render as instances. Each stage shows the appropriate unit, empty pallet, layer or full load. Inputs and options persist per workspace in the database. Older browser settings are carried into the current owned workspace on first use. The report opens inside a dialog with a layer plan and a browser Print / Save PDF button.

The packing engine compares uniform and split-strip patterns; it is not Premier Tech's engine and does not reproduce its proprietary pattern catalog. Overhang allowance is explicit, 0–150 mm per side; the default is not a certified safety allowance. Bags use a measured rectangular envelope: compression/overlap and physical stability are not simulated. Limits: 500 units/layer, 100 layers, 3,000 units in 3D. Tests: `node --test tests/pallet.test.mjs tests/camera.test.mjs`.

## Production image and CI/CD

See [deploy/README.md](deploy/README.md) for the target server, environment,
GitHub secrets, existing Caddy integration and first-admin bootstrap. The image
builds the frontend and runs FastAPI through Granian as a non-root user. Data is
kept in `.cpg-studio/`; image deployment and cleanup do not delete this folder.

Passwords can be generated locally in the browser beneath account-creation,
user-management and password-change fields. Generation uses Web Crypto and the
result is copied only when the user requests it.

## Shared workspaces

`/workspaces` lists owned and shared projects. Create or search a workspace, open it,
and switch workspaces in the appbar. Both tools save automatically after edits;
workspace switching and sign-out wait for pending saves. Save failures remain
visible with retry actions. Closing the tab with unsaved changes prompts before leaving.

Owners add existing active users by email from **Share** and may revoke access.
Members can edit tool settings; only owners manage membership, rename or delete a
workspace. Account administrator access does not bypass workspace access.
Settings use a revision check: stale writes return 409, retain the local draft,
and require reloading before a new edit. This is shared persistence, not live cursors.
The **My profile** page updates the display name and password. Sign-out is in the
avatar menu and requires confirmation. The sign-in email is displayed read-only.

Workspace and user lists share compact rows. Owners can rename or delete a
workspace from its action menu; deletion requires confirmation. Workspace, role
and pallet unit pickers use Radix Select. The sidebar is 256 px wide (64 px
collapsed) and uses the CPG primary colour, including its white-logo header. The Documents interface is temporarily
hidden; existing records and files are retained until their workspace is deleted.
New warehouse configurations start at supported minimum dimensions and throughput.
The pallet preview uses a dedicated label overlay so all three dimension labels
survive scene changes and camera resets.


## CEO dashboard

Sales, margin, expenses, cash, late invoices and points to look at, read from Zoho Books. The page is in French.

- **In Studio:** `/ceo-dashboard`. The right "CEO dashboard" is given person by person in **Users**, to administrators too.
- **In Zoho Books, as a web tab:** Settings, Customization, Web Tabs, New Web Tab. URL `https://<studio>/ceo-dashboard.html`, JWT Authentication on, Secret Key = `BOOKS_TAB_SECRET`, Visibility = the people who may see the figures. Books sends a signed token that the server checks; no Studio account is needed there.
- **Server settings:** `ZOHO_BOOKS_CLIENT_ID`, `ZOHO_BOOKS_CLIENT_SECRET`, `ZOHO_BOOKS_REFRESH_TOKEN` (a self client of api-console.zoho.com with the only scope `ZohoBooks.reports.READ`), `ZOHO_BOOKS_ORG_ID`, `BOOKS_TAB_SECRET` (32 characters or more).
- Reports are kept 10 minutes in memory, nothing is written on disk.
- `public/ceo-dashboard.html` is the page of the Zoho Books widget with another first script. The budget number of each fiscal year is in `BUDGETS` at the top of the script.

## Zoho-linked project creation

The New project modal creates an independent project or links an existing Zoho Projects project. Linking only reads Zoho; it never creates or edits a remote project. References are stored separately from SKU/WH settings. Existing projects remain independent.

Activation uses the existing administrator-managed MCP connection with ID `zoho`. In Zoho MCP, expose read-only operations for:

- Zoho Projects: Get portals, Get projects, Get project details.
- Related data: Get CRM deals associated with a project, Get project team folder settings.
- WorkDrive: List files in folder.

Then choose **Refresh Zoho connection** in the creation modal. Missing tools are reported explicitly; independent creation stays available. Supported tool-name aliases and runtime argument mapping are in `backend/features/projects/zoho.py`. An unsupported required argument is rejected rather than guessed. The API schemas and returned data must be verified against the actual MCP after enabling these operations; preparation tests use a simulated MCP.

Zoho selection and live reads require the existing Chat permission (or administrator role). Project members can inspect already-saved references. File listings are scoped to WorkDrive folders verified for the linked project. Files remain in Zoho, with no automatic downloads or document copies. The floating project assistant reads verified IDs through `get_active_tool`; the global chat does not acquire a project scope automatically. Assistant references contain IDs and short names, omitting URLs and refresh timestamps to keep tool context compact and stable.

Project/deal/folder references are refreshed explicitly from the Zoho data dialog. Optional read failures retain the last verified references and show an issue. Listing pages are bounded; project and file selectors offer Load more where the exposed schema supports pagination. The stored summary includes up to 50 deal references and 20 folder references, not full CRM records or file contents.

API references: [Zoho Projects](https://projects.zoho.com/api-docs/projects), [associated CRM deals](https://projects.zoho.com/api-docs/clients_and_customers/project_customers), [project document folders](https://projects.zoho.com/api-docs/documents).
