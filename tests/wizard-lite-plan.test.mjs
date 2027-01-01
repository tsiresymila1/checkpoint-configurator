import assert from "node:assert/strict";
import test from "node:test";
import { turnSpace } from "../src/warehouse-ai.ts";
import { doorsOf } from "../src/wizard-lite/domain/doors.ts";
import { buildingsOf, complete, dockWall, drawPlan, forAnother, forShare, OUTSIDE, spacesOf } from "../src/wizard-lite/domain/plan.ts";
import { fresh } from "../src/wizard-lite/domain/saved.ts";

// A made-up building of 200 x 400 ft with its docks on the left, cut in two units of 240 and 160 ft.
const page = { px: 1000, py: 1000 };
const none = { clear_height_ft: null, column_spacing_x_ft: null, column_spacing_y_ft: null, zones: [] };
const found = {
  ...none, name: "Building A", kind: "building", building: { x0: 100, y0: 100, x1: 300, y1: 500 }, width_ft: 200, length_ft: 400, area_sqft: 80000, clear_height_ft: 36,
  column_spacing_x_ft: 50, column_spacing_y_ft: 40, bays_x_ft: [50, 50, 50, 50], bays_y_ft: Array(10).fill(40), dock_side: "left", dock_doors: 12,
  docks: [{ kind: "dock", side: "left", doors: 8, start: 120, end: 280 }, { kind: "dock", side: "left", doors: 4, start: 380, end: 460 }, { kind: "drive_in", side: "left", doors: 1, start: 470, end: 490 }, { kind: "dock", side: "right", doors: 2, start: 200, end: 240 }],
  recesses: [{ x0: 260, y0: 100, x1: 300, y1: 130 }],
  zones: [{ kind: "obstacle", label: "S. ELEC", box: { x0: 100, y0: 480, x1: 120, y1: 500 } }],
  others: [
    { ...none, name: "Building A - Unit 1", kind: "unit", building: { x0: 100, y0: 100, x1: 300, y1: 340 }, width_ft: 200, length_ft: 240, area_sqft: 48000 },
    { ...none, name: "Building A - Unit 2", kind: "unit", building: { x0: 100, y0: 340, x1: 300, y1: 500 }, width_ft: 200, length_ft: 160, area_sqft: 32000 },
  ],
  facts: [{ label: "Lot", value: "5 ac" }], evidence: ["x"], questions: [],
};

test("a building read on a page is drawn with its doors, its corner cut out and its units at their places", () => {
  const { study, lite } = drawPlan(fresh(), found, 0, page, null);
  // The docks on the left come to the front: the length of the page is now the width.
  assert.deepEqual([study.building.width, study.building.length, study.building.height], [400, 200, 36]);
  assert.equal(lite.operation.dockDoors, 12);
  // From the bottom of the page: four doors between 40 and 120 ft, then eight between 220 and 380 ft.
  assert.deepEqual(lite.plan.doors, [50, 70, 90, 110, 230, 250, 270, 290, 310, 330, 350, 370]);
  assert.deepEqual(lite.plan.driveIns, [20]);
  assert.deepEqual(doorsOf(study.building, study.zones, 12, lite.plan), lite.plan.doors);
  assert.notDeepEqual(doorsOf(study.building, study.zones, 10, lite.plan), lite.plan.doors);
  const corner = study.zones.find((z) => z.name === OUTSIDE), room = study.zones.find((z) => z.name === "S. ELEC");
  assert.deepEqual([corner.x, corner.z, corner.width, corner.length], [370, 160, 30, 40]);
  assert.deepEqual([room.kind, room.x, room.z], ["mechanical", 0, 0]);
  assert.deepEqual(lite.plan.units.map((u) => [u.name, u.x, u.width, u.length]), [["Unit 1", 160, 240, 200], ["Unit 2", 0, 160, 200]]);
});

test("a unit has the bays and the doors of its part of the building", () => {
  const all = spacesOf(found), two = complete(all[2], all);
  assert.deepEqual(two.bays_y_ft, [40, 40, 40, 40]);
  assert.deepEqual(two.bays_x_ft, [50, 50, 50, 50]);
  assert.equal(two.clear_height_ft, 36);
  assert.deepEqual(two.docks.map((g) => [g.kind, g.doors, g.start, g.end]), [["dock", 4, 380, 460], ["drive_in", 1, 470, 490]]);
  assert.equal(dockWall(two), "left");
  const { study, lite } = drawPlan(fresh(), found, 2, page, null);
  assert.deepEqual([study.building.width, study.building.length, lite.plan.doors.length, lite.plan.units.length], [160, 200, 4, 0]);
});

test("doors stay on their wall whichever way the page turns", () => {
  const back = turnSpace(turnSpace(found, 1), 3);
  assert.deepEqual(back.docks, found.docks);
  assert.deepEqual(turnSpace(found, 2).docks[0], { kind: "dock", side: "right", doors: 8, start: 720, end: 880 });
});

test("a share link does not carry what else is written on the sheet", () => {
  const made = forShare(drawPlan(fresh(), found, 0, page, null));
  assert.deepEqual([made.lite.plan.found.facts, made.lite.plan.found.evidence], [[], []]);
  assert.equal(made.lite.plan.doors.length, 12);
});

test("rooms read by eye stand against the walls and beside each other", () => {
  const { study } = drawPlan(fresh(), { ...found, docks: [], dock_side: "top", zones: [
    { kind: "office", label: "Toilets", box: { x0: 225, y0: 102, x1: 263, y1: 160 } }, { kind: "obstacle", label: "Stairs", box: { x0: 180, y0: 104, x1: 228, y1: 150 } },
  ] }, 0, page, null);
  const at = (name) => { const z = study.zones.find((x) => x.name === name); return [z.x, z.z, z.width, z.length]; };
  assert.deepEqual(at(OUTSIDE), [160, 0, 40, 30]);
  // The office ends at the corner cut out, the stairs at the office.
  assert.deepEqual(at("Toilets"), [125, 0, 35, 60]);
  assert.deepEqual(at("Stairs"), [80, 0, 45, 50]);
});

test("the other building of a page becomes a project with the same pallets and its own floor", () => {
  const two = { ...found, others: [...found.others, { ...none, name: "Building B", kind: "building", building: { x0: 500, y0: 100, x1: 700, y1: 400 }, width_ft: 200, length_ft: 300, dock_side: "top", dock_doors: 7 }] };
  assert.deepEqual(buildingsOf(two).map((b) => [b.index, b.space.name, b.units]), [[0, "Building A", 2], [3, "Building B", 0]]);
  const first = drawPlan(fresh(), two, 0, page, null);
  first.study.products[0].demand = 1234;
  first.lite = { ...first.lite, postalCode: "H7L 1A1", slab: { thickness: 8 }, siblings: [{ id: "x", name: "y", index: 3 }], operation: { ...first.lite.operation, skus: 50 } };
  first.costs = [{ id: "1", label: "Office", amount: 5 }];
  const other = drawPlan(forAnother(first, "Site - Building B"), two, 3, page, null);
  assert.deepEqual([other.name, other.study.building.width, other.study.building.length], ["Site - Building B", 200, 300]);
  // The docks, the slab, the rooms and the costs are those of a building; the pallets and the operation go with it.
  assert.deepEqual([other.lite.operation.dockDoors, other.lite.operation.skus, other.lite.postalCode, other.study.products[0].demand], [7, 50, "H7L 1A1", 1234]);
  assert.deepEqual([other.study.zones, other.costs, other.lite.slab, other.lite.siblings, other.study.rows], [[], [], {}, undefined, undefined]);
});
