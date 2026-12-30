import assert from "node:assert/strict";
import { test } from "node:test";
import { withRows } from "../src/warehouse-design.ts";
import { layout } from "../src/warehouse-study.ts";
import { compare, missingFor, proposeApplication, withApplication, applications } from "../src/wizard-lite/domain/applications.ts";
import { conflicts, conflictWords } from "../src/wizard-lite/domain/conflicts.ts";
import { example, exampleTitles } from "../src/wizard-lite/domain/example.ts";
import { readSaved } from "../src/wizard-lite/domain/saved.ts";
import { verdict } from "../src/wizard-lite/domain/verdict.ts";
import { liteReport } from "../src/wizard-lite/report.ts";

const drawn = (building = {}) => { const { study } = example(); return withRows({ ...study, building: { ...study.building, ...building } }); };

test("the columns in the rows are counted with the positions they cost", () => {
  const s = drawn({ spacingX: 25, spacingY: 25 }), got = conflicts(s), b = s.building;
  assert.ok(got.columns.length && got.lost > 0);
  assert.match(conflictWords(got), /^\d+ columns stand in the rows: [\d,]+ positions lost\.$/);
  // No bay really placed touches a column, red or not.
  for (const c of got.columns) assert.ok(layout(s).bays.every((y) => y.x >= c.x + b.columnWidth / 2 || y.x + y.width <= c.x - b.columnWidth / 2 || y.z >= c.z + b.columnDepth / 2 || y.z + y.depth <= c.z - b.columnDepth / 2));
  // What is asked does not change what the same rows lose.
  assert.equal(conflicts({ ...s, products: s.products.map((p) => ({ ...p, demand: 10 })) }).lost, got.lost);
});

test("rows without a column in them lose nothing, and rows out of date are not judged", () => {
  const s = drawn(), one = { ...s.rows[0], x: 40, z0: 125, z1: 145 };
  const clear = conflicts({ ...s, building: s.building, rows: [one].map((r) => ({ ...r, x: s.building.spacingY + 3, z0: s.building.spacingX * 5 + 2, z1: s.building.spacingX * 6 - 2 })) });
  assert.deepEqual([clear.columns.length, clear.lost], [0, 0]);
  assert.deepEqual(conflicts({ ...s, rowsKey: "old" }), { columns: [], lost: 0, rows: [] });
});

test("double deep is left out for few pallets of each product or many movements", () => {
  // Asked for more than the selective systems hold, so that density alone would choose double deep.
  const { study } = example(), options = (op) => compare(study, op).filter((o) => o.application.id !== "vna");
  const dense = (op) => { const all = options(op), deep = all.find((o) => o.application.id === "double-deep"), most = Math.max(...all.filter((o) => o !== deep).map((o) => o.most)); return all.map((o) => ({ ...o, missing: Math.max(0, most + 1 - o.most) })); };
  assert.equal(proposeApplication(dense({ skus: 100, inbound: 50, outbound: 50 })).option.application.id, "double-deep");
  const many = proposeApplication(dense({ skus: 4000 }));
  assert.notEqual(many.option.application.id, "double-deep");
  assert.match(many.reason, /Double deep is left out\. About 1 pallet for each product.*working assumption/);
  assert.match(proposeApplication(dense({ skus: 100, inbound: 400, outbound: 400 })).reason, /800 pallets move each day/);
  // Nothing known: nothing left out, and the questions to ask.
  assert.ok(options({}).every((o) => !o.caution));
  assert.equal(missingFor({}).length, 2);
});

test("a chosen system that does not suit the products is said in the result", () => {
  const e = example(), study = withApplication(e.study, applications[2]), lite = { ...e.lite, operation: { ...e.lite.operation, skus: 1800, inbound: 600, outbound: 600 } };
  const { next } = verdict(study, lite, compare(study, lite.operation));
  assert.ok(next.some((x) => x.startsWith("Double deep: About 2 pallets")));
  assert.ok(next.some((x) => x.includes("automated system")));
});

test("the example is complete, can be saved, and gives a report with the day of the prices", () => {
  const e = example();
  assert.deepEqual(readSaved(JSON.parse(JSON.stringify(e))).lite, e.lite);
  const v = verdict(e.study, e.lite, compare(e.study, e.lite.operation));
  assert.equal(v.kind, "fit", JSON.stringify(v));
  const estimate = { sections: [{ id: "racking", low: 1000, high: 2000 }], low: 1000, high: 2000, complete: true, priced_at: Date.UTC(2026, 11, 30, 17) / 1000 };
  const text = liteReport({ ...e, study: withRows(e.study) }, exampleTitles, compare(e.study, e.lite.operation), estimate).output();
  assert.ok(text.includes("Prices of December 30, 2026") && text.includes("In red on the plan") && text.includes("Double deep: 730 pallets move"));
});
