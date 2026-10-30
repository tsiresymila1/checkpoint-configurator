# Checkpoint Configuration Studio

## Current configurator

The active Configurator is a manual automated-storage concept viewer inspired by
the Moffett marketing configurator. It uses live capacity and racking-dimension
sliders, editable inbound/outbound targets, orbit/zoom/pan, fullscreen, a 2D plan,
browser persistence and JSON export. It makes no AI requests. Project documents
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
Configurations persist in this browser and export to JSON. Legacy static-racking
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

The tools sidebar starts with **Configurator**. Its toggle switches between labels
and an icon rail; hover or keyboard focus reveals each icon's label. The preference
is remembered in this browser. **Documents** is grouped under the current project,
with Settings and Help below. On phones the tools open in a keyboard-accessible
drawer. New tools can be added to `src/components/tools-sidebar.tsx` when developed.

## Run locally

Requires Node.js 22+ with npm (or pnpm) and Python 3.11+.

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
npm install
```

Run the backend in one terminal:

```powershell
.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Run the frontend in a second terminal:

```powershell
npm run dev
```

Open the local URL printed by Vite, usually http://127.0.0.1:5173.

Alternatively, `npm run build` creates `dist/`. Restart the backend after building
and open http://127.0.0.1:8000 to serve the frontend and API together.

## First walkthrough

1. On first use, the studio loads a clearly labelled sample warehouse brief.
2. Review the six values, edit them if needed, and click **Confirm all**.
3. Click **Generate layout**. Compare capacity against the target, inspect the
   3D view or 2D plan, and review assumptions.
4. **Export concept** downloads a JSON file containing project data and the
   generated result. Save retains project inputs in the local database.
5. Use **New project** for a blank project and upload your own documents.

The browser remembers the current project ID. Older projects remain in the local
database; a project-history screen is not part of this prototype. Generated layouts
can be regenerated from saved confirmed inputs; they are not stored separately.

## Connect AI

```powershell
Copy-Item .env.example .env
```

Edit `.env` with your own `OPENAI_API_KEY`, then restart the backend. Do not paste
keys into the browser, commit `.env`, or use a `VITE_` variable for secrets.
The default model is `gpt-6.1-terra`; model availability depends on your API account.

Clicking **Analyse requirements** sends the brief and the project's PDF/TXT files
to OpenAI. PDF inputs include page images for visual review; drawings are not used
as an authoritative source of geometry. Model output must be structured and all
values are reset to unconfirmed. Conflicting or missing data should be reviewed.

AI is billed by provider usage. `AI_MONTHLY_REQUEST_LIMIT` caps attempted API calls
per UTC month, including failed attempts; it is **not a dollar budget guarantee**.
There are no automatic provider retries. Input/output token totals are recorded
for successful structured responses; failed calls may still incur provider charges.
This prototype has not been tested against a live account unless separately noted.
No live API key is needed to try the sample or manual workflow.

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
- SQLite keeps the local pilot simple. PostgreSQL, object storage, authentication,
  project access controls and reliable background jobs are future pilot work.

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
Open `http://127.0.0.1:8000/#pallet` or choose Pallet calculator in the sidebar. Five steps cover Box/Bag packaging, unit dimensions with mm/inch and kg/lbs conversion, four standard pallet formats (48×40, 54×40 inch, 1200×1000 and 1200×800 mm), custom dimensions, automatic/manual layer quantity, aligned/overhang patterns, load height/layer count, four alternating alignments and metric/imperial results. Cartons have tape and handling marks; filled bags have rounded, pinched geometry and seams; wooden pallets have deck boards, crossboards, blocks and fork openings. Packages render as instances. Each stage shows the appropriate unit, empty pallet, layer or full load. Inputs and options persist locally under checkpoint.pallet.v2; warehouse project data is separate. The report opens inside a dialog with a layer plan and a browser Print / Save PDF button.

The packing engine compares uniform and split-strip patterns; it is not Premier Tech's engine and does not reproduce its proprietary pattern catalog. Overhang allowance is explicit, 0–150 mm per side; the default is not a certified safety allowance. Bags use a measured rectangular envelope: compression/overlap and physical stability are not simulated. Limits: 500 units/layer, 100 layers, 3,000 units in 3D. Tests: `node --test tests/pallet.test.mjs tests/camera.test.mjs`.
