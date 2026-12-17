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
  product,
  shift,
} from "../src/warehouse-study.ts";
import { newBudget, budgetResult } from "../src/warehouse-budget.ts";
test("new studies reproduce Omnione starting inputs with feasible product levels and reference activity", () => {
  const s = newStudy();
  assert.deepEqual(s.building, {
    length: 500,
    width: 400,
    height: 22,
    spacingX: 20,
    spacingY: 20,
    columnWidth: 2,
    columnDepth: 2,
    columnGap: 1.5,
    front: 8,
    back: 8,
    left: 6,
    right: 6,
  });
  assert.deepEqual(
    s.products.map(({ id, ...p }) => p),
    [
      {
        name: "Product A",
        width: 40,
        length: 48,
        height: 60,
        demand: 1200,
        levels: 0,
        mode: "double",
        pallet: "CHEP GMA",
        palletWidth: 40,
        palletLength: 48,
      },
      {
        name: "Product B",
        width: 40,
        length: 48,
        height: 80,
        demand: 800,
        levels: 0,
        mode: "auto",
        pallet: "CHEP GMA",
        palletWidth: 40,
        palletLength: 48,
      },
    ],
  );
  assert.deepEqual(
    s.shifts.map(({ id, ...p }) => p),
    [
      { name: "Morning", inbound: 100, outbound: 150, hours: 8, operators: 4 },
      { name: "Afternoon", inbound: 80, outbound: 120, hours: 8, operators: 4 },
    ],
  );
  assert.equal(s.days, 5.5);
  assert.equal(s.truckCapacity, 26);
  assert.equal(s.truck, "single");
  assert.equal(s.system, "Single Selective");
  const r = layout(s);
  assert.equal(r.demand, 2000);
  assert.equal(r.deficit, 0);
  assert.deepEqual(
    r.allocations.map((a) => a.possible),
    [3, 2],
  );
  assert.equal(activity(s).weeklyHours, 88);
  assert.equal(fleet(activity(s).peak, trucks[1]).count, 6);
  const next = newStudy();
  s.products[0].demand = 1;
  s.building.width = 100;
  assert.equal(next.products[0].demand, 1200);
  assert.equal(next.building.width, 400);
  assert.notEqual(s.products[0].id, next.products[0].id);
  assert.equal(product().height, 48);
  assert.equal(product().demand, 500);
  assert.equal(product().levels, 0); // automatic: as many levels as the clear height allows
  assert.equal(shift(2).name, "Night");
  assert.equal(shift(2).inbound, 80);
});
test("new budgets reproduce prototype CAD reference rates, percentages and explicit fleet override", () => {
  const b = newBudget();
  assert.deepEqual(b.positionRates, {
    "Single Selective": 120,
    "Double Deep": 130,
    "Push Back": 250,
    "Drive In": 150,
    "Pallet Flow": 305,
    "2 Way Shuttle": 485,
    "4 Way Shuttle": 900,
  });
  assert.deepEqual(b.truckRates, {
    counter: 48500,
    single: 62500,
    double: 72000,
    vna: 131500,
  });
  assert.equal(b.fleet, 2);
  assert.equal(b.buildingRate, 0);
  assert.equal(b.installation, 12);
  assert.equal(b.freight, 5);
  assert.equal(b.contingency, 8);
  const s = newStudy(),
    r = budgetResult(s, b);
  assert.equal(r.recommended, 6);
  assert.equal(r.fleet, 2);
  b.fleet = null;
  assert.equal(budgetResult(s, b).fleet, 6);
  b.positionRates["Single Selective"] = 0;
  assert.equal(newBudget().positionRates["Single Selective"], 120);
});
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
  assert.equal(Math.max(...g.columns.map((c) => c.x)), 400);
  assert.equal(Math.max(...g.columns.map((c) => c.z)), 500);
  assert(
    g.columns.every((c) => c.x >= 0 && c.x <= 400 && c.z >= 0 && c.z <= 500),
  );
  s.building.length = 519;
  g = buildingResult(s.building);
  assert.equal(g.baysX, 25);
  assert.equal(g.spacingX, 20.76);
  assert(g.columns.some((c) => c.x === 20 && Math.abs(c.z - 20.76) < 1e-8));
  s.building.length = 520;
  assert.equal(buildingResult(s.building).columns.length, 567);
});
test("selective reference uses paired faces, column-free service aisles and no empty trailing bays", () => {
  const s = newStudy(),
    r = layout(s);
  assert.equal(r.capacity, 2000);
  assert.equal(r.allocated, 2000);
  assert.equal(r.rows, 12);
  assert.equal(r.bays.length, 526);
  assert.equal(r.blocked, 262);
  // as in the System Configurator: 40 in along the beam, a standard 96 in beam, a 42 in frame
  assert(r.bays.every((b) => Math.abs(b.width - 42 / 12) < 1e-9));
  const double = r.bays.find((b) => b.palletsAcross === 2);
  assert(Math.abs((double.depth + 0.35) * 12 - 99.25) < 1e-6);
  // shorter bays: the same demand takes fewer rows, so less of the floor
  assert(Math.max(...r.bays.map((b) => b.x + b.width)) > 100);
  assert(r.bays.every((b) => b.allocated > 0));
  const rows = [...new Map(r.bays.map((b) => [b.row, b])).values()];
  for (let i = 0; i + 1 < rows.length; i += 2)
    // back to back with a flue: the loads stick 3 in out of each frame and stay 6 in apart
    assert(Math.abs(rows[i + 1].x - rows[i].x - rows[i].width - 1) < 1e-7);
  for (const aisle of r.accessAisles)
    for (const c of buildingResult(s.building).columns) {
      const hx = s.building.columnWidth / 2 + s.building.columnGap,
        hz = s.building.columnDepth / 2 + s.building.columnGap;
      assert(
        !(
          aisle.x < c.x + hx &&
          aisle.x + aisle.width > c.x - hx &&
          aisle.z < c.z + hz &&
          aisle.z + aisle.depth > c.z - hz
        ),
        "Service aisle crosses a column exclusion",
      );
    }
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
      s.products = s.products.slice(0, 1);
      Object.assign(s.building, {
        length,
        width,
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
  s.products.forEach((p) => {
    p.height = 240;
  });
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
  s.products = s.products.slice(0, 1);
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
  assert.equal(r.total, (615000 + 200000) * 1.25);
  s.shifts[0].outbound = 1000;
  assert.equal(budgetResult(s, b).fleet, 6);
  b.fleet = null;
  assert.equal(budgetResult(s, b).fleet, 40);
});
test("automatic levels follow the clear height and the truck's reach; a fixed request is still honored", () => {
  const study = (height, levels, truck = "vna", system = "Single Selective") => {
    const s = newStudy();
    s.building.height = height;
    s.truck = truck;
    s.system = system;
    // A 48 in load: one level is (48 + 12) / 12 = 5 ft, so (height - 2) / 5 levels fit.
    s.products = [{ ...product(), height: 48, demand: 5000, levels }];
    return s;
  };
  const used = (s) => layout(s).allocations[0];
  // Raising the clear height raises the levels, without touching the product (VNA lifts 45 ft).
  for (const [height, levels] of [[22, 4], [32, 6], [42, 8], [52, 10]]) {
    assert.equal(used(study(height, 0)).possible, levels);
    assert.equal(used(study(height, 0)).levels, levels);
  }
  // A fixed request is honored when it fits and capped to the height when it does not.
  assert.equal(used(study(42, 2)).levels, 2);
  assert.equal(used(study(22, 9)).levels, 4);
  // Automatic never asks more than the truck can reach: 360 in of lift is 30 ft, so 7 levels
  // although 8 fit under the roof; 240 in is 20 ft, so 5 levels.
  assert.equal(used(study(42, 0, "single")).possible, 8);
  assert.equal(used(study(42, 0, "single")).levels, 7);
  const counter = layout(study(60, 0, "counter"));
  assert.equal(counter.allocations[0].levels, 5);
  assert(counter.capacity > 0 && !counter.warnings.some((w) => /reach/.test(w)));
  // A shuttle system has no forklift lift to respect: the whole height is used.
  assert.equal(used(study(60, 0, "counter", "2 Way Shuttle")).levels, 11);
  // Without height for a single level, nothing is invented.
  assert.equal(used(study(5, 0)).levels, 0);
});
