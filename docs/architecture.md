# Architecture

CPG Studio is one application with one database and two entrances:

- **The team** uses the whole of CPG Studio.
- **A client** (or a supplier) only reaches the client area (`/my`), and only sees what the team has opened.

## What each role sees

| Role | Application | Projects | Files |
|---|---|---|---|
| `admin` | CPG Studio, with Users and Connections | All | All |
| `member` | CPG Studio, with the tools given to them | Those they are added to | All of these projects |
| `client_admin` | Client area | All the projects of their company | Published |
| `client_user` | Client area | Those opened to them, in their company | Published |
| `supplier` | Partner area, documents first | Those opened to them | Published: drawings, 3D models, other documents |
| `subcontractor` | Partner area, documents first | Those opened to them | Published: drawings, other documents |

The rules are in one file, `backend/features/client_area/access.py`. The client area only reads, in English and in French.
The exact fields that leave CPG Studio are listed in `client_area/schemas.py`: tasks, team, designs and lateness are not there.

## Words

| In the code | On the screen | What it is |
|---|---|---|
| `Client` | Client | A company Checkpoint works for |
| `Job` | Client project | One contract with a client, known by its deal number |
| `Project` | Projects (older pages) | A design workspace. Several designs can belong to one job |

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

The client area has its own folder on both sides: `client_area/` on the server, `client-area/` on the screen.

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
                  ├─ job_tasks        (internal work, never seen by a client)
                  ├─ job_files        (seen by the client once published)
                  └─ job_systems
```

Next, one subject per commit:

| Table | Holds | Seen by the client |
|---|---|---|
| `job_issues`, `job_issue_messages` | Problems reported on the site | Yes |
| `job_events` | The history of the site, with photos | Once published |
| `job_payments` | Payments and their dates | Yes. Never a supplier |
| `job_orders`, `job_order_files` | Orders to suppliers | No. Only the supplier concerned |
| `job_notes` | Instructions for the client | Once published |
| `job_labels` | The QR codes on site | Through the code |
