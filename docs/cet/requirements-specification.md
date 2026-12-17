# Requirements specification: from a rack configurator to a warehouse design workstation

Features to build in work packages, drawn from the analysis of CET Material Handling

Version 1 • 8 December 2026 • Working document to be validated with Checkpoint

### Why this document exists

The System Configurator today configures one row of selective racking. Warehouse study places conceptual racks inside a building. We want a tool where a designer imports a building plan, draws rows on it, sees conflicts, gets a priced bill of materials and produces documents ready for the client and the installer.

This specification describes what to build and how to check each part. It turns the functions observed in the [video feature analysis](fonctionnalites-videos.md) (in French) into requirements.

### What this document is not

- It is not a copy of CET. We take **functions** (import a plan, draw a row, price it). We do not take their code, symbols, catalogs, name, or the look of their interface.
- The functions come from public videos and pages. They say what the software does, not how it calculates. Every calculation rule below is to be defined and validated by Checkpoint engineering.

### How to use this specification

- Read the work packages in delivery order (see the end of the document). A package is done when all its acceptance tests pass.
- **Priority** column: **P1** essential for the package, **P2** useful, **P3** later.
- **To validate** marks a decision Checkpoint must make before commercial use.
- **Source** column: where the function was observed (section number in the analysis). Functions without a source come from internal needs.

### Simple glossary

| Word | Meaning in this tool |
| --- | --- |
| Project | A working folder holding one or more plans. |
| Plan | A top view of a building, with its columns, walls and placed objects. |
| Placed object | A rack row, a mezzanine, a protector, etc., laid on the plan. |
| Row | Bays in line between two end frames. |
| Bay | A rack module between two upright frames. |
| Underlay | An imported PDF or DWG shown under the drawing as a reference. |
| Bill of materials | The list of parts with quantities (BOM). |
| Lasso | Drawing a loop around an area of the plan to get a bill of materials for it. |
| Tag | A coloured marking (for example "Phase 1") applied to objects. |
| Sheet | A document page (plan, elevation, BOM, 3D) ready to export as PDF. |

### Units

The building is entered in feet, products in inches, loads in pounds, as in the rest of CPG Studio. The user can switch to metres and millimetres. Every field shows its unit. Calculations keep a single internal unit.

---

## Principle: a common model of placed objects

Every object on the plan (row, mezzanine, protector…) is described the same way:

| Element | Role |
| --- | --- |
| Type | Selective, drive-in, mezzanine, etc. |
| Parameters | The settings entered by the user. |
| Position | Location and rotation on the plan, building level. |
| Rules | Checks that produce warnings. |
| Geometry | What is drawn in 2D and 3D. |
| BOM lines | What the object adds to the parts list. |

This way, adding an object type does not mean rewriting the plan, the BOM, the quote or the PDFs.

---

## Package 0: foundation

**Goal.** Prepare the code so that several rows can live on one plan without breaking anything.

**To reuse.** `src/features/system-configurator/configurator.ts` (about 3,700 lines: calculation, rules, BOM and 3D geometry in one file), `src/components/system-configurator.tsx`, `src/features/system-configurator/systems.ts`, the configuration catalog (version 2) and the per-workspace save.

| ID | Requirement | Acceptance test | Priority |
| --- | --- | --- | --- |
| L0-1 | The calculation of a row (dimensions, rules, BOM) is separated from the 3D display and the interface. | The existing tests (`tests/system-configurator.test.mjs`) pass with no change of result. | P1 |
| L0-2 | A row can be calculated without a window or a 3D scene ("headless" calculation). | A test calculates 50 rows in a row without a browser. | P1 |
| L0-3 | A project holds a list of placed objects in the format above, saved with the workspace. | Save, reload: same objects, same positions. | P1 |
| L0-4 | Old saves (a single configuration) open as a one-row plan. | Open three old saves: same BOM as before. | P1 |
| L0-5 | The maximum size of a project save is measured and documented. | A 200-row project saves; beyond that, a clear message. To validate. | P2 |

---

## Package 1: prices and quote

**Goal.** Produce a quote from the existing BOM. This package has the best value for effort.

