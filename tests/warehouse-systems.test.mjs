import assert from "node:assert/strict";
import { test } from "node:test";
import {
  newStudy,
  layout,
  palletCells,
  rackBlocks,
  clientReport,
  buildingResult,
} from "../src/warehouse-study.ts";
import { storageRules } from "../src/warehouse-systems.ts";
function study(system) {
  const s = newStudy();
  Object.assign(s.building, {
    length: 150,
    width: 160,
    height: 22,
    columnGap: 1,
    front: 4,
    back: 4,
    left: 4,
    right: 4,
  });
  s.products[0].demand = 10000;
  s.system = system;
  s.truck = storageRules[system].trucks[0];
  return s;
}
test("Double Deep counts two physical positions in each depth lane and blocks unsuitable trucks", () => {
  const s = study("Double Deep"),
    r = layout(s);
  assert(r.capacity > 0);
  for (const b of r.bays) {
    assert.equal(b.palletsDeep, 2);
    assert.equal(b.width, 2 * b.cellDepth);
    assert.equal(b.positions, b.palletsAcross * 2 * b.levels);
    assert.equal(palletCells(b).length, b.palletsAcross * 2);
  }
  s.truck = "single";
  assert.equal(layout(s).capacity, 0);
  assert.match(layout(s).warnings.join(" "), /Double Reach/);
  assert.equal(
    clientReport(study("Double Deep"), "Test").storageRules.palletsDeep,
    2,
  );
});
test("Push Back reserves three-deep single-SKU channels and includes incline in height clearance", () => {
  const s = study("Push Back"),
    r = layout(s);
  assert(r.capacity > 0);
  for (const b of r.bays) {
    assert.equal(b.palletsDeep, 3);
    assert.equal(b.palletsAcross, 1);
    assert.equal(b.positions, b.levels * 3);
    assert.equal(Math.max(...palletCells(b).map((c) => c.rise)), 0.18);
  }
  s.building.height = 20;
  assert.equal(layout(s).allocations[0].possible, 2);
  s.system = "Single Selective";
  assert.equal(layout(s).allocations[0].possible, 3);
});
test("Drive In uses open five-deep channels and a conservative truck restriction", () => {
  const s = study("Drive In"),
    r = layout(s);
  assert(r.capacity > 0);
  assert.equal(storageRules[s.system].mechanism, "drive");
  assert(
    r.bays.every(
      (b) =>
        b.palletsAcross === 1 &&
        b.palletsDeep === 5 &&
        b.positions === b.levels * 5,
    ),
  );
  s.truck = "vna";
  assert.equal(layout(s).capacity, 0);
  assert.match(layout(s).warnings.join(" "), /Counter Balance/);
});
