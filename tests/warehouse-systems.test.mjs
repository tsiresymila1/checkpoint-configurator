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
  s.products = s.products.slice(0, 1);
  Object.assign(s.building, {
    length: 150,
    width: 160,
    height: 22,
    columnGap: 1,
    columnWidth: 0.5,
    columnDepth: 0.5,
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
test("Pallet Flow reserves separate FIFO loading and unloading aisles inside the building", () => {
  const s = study("Pallet Flow"),
    r = layout(s);
  assert(r.capacity > 0);
  assert.equal(r.aisles, r.rows * 2);
  assert.equal(r.accessAisles.length, r.aisles);
  assert.equal(
    r.accessAisles.reduce((n, a) => n + a.width * a.depth, 0),
    r.aisleArea,
  );
  assert(r.bays.every((b) => b.palletsDeep === 4 && b.palletsAcross === 1));
  for (const bay of r.bays) {
    const aisles = r.accessAisles.filter((a) => a.row === bay.row);
    assert.equal(aisles.length, 2);
    assert.equal(aisles[0].x + aisles[0].width, bay.x);
    assert.equal(aisles[1].x, bay.x + bay.width);
  }
  for (const a of r.accessAisles) {
    assert(a.x >= s.building.left);
    assert(a.x + a.width <= s.building.width - s.building.right + 1e-8);
  }
  assert.equal(storageRules[s.system].rotation, "FIFO");
});
test("2 Way Shuttle uses actual eight-deep channels and separates automated reach from forklift lift", () => {
  const s = study("2 Way Shuttle");
  s.building.height = 60;
  s.products[0].levels = 8;
  const r = layout(s);
  assert(r.capacity > 0);
  assert(
    r.bays.every(
      (b) =>
        b.palletsDeep === 8 &&
        b.transferGap === 0 &&
        b.positions === 8 * b.levels,
    ),
  );
  assert.equal(r.bays[0].levels, 8);
  assert.match(
    clientReport(s, "Test").assumptions.join(" "),
    /feeding forklifts only/,
  );
  s.truck = "vna";
  assert.equal(layout(s).capacity, 0);
});
test("4 Way Shuttle reserves a real central lane, split rack blocks and no phantom pallet positions", () => {
  const s = study("4 Way Shuttle"),
    r = layout(s);
  assert(r.capacity > 0);
  assert.equal(
    r.transferArea,
    r.bays.reduce((n, b) => n + b.transferGap * b.depth, 0),
  );
  assert(r.transferArea > 0);
  for (const b of r.bays) {
    assert.equal(b.positions, b.palletsAcross * 8 * b.levels);
    assert.equal(rackBlocks(b).length, 2);
    assert.equal(b.width, 8 * b.cellDepth + b.transferGap);
    const gapStart = b.x + 4 * b.cellDepth,
      gapEnd = gapStart + b.transferGap;
    for (const c of palletCells(b))
      assert(
        c.x + b.cellDepth / 2 <= gapStart + 1e-8 ||
          c.x - b.cellDepth / 2 >= gapEnd - 1e-8,
      );
  }
  const two = layout(study("2 Way Shuttle"));
  assert.notEqual(r.bays[0].width, two.bays[0].width);
  assert.equal(r.bays[0].palletsDeep, two.bays[0].palletsDeep);
});
test("every storage concept conserves physical capacity and product allocation, including partly filled rows", () => {
  for (const system of Object.keys(storageRules))
    for (const demand of [1, 101, 10000]) {
      const s = study(system);
      s.products[0].demand = demand;
      s.products.push({
        ...s.products[0],
        id: "second",
        name: "Second",
        demand: 37,
      });
      const r = layout(s),
        g = buildingResult(s.building);
      assert(r.capacity > 0, system);
      assert.equal(
        r.capacity,
        r.bays.reduce((n, b) => n + b.positions, 0),
      );
      assert.equal(
        r.allocated,
        r.allocations.reduce((n, a) => n + a.allocated, 0),
      );
      assert.equal(r.deficit, r.demand - r.allocated);
      assert(
        r.bays.every((b) => b.allocated >= 0 && b.allocated <= b.positions),
      );
      for (const a of r.allocations) assert(a.allocated <= a.demand);
      for (const b of r.bays) {
        assert(
          b.x >= 4 &&
            b.z >= 4 &&
            b.x + b.width <= s.building.width - 4 + 1e-8 &&
            b.z + b.depth <= s.building.length - 4 + 1e-8,
        );
        for (const c of g.columns)
          assert(
            !(
              b.x < c.x + 1.25 &&
              b.x + b.width > c.x - 1.25 &&
              b.z < c.z + 1.25 &&
              b.z + b.depth > c.z - 1.25
            ),
            system + " column collision",
          );
        for (const cell of palletCells(b)) {
          assert(cell.x >= b.x && cell.x <= b.x + b.width);
          assert(cell.z >= b.z && cell.z <= b.z + b.depth);
        }
      }
    }
});
