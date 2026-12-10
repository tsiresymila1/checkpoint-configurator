import assert from "node:assert/strict";
import test from "node:test";
import { applyFindings } from "../src/warehouse-ai.ts";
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
