import assert from "node:assert/strict";
import test from "node:test";
import { applyFindings, doubts, turnSpace, turnsFor } from "../src/warehouse-ai.ts";
import { buildingResult, collider, fitBays, layout, newStudy, readBays, sayBays } from "../src/warehouse-study.ts";

const of = (n, bay) => Array(n).fill(bay);
// A building of 312'-8" x 1142'-8": its chains are 2'-8" short, the first columns stand 1'-4" off the walls.
const across = [57, ...of(6, 42.17)],
  along = [45, 43, ...of(9, 50), 2, ...of(12, 50)];
const space = {
  building: { x0: 260, y0: 151, x1: 364, y1: 735 }, width_ft: 312.67, length_ft: 1142.67, area_sqft: 356200, clear_height_ft: 40,
  column_spacing_x_ft: 42.17, column_spacing_y_ft: 50, bays_x_ft: across, bays_y_ft: along, dock_side: "left", zones: [],
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} is not ${b}`);

test("bays that are not equal put every column where the plan has it", () => {
  const plan = { src: "", name: "p", px: 2200, py: 1424, width: 100, x: 0, z: 0, opacity: 1 },
    turned = turnSpace(space, turnsFor("left")),
    { building } = applyFindings(newStudy(), plan, turned, 1142.67, 312.67),
    g = buildingResult(building);
  assert.deepEqual(doubts(space, plan, 312.67, 1142.67), []);
  // From the docks: 1.3 ft, the 57 ft bay, then six of 42.17.
  assert.equal(g.linesX.length, 8);
  close(g.linesX[0], 1.325);
  close(g.linesX[1], 58.325);
  close(g.linesX[2], 100.495);
  // The top of the plan is now on the right: the 45 and 43 ft bays end the width.
  assert.equal(g.linesY.length, along.length + 1);
  close(g.linesY.at(-1) - g.linesY.at(-2), 45);
  close(g.linesY.at(-2) - g.linesY.at(-3), 43);
  assert.deepEqual([g.spacingX, g.spacingY, g.unevenX, g.unevenY], [42.17, 50, true, true]);
  // No rack stands on a column.
  const hits = collider(building), result = layout({ ...newStudy(), building });
  assert.ok(result.bays.length && result.bays.every((b) => !hits(b.x, b.z, b.width, b.depth)));
});

test("another size or another spacing goes back to equal bays", () => {
  const b = { ...newStudy().building, length: 200, width: 100, spacingX: 40, spacingY: 50, gridX: [60, 40, 40, 60] };
  assert.deepEqual(buildingResult(b).linesX, [0, 60, 100, 140, 200]);
  assert.deepEqual(buildingResult({ ...b, length: 240 }).linesX, [0, 40, 80, 120, 160, 200, 240]);
  assert.deepEqual(buildingResult({ ...b, spacingX: 50 }).linesX, [0, 50, 100, 150, 200]);
});

test("bays of something else are refused, and what is typed is read", () => {
  assert.equal(fitBays(across, 843.67), undefined);
  assert.equal(fitBays([...across, 70], 312.67), undefined);
  assert.equal(fitBays([], 100), undefined);
  assert.equal(sayBays(across), "57 + 6 × 42.17");
  assert.deepEqual(readBays("57 + 6 x 42.17"), across);
  assert.deepEqual(readBays(sayBays(along)), along);
  assert.equal(readBays("57 + about 6"), undefined);
  assert.match(doubts({ ...space, bays_x_ft: [57, 42.17] }, { px: 2200, py: 1424 }, 312.67, 1142.67).join(), /add up to 99.2 ft/);
});
