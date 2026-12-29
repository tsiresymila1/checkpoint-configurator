import assert from "node:assert/strict";
import { test } from "node:test";
import { importSkus } from "../src/wizard-lite/domain/sku-import.ts";

test("CSV imports quoted names, dimensions and elevations", () => {
  const r = importSkus('name,width_in,depth_in,height_in,positions,weight_lb\n"Frozen, A",40,48,60,1200,1800\nB,42,42,55,800,', 28);
  assert.deepEqual(r.errors, []);
  assert.equal(r.products.length, 2);
  assert.equal(r.products[0].name, "Frozen, A");
  assert.equal(r.products[0].weight, 1800);
  assert.ok(r.products[0].rack);
  assert.equal(r.products[1].weight, undefined);
});

test("semicolon and BOM are supported", () => {
  const r = importSkus("\uFEFFname;width_in;depth_in;height_in;positions\r\nA;40;48;60;100", 28);
  assert.deepEqual(r.errors, []);
  assert.equal(r.products[0].demand, 100);
});

test("invalid files are not accepted", () => {
  for (const csv of ["name,width_in\nA,40", 'name,width_in,depth_in,height_in,positions\n"A,40,48,60,100', "name,width_in,depth_in,height_in,positions\nA,0,48,60,100", "name,width_in,depth_in,height_in,positions\nA,40,48,60,1.5"]) {
    assert.ok(importSkus(csv, 28).errors.length);
  }
  assert.equal(importSkus("name,width_in,depth_in,height_in,positions\nA,40,48,60,1\nB,40,48,60,1\nC,40,48,60,1\nD,40,48,60,1", 28).products.length, 4);
});