**Existing.** The BOM (Summary & BOM section, CSV export) has no prices. `src/warehouse-budget.ts` calculates a per-position budget, not to be confused with this.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L1-1 | An administrator imports a price list (Excel or CSV): reference, description, price, currency, unit. | Import 500 lines; errors (duplicate, empty price) are listed line by line without blocking the rest. | P1 | 6, 7, 9.3 |
| L1-2 | Each BOM line gets its price by reference. A line without a price is flagged, not silently set to zero. | A 40-line BOM with 3 lines missing a price shows "3 lines without price" and the total says so. | P1 | 6, 9.1 |
| L1-3 | The price can also come from a goods group (for example "beams") when the part has no price of its own. | Remove the price of a beam: the group price applies and the line is marked "group price". | P2 | 6 |
| L1-4 | Cost factors add to the total: discount, installation, packaging, handling, transport. Each is a percentage or an amount. | A total of 10,000 with 5% discount then 8% installation gives the expected result, and the order of application is shown. | P1 | 6, 9.1 |
| L1-5 | An installation cost can be calculated from a time per part and an hourly rate. | Time and rate entered: the installation cost appears as a separate line. | P2 | 9.1 |
| L1-6 | The BOM also shows the total weight. | The total weight is the sum of unit weight × quantity, checked on a hand-calculated example. | P2 | 9.1 |
| L1-7 | A PDF quote contains: client and project header, lines, factors, total, terms and validity. | A reference quote is reviewed and approved by someone in sales. To validate. | P1 | 6 |
| L1-8 | The displayed price changes when the configuration changes, with no user action. | Add a level: the total goes up within a second. | P1 | 9.1 |
| L1-9 | Profiles hide prices (for example an outside agent sees the BOM without prices). The server does not send prices to these profiles. | An account without price rights receives no price in the API response. | P1 | 9.2 |
| L1-10 | Prices are versioned: a quote keeps the price list it used. | Change the list; the old quote keeps its prices. | P2 | |
| L1-11 | Prices are not in the client export unless explicitly chosen. | Client export has no prices by default. To validate. | P1 | |

**To validate.** Source of prices (file supplied by Checkpoint or by the manufacturer), currency (CAD), taxes, rounding.

---

## Package 2: underlay (PDF and DWG)

**Goal.** Start from the client's real building.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L2-1 | The user drags a PDF into the plan. They choose the page and the area to use. | A 5-page PDF: choose page 3 and a rectangular area. | P1 | 3 |
| L2-2 | Scaling: the user measures a known length on the PDF and types the real value; the whole underlay is rescaled. | Measure 200 px, enter 10 m; a check length of 20 m measured afterwards is accurate to within 0.5%. To validate. | P1 | 3 |
| L2-3 | The underlay can be moved, rotated, hidden, locked. | Locked, it does not move when a row is moved. | P1 | 3 |
| L2-4 | The underlay is visible in 2D and, optionally, flat in 3D. | 3D option ticked: the PDF spreads under the racks. | P2 | 3 |
| L2-5 | DWG (and DXF) import: the user first defines a zero point, then imports the plan. | The same DWG imported with the same zero point lands in the same place every time. | P1 | 4 |
| L2-6 | Layers panel: list, filter, visibility, colour, whether to snap to it or not. | Hiding a layer removes it from the screen; snapping no longer happens on it. | P1 | 4 |
| L2-7 | Clicking an element highlights its layer. | Click a column: the "columns" layer is highlighted in the list. | P2 | 4 |
| L2-8 | "Walls from a layer": a layer (columns, walls) becomes a solid 3D structure used by collision detection. | The columns layer of a test DWG produces the right number of columns. | P1 | 4, 8 |
| L2-9 | The DWG unit (inches, mm…) is detected or asked; an inconsistent unit is flagged. | A DWG in mm imported as inches shows a size warning. | P1 | 9.3 |
| L2-10 | The underlay stays inside the project (no link to a local file). | Open the project on another computer: the underlay is there. | P1 | |
| L2-11 | Maximum file size and import time are shown; a file that is too heavy is refused with a clear message. | A 50 MB DWG: message, or import within the set limit. To validate. | P2 | |

