# Architecture

CPG Studio is one application with one server and one database, shown as three platforms, each with its own sign-in:

- **The team** uses the whole of CPG Studio (`/studio/login`).
- **A client** (or a supplier) only reaches the client area (`/my`, sign-in at `/portal/login`), and only sees what the team has opened.
- **A user of Wizard Lite** only reaches Warehouse Wizard Lite (`/wizard-lite`), and only sees their own projects.

One account can have two of them: Checkpoint opens Wizard Lite to a client or a partner with `lite_access`, on the form of
the account in Users. A client administrator cannot open or close it. Each platform then shows a link to the other.

## What each role sees

| Role | Application | Projects | Files |
|---|---|---|---|
| `admin` | CPG Studio, with Users and Connections | All | All |
| `member` | CPG Studio, with the tools given to them | Those they are added to | All of these projects |
| `client_admin` | Client area | All the projects of their company | Published |
| `client_user` | Client area | Those opened to them, in their company | Published |
| `supplier` | Client area, with its orders | Those opened to them, or with an order for them | Published: drawings, 3D models, videos, other documents. Those of its orders |
| `subcontractor` | Client area | Those opened to them | Published: drawings, videos, other documents |
| `lite_user` | Warehouse Wizard Lite | Their own Lite projects | None |

The rules are in one file, `backend/features/client_area/access.py`. The exact fields that leave CPG Studio are listed
in `client_area/schemas.py`: team, designs, lateness and the notes of a task are not there. A task is only there when the
team chose "The client and the partners too". Suppliers and subcontractors never receive a payment or the site history.

In the client area, a person can send a document or a sketch (the team accepts it first), report a problem, answer,
confirm an order and keep a private note. A client administrator also invites colleagues of the company.
An invitation is a private link that works once, for 14 days; the database only keeps its digest. It is emailed when a
mail server is set (`SMTP_HOST` and the others in `.env.example`); in any case the team can copy it.

An administrator can open the client area as a client or a partner (`auth/acting.py`), for two hours at most. A bar on top
says so. The password, the profile and the private notes stay closed. Every such visit is written in the activity log
(`activity/`), with the sign-ins of the clients, their downloads, the access given and the files published.

The client area has the look of the client portal (`client-area/client-area.css`), in English and in French
(`client-area/french/`). `tests/client-french.test.mjs` fails when a text has no translation.

An administrator creates every account in Users, with a password or, when it is left empty, with a private link. A client
administrator only sends links: they never choose the password of a colleague.

## Warehouse Wizard Lite

Nothing of it is public. The server part is `backend/features/lite/`, the screen `src/wizard-lite/`:

- `shell/`: the sign-in, the sidebar, the account menu. `projects/`: the lists. `workspace/`: one project, saved by itself.
- `domain/`: the calculations, without screen. `steps/`: the seven steps. `scene/`: the 3D warehouse.
- A project belongs to one account. The team reads the version that was sent, and nothing else.
- The AI reads a plan (`plan_reading/`) or rewrites a typed request (`lite/ask_ai.py`) into the phrases of `lite/phrases.json`, which the
  rules of `domain/ask.ts` read. It changes nothing itself: the screen shows the change and waits for a yes. An outside account uses the
  model connection an administrator shares (an API key, or Claude Code or Codex on the server), and has a number of calls a day.
  `chat/one_shot.py` asks either kind one question, with no tool, and checks the answer.
- How to read a plan is written in `plan_reading/SKILL.md`: the server gives it to the model. The browser sends the picture of the page and,
  for a PDF or a DXF, its texts with their places (`warehouse-underlay.ts`): they are exact, the picture is only read. The answer lists
  every building and unit; `warehouse-ai.ts` checks its figures against each other and turns the plan to put the docks on the front wall.
- An imported page is only a source (`use-plan-import.ts`): the AI reads it as soon as it is opened, then `domain/plan.ts` draws the building
  from the answer, with its doors, units, rooms and cut corners at their places. The answer stays in the project (`lite.plan`), to draw
  another building of the page without reading it again; a share link leaves out what else is written on the sheet. Without the AI, a
  rectangle drawn on the page (`plan-sheet.tsx`) is read from the texts of the file (`plan-outline.ts`).
- The drawing is then checked (`/plan-reading/check`, method in `plan_reading/VERIFY.md`): `domain/plan-audit.ts` counts what does not agree and lists
  the texts of the page the answer leaves out; `plan-overlay.ts` draws the answer over enlarged parts of the page, with rulers; the AI compares and
  sends back corrections and a report. Corrections wait for a yes when the person has changed the building in the meantime.
- Several buildings on a page: `workspace/choose-building.tsx` asks which one the project is for, and each of the others can become a project
  (`forAnother` in `domain/plan.ts`). The check of the page then corrects those nobody has changed.
- The slab is looked at by published methods (`domain/slab-method.ts`, tested on published examples). The answer is always preliminary: it never
  makes a building compatible or not. Only limits given by a person do (`domain/slab.ts`).
