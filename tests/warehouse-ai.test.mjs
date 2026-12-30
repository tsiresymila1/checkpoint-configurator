import assert from "node:assert/strict";
import test from "node:test";
import { applyFindings, doubts, turnSpace, turnsFor, turnWords } from "../src/warehouse-ai.ts";
import { snapBox, wordLines } from "../src/warehouse-underlay.ts";
import { layout, newStudy } from "../src/warehouse-study.ts";
import { withRows } from "../src/warehouse-design.ts";

const plan = { src: "", name: "p.pdf", px: 2000, py: 1000, width: 100, x: 5, z: 5, opacity: 0.5 };
const found = {
  building: { x0: 100, y0: 200, x1: 900, y1: 800 },
  width_ft: 400, length_ft: 150, clear_height_ft: 30, column_spacing_x_ft: 40, column_spacing_y_ft: 50,
  zones: [{ kind: "office", label: "Office", box: { x0: 100, y0: 200, x1: 300, y1: 400 } }],
  evidence: [], questions: [],
};

test("what the AI read sizes the building, places the plan and keeps its zones free", () => {
  const s = newStudy(), result = applyFindings(s, plan, found, 400, 150);
  assert.equal(result.building.width, 400);
  assert.equal(result.building.height, 30);
  assert.equal(result.building.spacingY, 40);
  assert.equal(result.building.spacingX, 50);
  // The corner of the building drawn on the plan lands on the corner of the floor.
  assert.ok(Math.abs(result.plan.x + 0.1 * result.plan.width) < 1e-6);
  assert.ok(Math.abs(result.plan.z + 0.2 * (result.plan.width / 2)) < 1e-6);
  const [office] = result.zones;
  assert.ok(Math.abs(office.length - 100) < 1e-6 && Math.abs(office.width - 50) < 1e-6);
  const next = { ...withRows({ ...s, building: result.building }), tunnels: result.zones };
  assert.ok(layout(next).bays.every((b) => !(b.x < office.length && b.z < office.width)));
});

test("a plan turned to put its docks in front keeps every place and every size", () => {
  const space = { ...found, dock_side: "left", width_ft: 312.67, length_ft: 1142.67, column_spacing_x_ft: 42.17, column_spacing_y_ft: 50 },
    turned = turnSpace(space, turnsFor("left"));
  assert.deepEqual([turned.width_ft, turned.length_ft, turned.column_spacing_x_ft, turned.column_spacing_y_ft], [1142.67, 312.67, 50, 42.17]);
  // The office stood against the left wall, at its top: it is now on the front wall, at its right end.
  assert.deepEqual(turned.zones[0].box, { x0: 600, y0: 100, x1: 800, y1: 300 });
  assert.deepEqual(turned.building, { x0: 200, y0: 100, x1: 800, y1: 900 });
  for (const side of ["left", "right", "top", "bottom"]) {
    const once = turnSpace(space, turnsFor(side)), back = turnSpace(once, (4 - turnsFor(side)) % 4);
    assert.deepEqual(back.building, space.building);
    assert.equal(back.width_ft, space.width_ft);
  }
  assert.equal(turnWords("0,250,-90 18 PORTES DE QUAI\nnot a place", 1), "750,0,0 18 PORTES DE QUAI\nnot a place");
  // A building over 1,000 ft is not cut.
  assert.equal(applyFindings(newStudy(), plan, turned, 1142.67, 312.67).building.width, 1142.67);
});

test("figures that contradict each other are said", () => {
  const sheet = { px: 2200, py: 1424 },
    a = { ...found, building: { x0: 260, y0: 151, x1: 364, y1: 735 }, area_sqft: 356200, column_spacing_x_ft: 42.17, column_spacing_y_ft: 50 };
  assert.deepEqual(doubts({ ...a, column_spacing_x_ft: null, column_spacing_y_ft: null }, sheet, 312.67, 1142.67), []);
  // The sizes of the wrong way, then of the wrong building; bays that are not equal.
  assert.equal(doubts({ ...a, column_spacing_x_ft: null, column_spacing_y_ft: null }, sheet, 1142.67, 312.67).length, 1);
  assert.match(doubts(a, sheet, 312.67, 843.67)[0], /the plan says 356,200/);
  assert.match(doubts(a, sheet, 312.67, 1142.67).join(), /Bays of 42.2 ft/);
});

test("the texts of a page are kept with their places", () => {
  assert.equal(wordLines([{ x: 341.6, y: 451, angle: -90, value: " 1142' -\n 8\" " }, { x: 1, y: 1, angle: 0, value: " " }]), "342,451,-90 1142' - 8\"");
});

test("an outline read a little beside the walls goes onto them", () => {
  // Walls 3 px thick from 200 to 800 across and 100 to 900 down, and a thin dimension line beside the left one.
  const wall = (n, at) => Math.abs(n - at) <= 1,
    dark = (x, y) => (x >= 199 && x <= 801 && y >= 99 && y <= 901 && (wall(x, 200) || wall(x, 800) || wall(y, 100) || wall(y, 900)) ? 1 : x === 206 ? 0.6 : 0),
    box = snapBox({ x0: 207, y0: 94, x1: 793, y1: 905 }, 1000, 1000, dark);
  assert.deepEqual(box, { x0: 200.5, y0: 100.5, x1: 800.5, y1: 900.5 });
  // Without a line near it, a side stays.
  assert.equal(snapBox({ x0: 400, y0: 100, x1: 800, y1: 900 }, 1000, 1000, dark).x0, 400);
});
