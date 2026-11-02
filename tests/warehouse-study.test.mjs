import assert from "node:assert/strict";
import { test } from "node:test";
import {
  newStudy,
  buildingResult,
  layout,
  activity,
  fleet,
  trucks,
  clientReport,
} from "../src/warehouse-study.ts";
import { newBudget, budgetResult } from "../src/warehouse-budget.ts";
test("building grid uses floor and actual pitch, clearances remain explicit", () => {
  const s = newStudy();
  Object.assign(s.building, {
    length: 500,
    width: 400,
    height: 22,
    front: 8,
    back: 8,
    left: 6,
    right: 6,
  });
  let g = buildingResult(s.building);
  assert.equal(g.area, 200000);
  assert.equal(g.volume, 4400000);
  assert.equal(g.columns.length, 546);
  assert.equal(g.interior, 456);
  assert.equal(g.usableLength, 484);
  assert.equal(g.usableWidth, 388);
  s.building.length = 519;
  g = buildingResult(s.building);
  assert.equal(g.baysX, 25);
  assert.equal(g.spacingX, 20.76);
  s.building.length = 520;
  assert.equal(buildingResult(s.building).columns.length, 567);
});
test("reference shifts and rounded truck thresholds", () => {
  const s = newStudy();
  s.days = 5.5;
  s.shifts = [
    {
      id: "a",
      name: "Morning",
      inbound: 100,
      outbound: 150,
      hours: 8,
      operators: 4,
    },
    {
      id: "b",
      name: "Afternoon",
      inbound: 80,
      outbound: 120,
      hours: 8,
      operators: 4,
    },
  ];
  assert.deepEqual(activity(s), {
    hours: 16,
    weeklyHours: 88,
    inbound: 1440,
    outbound: 2160,
    peak: 150,
    trucks: 56,
    operators: 8,
    maxOperators: 4,
  });
  assert.equal(fleet(154, trucks[2]).count, 7);
  assert.equal(fleet(155, trucks[2]).count, 8);
  assert.equal(fleet(0, trucks[2]).utilization, null);
});
test("selective capacity comes from collision-free actual bays and product allocation", () => {
  for (const length of [50, 100, 200])
    for (const width of [50, 120]) {
      const s = newStudy();
      Object.assign(s.building, {
        length,
        width,
        height: 22,
        columnGap: 1,
        front: 4,
        back: 4,
        left: 4,
        right: 4,
      });
      s.products[0].demand = 10000;
      const r = layout(s);
      assert.equal(
        r.capacity,
        r.bays.reduce((n, b) => n + b.positions, 0),
      );
      assert(r.allocated <= r.capacity);
      assert.equal(r.deficit, r.demand - r.allocated);
      for (const b of r.bays) {
        assert(
          b.x >= 4 &&
            b.z >= 4 &&
            b.x + b.width <= width - 4 &&
            b.z + b.depth <= length - 4 + 1e-8,
        );
        for (const c of buildingResult(s.building).columns)
          assert(
            !(
              b.x < c.x + 1.25 &&
              b.x + b.width > c.x - 1.25 &&
              b.z < c.z + 1.25 &&
              b.z + b.depth > c.z - 1.25
            ),
          );
      }
    }
});
test("insufficient height and unsupported systems never invent capacity; client report is allowlisted", () => {
  const s = newStudy();
  s.products[0].height = 240;
  assert.equal(layout(s).capacity, 0);
  s.system = "Unlisted System";
  assert.equal(layout(s).capacity, 0);
  s.budget = { secret: 123 };
  s.building.cost = { secret: 123 };
  s.products[0].price = { secret: 123 };
  s.shifts[0].cost = { secret: 123 };
  assert(!JSON.stringify(clientReport(s, "Test")).includes("secret"));
});
test("budget percentages use the same subtotal and preserve explicit fleet overrides", () => {
  const s = newStudy(),
    b = newBudget();
  s.building.height = 22;
  s.products[0].demand = 2000;
  const capacity = layout(s).capacity;
  b.positionRates[s.system] = 240000 / capacity;
  b.truckRates.single = 62500;
  b.fleet = 6;
  b.installation = 12;
  b.freight = 5;
  b.contingency = 8;
  let r = budgetResult(s, b);
  assert.equal(r.storage, 240000);
  assert.equal(r.subtotal, 615000);
  assert.equal(r.total, 768750);
  b.buildingRate = 1;
  r = budgetResult(s, b);
  assert.equal(r.total, (615000 + 2500) * 1.25);
  s.shifts[0].outbound = 1000;
  assert.equal(budgetResult(s, b).fleet, 6);
  b.fleet = null;
  assert.equal(budgetResult(s, b).fleet, 40);
});