- Prices can differ by region, chosen by the longest start of the postal code (`lite/prices.py`). An administrator edits them in Prices.
- A building has equal bays, or a list of them (`gridX`, `gridY`) that is used while it fills its side: `buildingResult` alone says where the
  column lines are.
- `domain/conflicts.ts` compares the rows as drawn with the same rows without columns: the columns in the way are red, and the
  positions they cost are said. `domain/rules.ts` holds every limit used by a proposal, with who gave it.
- `domain/example.ts` is the made-up project of "Open an example"; `shell/guide-page.tsx` is the page of help to print.
- The first use is guided by bubbles (`tour.tsx`, texts in `tour-stops.ts`): the page of projects, the project, then each step the first time it
  is opened. What was seen is kept in the browser, by account; "Show me around" in the bar of a project starts again.
- An answer of the AI can take minutes: `core/patience.py` keeps the request alive through the proxies that close a silent one.
- "Report a problem" keeps a message with the number of the project. The team reads it under Received, never the study itself.
- "Open in WH Wizard" on a study received makes a design from it (`domain/to-wizard.ts`): the areas become floor kept free.
- The unit prices never leave the server, except to administrators: the others receive ranges, and "Not priced" for the rest.

## Words

| In the code | On the screen | What it is |
|---|---|---|
| `Client` | Client | A company Checkpoint works for |
| `Job` | Projects | One contract with a client, known by its deal number |
| `Project` | Designs | A design workspace. Several designs can belong to one job |

## Folders

One folder per subject, the same names on the server and on the screen:

```
backend/features/            src/features/
  clients/                     clients/
  jobs/                        jobs/
    models.py                    types.ts
    access.py                    job-api.ts
    schemas.py                   list/      the list of the projects
    service.py                   page/      the page of one project
    router.py                    stages/
    stages/                      systems/
    systems/                     designs/   its design workspaces
    designs/                     team/      who can open it
    team/
```

The other subjects of a job (`tasks/`, `files/`, `notes/`, `issues/`, `payments/`, `events/`, `orders/`, `labels/`, `inbox/`) follow
the same rule. Lists where each line is added, changed and deleted share `page/part-panel.tsx`.

"Check WorkDrive" (`jobs/drive/`) takes the as-built drawings, the manuals and the spare parts lists from the folder of the
Zoho deal, read only. A new file waits in the inbox until the team accepts it; one that left WorkDrive is hidden.

The client area has its own folder on both sides: `client_area/` on the server, `client-area/` on the screen.
The accounts of the clients and the partners are in `accounts/`, on both sides.

A new subject of a job (tasks, documents, payments...) is a new folder beside `stages/`, on both sides.

## One role per file (server)

| File | Role | Never |
|---|---|---|
| `models.py` | The tables | |
| `schemas.py` | What comes in and what goes out | |
| `access.py` | Who can open what | |
| `service.py` | The rules, reading and writing | Knows HTTP routes |
| `storage.py` | The files on the disk (`job-files/` in the data folder) | Reads the database |
| `router.py` | The addresses: receives, calls one service, answers | Reads the database |

A write is one function with `@transactional`: it is saved whole or not at all.

## One role per file (screen)

- `*-api.ts`: the calls to the server.
- `use-*.ts`: loading and state.
- `*.tsx`: what is shown. One component per file, small helpers beside it.

## Rules

1. A file has 150 lines at most (`tests/test_architecture.py`).
2. A name says what the thing is. A comment says why, not what.
3. Every route asks for a member of the team (`UserDep`). `tests/jobs/test_client_lock.py` calls every address with a client account and expects a refusal, except the client area and one's own account.
4. Every route of a job uses `JobId`, which checks that the person can open this job.
5. A design stays private: attaching it to a job shows its name to the team of the job, never its content.
6. Nothing reaches a client without an action of the team.

The older parts of CPG Studio do not follow all of this yet. They are cleaned one at a time, in their own commits, never together with a new function.

## Tables

```
clients ─┬─ users.client_id          (the accounts of the client)
         └─ jobs ─┬─ job_access       (who can open it)
                  ├─ projects.job_id  (its designs)
                  ├─ job_stages
                  ├─ job_tasks        (seen by the client only when shared)
                  ├─ job_files        (seen by the client once published)
                  ├─ job_systems
                  ├─ job_notes        (instructions, seen once published)
                  ├─ job_issues ── job_issue_messages
                  ├─ job_payments     (seen by the client, never by a partner)
                  ├─ job_events       (site history, seen once published)
                  ├─ job_orders ── job_order_files  (seen by the supplier only)
                  ├─ job_labels       (the QR codes placed on the site)
                  └─ job_memos        (private to the person who wrote it)
account_links                         (invitations and forgotten passwords)
activity                              (who did what)
lite_projects                         (the studies of Wizard Lite, with the version sent)
lite_rates                            (the prices behind its ranges)
lite_problems                         (what people report from a Lite project)
```
