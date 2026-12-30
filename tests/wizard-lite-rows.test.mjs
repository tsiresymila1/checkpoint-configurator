import assert from "node:assert/strict";
import { test } from "node:test";
import { layout, rowConflicts, rowsKey } from "../src/warehouse-study.ts";
import { applications, compare, withApplication } from "../src/wizard-lite/domain/applications.ts";
import { betterRows, withTheseRows } from "../src/wizard-lite/domain/better-rows.ts";
import { withElevation } from "../src/wizard-lite/domain/elevation.ts";
import { rowsEdited } from "../src/wizard-lite/domain/rows.ts";
import { fresh } from "../src/wizard-lite/domain/saved.ts";
import { toWizard } from "../src/wizard-lite/domain/to-wizard.ts";
import { proposeZones } from "../src/wizard-lite/domain/zones.ts";
import { liteReport } from "../src/wizard-lite/report.ts";
import { withRows } from "../src/warehouse-design.ts";

/** An existing building with its columns, its areas and pallets asked. */
function existing([length, width, spacingX, spacingY], application, demand = 20000) {
  const { study: s } = fresh(), building = { ...s.building, length, width, spacingX, spacingY, height: 32 };
  return withRows(withApplication({ ...s, building, zones: proposeZones(building, { type: "3pl", dockDoors: 8 }).values, products: s.products.map((p) => withElevation({ ...p, demand, weight: 2000 }, 32)) }, application));
}
const FLOORS = [[300, 180, 40, 40], [278, 180, 34, 30], [250, 150, 25, 25], [200, 200, 36, 33], [400, 200, 50, 48], [170, 260, 41, 37]];

test("the rows proposed around fixed columns really store more, and move no column", () => {
  let better = 0, across = 0;
  for (const floor of FLOORS)
    for (const application of applications) {
      const s = existing(floor, application), started = performance.now(), got = betterRows(s), spent = performance.now() - started;
      assert.ok(spent < 3000, `${Math.round(spent)} ms`);
      if (typeof got === "string") { assert.match(got, /No other rows/); continue; }
      const next = withTheseRows(s, got.values), was = layout(s), now = layout(next);
      better++;
      if (got.values[0].turned) {
        across++;
        // The trucks reach every aisle along the side wall.
        assert.ok(now.bays.every((b) => b.x >= 5), "No way from one aisle to the next.");
      }
      assert.ok(now.allocated > was.allocated);
      assert.ok(got.reason.startsWith(now.allocated.toLocaleString("en-CA")));
      assert.equal(rowConflicts(next).size, 0);
      assert.deepEqual(next.building, s.building);
      assert.ok(rowsEdited(next));
    }
  assert.ok(better > 5 && across > 0, `${better} better, ${across} across`);
});

test("nothing is proposed when the rows already hold what is asked", () => {
  assert.match(betterRows(existing(FLOORS[0], applications[1], 100)), /already hold the 100 positions/);
});

test("WH Wizard gets the same racking from a Lite study", () => {
  for (const floor of FLOORS)
    for (const application of applications) {
      const s = existing(floor, application), better = betterRows(s);
      for (const from of [s, typeof better === "string" ? s : withTheseRows(s, better.values)]) {
        const full = toWizard(from), a = layout(from), b = layout(full);
        assert.equal(full.rowsKey, rowsKey(full));
        assert.ok(!full.zones && !full.aisle && !full.paired);
        assert.equal(b.allocated, a.allocated, `${floor} ${application.id}`);
      }
    }
});

test("the PDF says when the rows were changed, and which aisles are too narrow", () => {
  const start = fresh(), titles = { customer: "", location: "" }, s = existing(FLOORS[0], applications[1]),
    read = (study) => liteReport({ ...start, study }, titles, compare(study, {})).output();
  assert.ok(!read(s).includes("Changed by the author"));
  const moved = read({ ...s, rows: s.rows.map((r, i) => (i === 2 ? { ...r, x: r.x - 4 } : r)) });
  assert.ok(moved.includes("Changed by the author") && moved.includes("rows were changed by the author") && moved.includes("Aisles too narrow"));
});