**Out of scope for this package.** DWG export, IFC or Revit import: no source describes them.

---

## Package 3: drawing on the plan

**Goal.** Place, move and copy rows on the plan, with a collision warning.

**To reuse.** `src/warehouse-study.ts` (column grid, clearances, row collisions), the System Configurator 3D editing (drag a beam, a frame), the snapping measure tool.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L3-1 | "Row" tool: one click places the start, a second click the end; the row is drawn in 2D and 3D at the same time. | Draw a 12-bay row; it appears in both views. | P1 | 1 |
| L3-2 | The row follows the settings of the chosen configuration (frame, beams, levels, decks…). | Change the number of levels in the configuration: all rows of that type change. | P1 | 1, 9.1 |
| L3-3 | A whole number of bays: the drawn length rounds to a number of bays, or the last bay adjusts (user's choice). | Draw 30 ft with 8 ft bays: 3 bays of 8 ft plus a message about the 6 ft left over, or 4 adjusted bays. | P1 | 1 |
| L3-4 | Snapping: to walls, columns, other rows, the grid, CAD layers. The snap found is announced at the cursor. | Move a row near a wall: it stops at the set clearance. | P1 | 4, 5 |
| L3-5 | Settings box before placing: Tab moves between fields, the space bar changes an option, an exact number is typed on the keyboard. | Place a 5,000 mm row using the keyboard only. | P2 | 5 |
| L3-6 | Back-to-back rows: a second row paired with the row spacer ("flue") set. | Two back-to-back rows: the entered gap is respected and measured. | P1 | 1 |
| L3-7 | Collision detection with columns and walls. A row touching an obstruction is marked red with the reason. | Place a row on a column: red, with the message "column conflict". | P1 | 1, 4 |
| L3-8 | By the user's choice: automatically remove the load positions in conflict with a column, or refuse the placement. | "Remove" option: the bay loses the conflicting position; the BOM follows. | P2 | 1 |
| L3-9 | Minimum aisle: warning if the aisle between two rows is narrower than the value for the chosen truck. | Truck needing 12 ft, aisle of 10 ft: warning. To validate (values per truck). | P1 | |
| L3-10 | Move, rotate, copy, align, delete one or several rows. Undo and redo. | Copy 5 rows, undo: back to the exact state. | P1 | |
| L3-11 | Continuous placement: after one placement, a new row follows the cursor and aligns with the previous one. | Place 4 parallel rows with 4 clicks. | P2 | 5 |
| L3-12 | Overlap detection between rows and between any placed objects. | Two rows overlapping: warning. | P1 | |
| L3-13 | Performance: a 200-row plan stays smooth (reduced detail at a distance, load details hidden above a threshold). | 200 rows: more than 30 frames per second on a reference desktop computer. To validate (reference hardware). | P2 | 9.2 |
| L3-14 | 2D and 3D navigation: mouse-wheel zoom, pan, orbit, camera height. | Same gestures in 2D and 3D. | P2 | 5 |

---

## Package 4: global BOM, lasso and tags

**Goal.** Price a whole warehouse, or an area, or a phase.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L4-1 | A project's BOM gathers all rows, with a "where" column (row, area, level). | Three identical rows: quantities ×3 and detail per row. | P1 | 1, 7 |
| L4-2 | Lasso: the user draws around an area (rectangle or free form); the BOM of that area is shown. | Select 2 rows out of 5: the list holds only those 2 rows. | P1 | 1, 6 |
| L4-3 | Tags: categories created by the user (for example "Phase"), each with coloured values (Phase 1, 2, 3). | Create "Phase" with 3 values and 3 colours. | P1 | 6 |
| L4-4 | A tag is applied by rectangle, free form or object by object, and is visible in 2D and 3D. | Tag 4 rows as Phase 1; they are coloured in both views. | P1 | 6 |
| L4-5 | The BOM can be filtered by tag, and so can the quote. | "Phase 2" filter: list and total for phase 2 only. | P1 | 6 |
| L4-6 | A part shared by several rows (a frame shared back to back) is counted only once. | Two back-to-back rows: the number of frames matches the hand calculation. | P1 | |
| L4-7 | Excel and CSV export of the BOM, with accents readable in Excel. | Open the CSV in Excel: no damaged character. | P1 | 7, 9.2 |
| L4-8 | A "legend" counts pallet or load positions (total, per product) and compares them with an entered need. | Need of 2,000 positions, 1,960 drawn: warning "40 missing". | P1 | 9.2 |
| L4-9 | Sending the BOM to the company's management system (Zoho or ERP). | A test BOM arrives in the target tool with the right references. To validate (target system). | P3 | 9.2 |

---

## Package 5: sheets and documents

**Goal.** Produce the documents the client and the installer receive.

**To reuse.** `src/features/system-configurator/pdf-elevation.ts` and `elevation-report-pdf.ts` (PDF elevations), the pallet load report.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L5-1 | A sheet is a templated page: title block, logo, title, date, scale, sheet number. | Three sheets of the same project share the same title block. | P1 | 6 |
| L5-2 | Views are placed on a sheet: 2D plan of an area, 3D view, elevation, BOM. Drag, resize. | One sheet with a plan, an elevation and a BOM. | P1 | 1, 6 |
| L5-3 | Dimensioned installation plan: top view with rows, aisles, distances to walls and columns, row numbers. | The displayed dimensions equal the model values to within 1 mm. | P1 | 9.2 |
| L5-4 | Anchor plan: position of each foot and the anchor type. | The number of anchors equals the one in the BOM. | P1 | 9.2 |
| L5-5 | Section symbols: placing a section line on a bay or on a row generates the matching elevation on the sheet. | A section in the middle of a row gives the elevation of the chosen bay. | P1 | 1, 9.1 |
| L5-6 | Side elevation, at the start or the middle of a row. | The dimensioned beam heights equal those of the model. | P2 | 9.1 |
| L5-7 | Elevation dimensions include rail lengths, distance between frames and heights. | A reference set of dimensions is reviewed by a draftsperson. To validate. | P2 | 9.2 |
| L5-8 | Sheet display options: black and white, scale, orientation, visible layers. | Black and white mode gives a PDF with no colour. | P2 | 6 |
| L5-9 | PDF export in colour, whatever the browser print settings. | The PDF of an A3 sheet opens at the right size. | P1 | |
| L5-10 | Sheet templates are saved and shared in the workspace. | A second user reuses the template. | P3 | 6 |

---

## Package 6: rules, structure and capacity

**Goal.** Move from an "indicative" capacity to a calculation an engineer can sign. This is the package where Checkpoint's decisions matter most.

**Existing.** The capacity of a beam pair is indicative (`configurator.ts`); floor capacity and level warnings are simple checks.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L6-1 | Site parameters: country, design code, seismic (ground acceleration, soil type, importance class, lifetime), snow, address. | Each field is saved with the project and appears on the report. | P1 | 9.1 |
| L6-2 | Capacity tables supplied by the manufacturer: frame, beam, anchor, per chosen code. | An imported reference table replaces the indicative capacity. To validate (supplier). | P1 | 9.1 |
| L6-3 | Structural calculation: for each bay, a load-to-capacity ratio. Below 1: valid; 1 or more: red. | A bay overloaded by 10% shows a ratio of 1.10 in red. | P1 | 9.1 |
| L6-4 | "Best component choice": the system proposes the smallest beam or frame that works, with the price difference. | Test load: proposes the sufficient beam and shows the extra cost. | P2 | 9.1 |
| L6-5 | Structural report saved in the project, dated, with the version of the table and the rule. | Reopen a project: the original report is intact. | P1 | 9.1 |
| L6-6 | Every result says whether it is "calculated with a manufacturer table" or "indicative". | Without a table: "indicative" is shown everywhere, including the PDFs. | P1 | |
| L6-7 | Warning for a configuration the manufacturer does not allow (frame too low for the number of levels). | A forbidden test combination blocks the export. To validate (rules). | P1 | 1 |
| L6-8 | Optional external validation: a call to a manufacturer service (for example a calculation server); its result is added to the report. | Simulated service: success and failure are both shown. | P3 | 9.1 |
| L6-9 | An engineer can lock an approved calculation; any later change marks it "not approved". | Change a level after locking: the status changes. | P2 | |

**To validate with engineering.** Target codes (CSA, ANSI/RMI, other), seismic level per region, who signs, legal text of the report.

---

## Package 7: levels and mezzanine

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L7-1 | Building levels (floors): rectangular, round or free form; ceiling height; floor material or colour. | Two levels with different colours. | P2 | 8 |
| L7-2 | Activate or hide a level; each object belongs to a level. | Hiding level 2 hides its objects and removes them from the calculation view. | P2 | 8 |
| L7-3 | Openings in a floor (stairwell, passage). | An opening prevents placing an object on its surface. | P3 | 8 |
| L7-4 | Mezzanine: floor on a freestanding structure or on racks; adjustable load per square metre (starting value to validate). | Change the load from 250 to 500 kg/m²: structure and price change. | P2 | 9.1 |
| L7-5 | Stair (height, landing side), pallet gate, platform, transfer aisle: each placed with a click. | A 1,000 mm high stair appears with its parts in the BOM. | P2 | 9.1 |
| L7-6 | Automatic guardrails on open edges. | The edges of a rectangular mezzanine get guardrails, except at the accesses. | P2 | 9.1, 7 |

---

## Package 8: other storage systems

Each system is an object type of the common model, with its own rules, geometry and BOM. The depths and slopes in Warehouse study are **concept choices**, not manufacturer specifications.

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L8-1 | Drive-in and push-back configurable like selective (rails, lane depth, truck rules). | A drive-in row 5 pallets deep comes out with its BOM. | P2 | product pages |
| L8-2 | Pallet flow (rollers, slope, two FIFO aisles). | The roller slope is shown and checked against an allowed range. To validate. | P3 | |
| L8-3 | Cantilever: columns and arms, adjustable positions and lengths, roll-off protectors. | A 3 m arm is added at 4 different levels. | P3 | product pages |
| L8-4 | Protectors (guardrails, bollards, post protectors) placed on the plan, at row ends or on a free line. | The end-of-row protectors follow the row when it is moved. | P2 | |
| L8-5 | Shelving. | A perforated shelf with the manufacturer's capacity. | P3 | product pages |
| L8-6 | Sloped roof: a row shortens bay by bay following a sloping height limit. | A sloped roof limits each frame's height; no frame exceeds it. | P3 | 9.2 (a CET limit) |
| L8-7 | Stair inside a rack: neighbouring beams are shortened. | To validate with a manufacturer. | P3 | 9.2 (a CET limit) |

---

## Package 9: client presentation

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L9-1 | Read-only 3D viewing link, no account, with an expiry date. | The link opens in a private browser window and expires on the set date. | P2 | |
| L9-2 | Saved views (cameras) and an automatic tour between them. | Three saved views play in order. | P3 | 6 |
| L9-3 | High-quality render image (lighting, materials). | A 3,840 px image with no jagged edges. To validate. | P3 | 6 |
| L9-4 | Export of a 3D model (GLB, already present) of the full plan. | The GLB opens in an external viewer. | P2 | |
| L9-5 | 360° panorama. | A navigable panoramic image. | P3 | 8 |
| L9-6 | Client logo applied to pallets or loads. | A logo appears on all loads of a product. | P3 | 1, 9.2 |
| L9-7 | Animated people, trucks and vehicles for presentations. Virtual reality and sending to a rendering engine: outside this package. | | P3 | 6, 9.5 |

---

## Package 10: teamwork

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L10-1 | Version history: who, when, what, with a mandatory comment on save. | Ten saves, ten history lines. | P2 | 2 |
| L10-2 | Return to a previous version. | Restore version 3: the project is identical to it. | P2 | 2 |
| L10-3 | Areas of a project opened read-only while others edit. | Two users: one edits area A, the other sees it without being able to change it. | P3 | 2 |
| L10-4 | Approval request for a sheet, with a comment, status in real time. | The approver receives the request; the status updates for everyone. | P3 | 2 |
| L10-5 | Attachments (images, PDFs, documents) linked to the project. | An attached PDF is still there on reopening. | P3 | 2 |

---

## Package 11: product catalog and prices

| ID | Requirement | Acceptance test | Priority | Source |
| --- | --- | --- | --- | --- |
| L11-1 | The product catalog (part number, description, price, web address, weight, options) is fed from an Excel file. | Import a file of 100 products. | P2 | 9.3 |
| L11-2 | An option can add a surcharge (for example stainless steel). | Choose the option: the price rises by the surcharge. | P3 | 9.3 |
| L11-3 | All imported blocks have the right size: a check compares dimensions with the catalog. | A 3D model at the wrong scale is refused with a message. | P2 | 9.3 |
| L11-4 | The supplier (or the product team) sees how many times each product is used. | A usage table per product over 30 days. | P3 | 9.3 |

---

## Package 12: conveyors (later)

A whole package of its own, with its own rules: transport, accumulation, sorting modules, slopes, automatic supports and guardrails, point-to-point connection, BOM with prices. It will only be specified after packages 0 to 5, if Checkpoint confirms the need. Source: section 7 of the analysis.

---

## Cross-cutting requirements

| ID | Requirement | Acceptance test |
| --- | --- | --- |
| T-1 | Undo and redo on every drawing, entry and deletion action. | Twenty actions, twenty undos, back to the original state. |
| T-2 | Automatic save without loss: closing the browser in the middle of an edit does not destroy the work. | Close, reopen: last state to within 30 seconds. |
| T-3 | Rights: prices, approved calculation and price list reserved for authorized roles, **checked on the server**. | A member without the right never gets the data by calling the API directly. |
| T-4 | Every calculation is covered by an automated test whose values were checked by hand. | Each rule has at least one reference case. |
| T-5 | Results keep the version of the rule used (like `warehouse-concept-3`). | An old report states its rule version. |
| T-6 | Interface usable with the keyboard and on a 1,280 px screen; light and dark themes. | Complete walk through a project with the keyboard. |
| T-7 | No name, symbol or text belonging to another software vendor. | Review before delivery. |
| T-8 | Anonymous usage count per function, to decide the next priorities. | Monthly table per function. To validate (privacy). |

---

## Delivery order

| Order | Package | Depends on | Visible result |
| --- | --- | --- | --- |
| 1 | Package 1: prices and quote | nothing | A PDF quote from a current configuration |
| 2 | Package 0: foundation | nothing (in parallel with package 1) | Nothing visible: the base is ready |
| 3 | Package 2: underlay | package 0 | A real building under the drawing |
| 4 | Package 3: drawing on the plan | packages 0 and 2 | A complete layout with warnings |
| 5 | Package 4: global BOM | package 3 (and package 1 for prices) | A whole-warehouse quote, by area and by phase |
| 6 | Package 5: sheets and documents | packages 3 and 4 | Documents ready for the installer |
| 7 | Package 6: structure and capacity | package 0, **manufacturer tables** | Calculations an engineer can sign |
| 8 | Packages 7, 8: levels, mezzanine, systems | packages 3 and 6 | More configurable products |
| 9 | Packages 9, 10, 11 | packages 3 to 5 | Presentation, teamwork, catalogs |
| 10 | Package 12: conveyors | everything else | To be decided |

Package 6 can start earlier as soon as the capacity tables are supplied: it does not depend on drawing.

## Decisions to make before starting

| Decision | For which package |
| --- | --- |
| Starting price list and currency; who maintains it | 1 |
| Quote template approved by sales | 1 |
| A real building plan (PDF and DWG) for testing | 2 |
| Default units (feet or metres) for a given client | 2 and 3 |
| Minimum aisle values per truck | 3 |
| A model installation plan | 5 |
| Manufacturer capacity tables, target codes, the person who validates | 6 |
| Target management system (Zoho, ERP) | 4 |
| Reference hardware for performance | 3 |

## What this document does not cover

- DWG export, IFC or Revit import, throughput simulation, virtual reality, artificial intelligence, payment: no source describes them, or they are out of scope.
- The numeric values in the tests are examples. The real values (tolerances, aisles, loads) are to be validated.
- The functions come from demonstration videos. Where a detail is missing, it is written "to validate" rather than invented.


---

## Mockup status on 9 December 2026

The interactive mockup (`docs/cet/warehouse-designer.html`) is a separate prototype: it is not in the CPG Studio code. It was used to check the flow and the screens. Its data and prices are samples. The table says, for each requirement, what was tried in the mockup. "Done" means shown in the mockup, not delivered in CPG Studio.

**Legend.** **Done**: shown. **Partial**: only a part (stated). **No**: not in the mockup.

### Package 0: foundation

| ID | Status | Note |
| --- | --- | --- |
| L0-1, L0-2 | Out of scope | Concerns the CPG Studio code. |
| L0-3 | Done | Rows and objects form one list, saved as JSON. |
| L0-4, L0-5 | No | |

### Package 1: prices and quote

| ID | Status | Note |
| --- | --- | --- |
| L1-1 | Partial | Price list pasted as text (no Excel file). Line errors reported. |
| L1-2 | Done | A line without a price is flagged and the total is marked incomplete. |
| L1-3 | No | Prices are set per line; no price by goods group. |
| L1-4 | Done | Discount, freight, installation (hours and rate). Order shown. |
| L1-5, L1-6 | Done | Installation cost per frame, total weight. |
| L1-7 | Partial | Quote on screen, copyable as text. No PDF. |
| L1-8 | Done | The price follows every change. |
| L1-9 | Partial | An "agent" view hides prices, on screen only. Nothing is protected on a server. |
| L1-10, L1-11 | No | |

### Package 2: underlay

| ID | Status | Note |
| --- | --- | --- |
| L2-1 | Partial | PNG and JPG tested. PDF (first page) wired but not verified. |
| L2-2 | Done | Scaling by two points and a real length. |
| L2-3 | Partial | Position, width and opacity adjustable. No rotation or lock. |
| L2-4 | Done | The underlay appears flat in 3D. |
| L2-5 | Partial | **DXF** read, with unit and zero point. **DWG** cannot be read by a browser: export to DXF. |
| L2-6 | Done | Show, snap, colour per layer. |
| L2-7 | No | |
| L2-8 | Done | "Walls" box per layer: thin 3D walls and columns. |
| L2-9 | Done | Unit chosen or detected, size shown before import. |
| L2-10 | Done | The underlay is stored in the project (browser size limit). |
| L2-11 | No | |

### Package 3: drawing on the plan

| ID | Status | Note |
| --- | --- | --- |
| L3-1, L3-3, L3-4, L3-6, L3-7, L3-8, L3-9, L3-10, L3-12, L3-14 | Done | Row, whole bays, snapping, back to back, collisions with columns and walls, load removal, minimum aisle per truck, copy, move, rotate, undo, overlaps, navigation. |
| L3-2 | Partial | Settings change per row and as defaults. No configuration shared across rows. |
| L3-5 | Partial | Settings-box fields by keyboard. No placement with the numeric keypad. |
| L3-11, L3-13 | No | |

### Package 4: global BOM

| ID | Status | Note |
| --- | --- | --- |
| L4-1 | Partial | BOM of the whole project. No "where" column. |
| L4-2, L4-5, L4-8 | Done | Lasso, filter by phase, legend of positions. |
| L4-3, L4-4 | Partial | Three phases with editable colours. Tagging by single row and by lasso. No new category, no free form. |
| L4-6 | Done | A frame shared back to back is counted once, with row spacers added. |
| L4-7 | Partial | CSV copy, no Excel. |
| L4-9 | No | |

### Package 5: sheets and documents

| ID | Status | Note |
| --- | --- | --- |
| L5-1, L5-2, L5-5 | Done | A3 sheet with title block, movable and resizable views, section symbols that generate the elevation. |
| L5-3 | Partial | Sheet plan with row lengths, gaps between rows, building dimensions and section marks. No distances to columns. |
| L5-4 | Partial | Anchor plan: four anchors per frame, count equal to the BOM. No anchor type per foot. |
| L5-6, L5-7 | Partial | Elevation of a bay or a row with level heights, frame height, bay width. No side view. |
| L5-9 | Partial | Sheet copied as SVG, no PDF. |
| L5-8, L5-10 | No | |

### Package 6: structure and capacity

| ID | Status | Note |
| --- | --- | --- |
| L6-2 | Partial | Capacity table pasted as text (beam and frame, in lb). Values stay indicative until a table is loaded. |
| L6-3 | Done | Load-to-capacity ratio per row: green, orange from 0.9, red from 1. Red counts as a conflict. |
| L6-4 | Partial | The configurator compares the three beam lengths for the chosen load. No automatic component choice. |
| L6-5 | Partial | Report copyable as text. It is not saved in the project. |
| L6-6 | Done | Every result says "indicative" or "table". |
| L6-7 | Partial | Frame depth rule against the load. |
| L6-9 | Done | Engineer approval; any later change marks it "not approved". |
| L6-1, L6-8 | No | No site parameters (seismic, soil), no external service. |

### Packages 7 to 12

| ID | Status | Note |
| --- | --- | --- |
| L7-1, L7-2 | Partial | Levels added or removed, elevation and ceiling adjustable, visibility per level. No floor colour. |
| L7-4, L7-6 | Partial | Resizable mezzanine with its panels, columns and guardrails counted. No load per m². |
| L7-3, L7-5 | No | No openings, no stairs. |
| L8-4 | Done | Protectors dropped on the plan. |
| L8-1 to L8-3, L8-5 to L8-7 | No | |
| L9-1 to L9-7 | No | Only a 3D picture can be put on the sheet. |
| L10-1, L10-2 | Partial | Versions with a comment, stored in the browser. |
| L10-3 to L10-5 | No | |
| L11-1 to L11-4 | No | Unit load templates are built in. |
| L12 | Partial | Belt or roller conveyor, supports, rails, drive, BOM. No curves, sorters or connections. |

### Cross-cutting requirements

| ID | Status | Note |
| --- | --- | --- |
| T-1 | Done | Undo and redo. |
| T-2 | Partial | Autosave in the browser, no account. |
| T-6 | Partial | Keyboard and phone screen for the main gestures. |
| T-7 | Done | No name, symbol or text from another software vendor. |
| T-3, T-4, T-5, T-8 | No | |

### What the mockup adds to the specification

- 3D preview of unit loads, with dimensions and the number per bay.
- Tunnel bays (no beam and no load on the first two levels) and adjustable frame depth.
- CAD layers read from a real DXF, column detection, walls generated per layer.
- Sections and elevations generated from the model.
- Truck type (counterbalance, reach, very narrow aisle): green or red aisle band, lift height, rated load reduced with height, truck-specific BOM lines (floor guides for very narrow aisle, markings for the others, trucks to buy). Complements L3-9.
- Two workspaces: Warehouse layout and Architecture.
- Rack options as in the CPG Studio System Configurator: beam type, safety pin, deck (waterfall or drop-in wire mesh, bars), post profile, gauge and slots, bracing pattern, base plate, anchor, shims, organizer, protector type. They change the 3D, the BOM and the anchor plan, not the capacity. The CET videos do not show this level of detail; it probably comes from manufacturer extensions (to verify).
- Right-click or double-click on a plan object: properties window with X and Y position, level, rotation, distance to the neighbouring row (above, below, left, right, choosing to move one or the other) and distance to the walls. Right-click on empty space: add a row, protector, mezzanine, paste. As in Archicad. Complements L3-10.
- Unit load templates: one click applies the template to the chosen row (or to all rows, or to new rows); size, weight and colour editable; the real load size is drawn in 2D and 3D, and a warning flags a load too tall for the level pitch.
- Editable truck table: add, delete, set aisle, lift, load, price, floor guide.
- Editable BOM: description, quantity (with the calculated quantity shown), price, free lines and hidden lines, all saved with the project. It complements L1-2, L1-4 and L4-1.

To decide before development: whether the starting point is a DXF or a PDF, the real price list, and the capacity tables (package 6).
