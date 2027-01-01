import assert from "node:assert/strict";
import { test } from "node:test";
import { autoRows, sideGaps, withRows } from "../src/warehouse-design.ts";
import { layout, newStudy, rowsKey } from "../src/warehouse-study.ts";
import { applications, compare, mostPositions, proposeApplication, withApplication } from "../src/wizard-lite/domain/applications.ts";
import { betterGrid } from "../src/wizard-lite/domain/better-grid.ts";
import { proposeClearances, proposeGrid, sizeFromArea } from "../src/wizard-lite/domain/building.ts";
import { elevationOf, elevations, withElevation } from "../src/wizard-lite/domain/elevation.ts";
import { readNeed } from "../src/wizard-lite/domain/need.ts";
import { handling, setShare, shareOf, shareTarget, shiftsOf } from "../src/wizard-lite/domain/operation.ts";
import { narrowAisles, rowsEdited } from "../src/wizard-lite/domain/rows.ts";
import { fresh, readSaved } from "../src/wizard-lite/domain/saved.ts";
import { verdict } from "../src/wizard-lite/domain/verdict.ts";
import { addZone, areas, fitZone, overlaps, proposeZones, snapZone } from "../src/wizard-lite/domain/zones.ts";
import { buildingResult } from "../src/warehouse-study.ts";

const op = { type: "3pl", dockDoors: 8, picking: true, packing: true };
const zoned = (change = {}) => { const s = fresh().study; return { ...s, zones: proposeZones(s.building, { ...op, ...change }).values }; };
const demand = (s, n) => ({ ...s, products: s.products.map((p) => ({ ...p, demand: n })) });
const hits = (bay, z, room = 0) => bay.x < z.x + z.width + room - 1e-6 && bay.x + bay.width > z.x - room + 1e-6 && bay.z < z.z + z.length + room - 1e-6 && bay.z + bay.depth > z.z - room + 1e-6;

test("the grid is regular, close to 30 ft and never over 30 x 40", () => {
  for (let length = 50; length <= 1000; length += 7)
    for (const width of [50, 73, 101, 220, 333, 1000]) {
      const g = proposeGrid({ length, width }).values, least = Math.min(g.spacingX, g.spacingY), most = Math.max(g.spacingX, g.spacingY);
      assert.ok(least <= 30.0001 && most <= 40.0001 && least >= 20, `${length} x ${width}: ${JSON.stringify(g)}`);
      const r = buildingResult({ ...newStudy().building, length, width, ...g });
      assert.ok(Math.abs(r.spacingX - g.spacingX) < 0.001, "a bay of the grid was lost");
    }
});

test("an area alone gives a building of that area", () => {
  for (const area of [10000, 50000, 120000]) {
    const { length, width } = sizeFromArea(area);
    assert.ok(Math.abs(length * width - area) / area < 0.01, `${area}: ${length} x ${width}`);
  }
});

test("only food has a wall clearance rule", () => {
  assert.equal(proposeClearances("food").values.front, 1.5);
  assert.equal(proposeClearances("general"), undefined);
});

test("the zones proposed stay inside, never overlap and leave the rest for storage", () => {
  for (const [length, width] of [[60, 50], [350, 220], [180, 900], [1000, 1000]])
    for (const o of [{}, op, { dockDoors: 200, picking: true }, { packing: true }]) {
      const b = { ...newStudy().building, length, width }, zones = proposeZones(b, o).values;
      assert.deepEqual(overlaps(zones), [], `${length} x ${width}`);
      for (const z of zones) assert.ok(z.width > 0 && z.length > 0 && z.x >= 0 && z.z >= 0 && z.x + z.width <= width + 1e-6 && z.z + z.length <= length + 1e-6, JSON.stringify(z));
      const list = areas(b, zones);
      assert.ok(Math.abs(list.reduce((n, a) => n + a.sqft, 0) - length * width) < 1);
      assert.ok(list.at(-1).percent > 30, "too little storage left");
    }
});

test("no bay stands in a zone, generated or drawn, and an aisle stays free around it", () => {
  for (const a of applications) {
    const s = withApplication(demand(zoned(), 50000), a), island = { id: "i", kind: "other", name: "Room", x: 90, z: 150, width: 40, length: 50 };
    s.zones = [...s.zones, island];
    const auto = layout(s), rows = withRows(s), drawn = layout(rows);
    assert.ok(auto.bays.length > 50, a.id);
    for (const z of s.zones) {
      assert.ok(!auto.bays.some((b) => hits(b, z, 5.9)), `${a.id}: a generated bay is too close to ${z.name}`);
      assert.ok(!drawn.bays.some((b) => hits(b, z, 5.9)), `${a.id}: a drawn bay is too close to ${z.name}`);
    }
    assert.ok(Math.abs(auto.capacity - drawn.capacity) / auto.capacity < 0.02, `${a.id}: ${auto.capacity} generated, ${drawn.capacity} drawn`);
    // Moved by hand into the room, a row still leaves it empty.
    const moved = layout({ ...rows, rows: rows.rows.map((r) => ({ ...r, x: 95, gaps: undefined })).slice(0, 1) });
    assert.ok(!moved.bays.some((b) => hits(b, island)));
  }
});

test("a study without zones keeps the key and the layout of the full wizard", () => {
  const s = newStudy();
  assert.equal(rowsKey(s), JSON.stringify([s.building, s.system, s.truck]));
  assert.deepEqual(layout({ ...s, zones: [] }).bays, layout(s).bays);
});

test("a zone moves to the walls and its neighbours and never leaves the floor", () => {
  const b = { ...newStudy().building, length: 200, width: 100 }, z = { id: "a", kind: "office", name: "Office", x: 1.4, z: 38.6, width: 20, length: 20 };
  const snapped = snapZone(z, [{ ...z, id: "b", x: 0, z: 0, width: 50, length: 40 }], b);
  assert.deepEqual([snapped.x, snapped.z], [0, 40]);
  assert.deepEqual([fitZone({ ...z, x: 500, z: -20 }, b).x, fitZone({ ...z, x: 500, z: -20 }, b).z], [80, 0]);
  assert.equal(addZone("other", [{ ...z, x: 0, z: 0, width: 100, length: 200 }], b), undefined);
  assert.equal(addZone("other", [{ ...z, x: 0, z: 0, width: 100, length: 40 }], b).z, 40);
});

test("the elevations fit under the roof and the layout uses the one chosen", () => {
  const s = demand(fresh().study, 3000), p = s.products[0];
  const options = elevations(p, s.building.height);
  assert.ok(options.length >= 2);
  for (const r of options) {
    assert.ok((r.heights.at(-1) + p.height) / 12 <= s.building.height - 1.5);
    const study = { ...s, products: [{ ...p, rack: r }] }, bay = layout(study).bays[0], drawn = elevationOf(study, study.products[0]);
    assert.equal(bay.palletsAcross, r.pallets);
    assert.equal(bay.levels, drawn.levels.length, "the elevation and the layout have the same levels");
  }
  assert.equal(withElevation({ ...p, height: 80 }, 28, 3).rack.pallets, 3);
  assert.equal(withElevation({ ...p, height: 190 }, 12).rack, undefined);
});

test("positions are shared without losing one", () => {
  const products = [{ id: "a", demand: 1 }, { id: "b", demand: 1 }, { id: "c", demand: 1 }];
  const shared = shareTarget(products, 1000);
  assert.equal(shared.reduce((n, p) => n + p.demand, 0), 1000);
  const half = setShare(shared, "a", 50);
  assert.equal(shareOf(half, half[0]), 50);
  assert.equal(half.reduce((n, p) => n + p.demand, 0), 1000);
  assert.equal(setShare([{ id: "a", demand: 800 }], "a", 30)[0].demand, 240);
});

test("volumes give trucks; unknown volumes give nothing", () => {
  const s = fresh().study;
  assert.equal(handling(s, {}), undefined);
  assert.equal(handling({ ...s, shifts: shiftsOf({ inbound: 400, outbound: 480 }) }, { inbound: 400, outbound: 480 }).trucks, 3);
});

test("a sentence fills the products", () => {
  const s = fresh().study;
  const one = readNeed("4 levels high, 40 x 48 pallets, 60 in high, 2,000 lb, 3,000 positions", s);
  const p = one.products[0];
  assert.deepEqual([p.palletWidth, p.palletLength, p.height, p.weight, p.levels, p.demand, one.target], [40, 48, 60, 2000, 4, 3000, 3000]);
  assert.equal(readNeed("48 x 40 x 55 pallets", s).products[0].palletWidth, 40);
  assert.equal(readNeed("22 ft clear height", s).height, 22);
  const two = readNeed("3000 positions, 50% product A 40 x 48 x 60 at 2000 lb and 50% product B 42 x 42 x 72 at 1500 lb", s).products;
  assert.deepEqual(two.map((x) => [x.width, x.length, x.height, x.weight, x.demand]), [[40, 48, 60, 2000, 1500], [42, 42, 72, 1500, 1500]]);
  const nothing = readNeed("something heavy please", s);
  assert.deepEqual(nothing.products, s.products);
  assert.deepEqual(nothing.understood, []);
});

test("the way of storing brings its truck, and the proposal holds what is asked", () => {
  const s = demand(zoned(), 2000), options = compare(s, {});
  assert.equal(options.length, 4);
  const got = proposeApplication(options);
  assert.equal(got.option.missing, 0);
  assert.equal(withApplication(s, applications[3]).truck, "vna");
  assert.ok(options[3].most > options[0].most, "a narrower aisle holds more");
  assert.equal(proposeApplication(compare(s, { existingTruck: "single" })).option.application.id, "selective-reach");
  const heavy = { ...s, products: s.products.map((p) => ({ ...p, weight: 9000 })) };
  assert.equal(proposeApplication(compare(heavy, {})), undefined);
});

test("rows changed by hand are known, and so are the aisles made too narrow", () => {
  const s = withRows(demand(zoned(), 3000));
  assert.equal(rowsEdited(s), false);
  assert.deepEqual(narrowAisles(s), []);
  const rows = s.rows.map((r) => ({ ...r })), first = [...rows].sort((a, b) => a.x - b.x);
  const facing = first.find((r) => sideGaps({ ...s, rows }, r).left.id && sideGaps({ ...s, rows }, r).left.gap > 5);
  facing.x -= sideGaps({ ...s, rows }, facing).left.gap - 7;
  assert.equal(rowsEdited({ ...s, rows }), true);
  assert.equal(narrowAisles({ ...s, rows }).length, 1);
  assert.equal(narrowAisles(withRows({ ...s, aisle: 7, rows: undefined })).length, 1);
  assert.equal(autoRows({ ...s, aisle: 14 }).length < s.rows.length || layout({ ...s, aisle: 14, rows: undefined }).capacity <= layout(s).capacity, true);
});

test("the verdict", () => {
  const known = { ...fresh().lite, confirmed: { building: true, products: true } };
  const judge = (s, lite = known) => verdict(s, lite, compare(s, lite.operation));
  assert.equal(judge(zoned(), fresh().lite).kind, "unknown");
  const { possible } = judge(demand(zoned(), 1000)), good = judge(demand(zoned(), Math.ceil(possible * 0.7)));
  assert.equal(good.kind, "fit");
  const large = judge(demand(zoned(), Math.floor(possible * 0.6)));
  assert.deepEqual([large.kind, large.title], ["large", "Too large: 60 % of its positions needed"]);
  assert.match(large.next[1], /A smaller building/);
  assert.match(judge(demand(zoned(), Math.floor(possible * 0.6)), { ...known, kind: "existing" }).next[1], /Look for a smaller building/);
  assert.equal(good.checks.find((c) => c.label === "Floor slab").state, "unchecked");
  const small = judge(demand(zoned(), 30000));
  assert.equal(small.kind, "small");
  assert.ok(small.next.length >= 2 && small.asked - small.possible > 0);
  const tall = { ...zoned(), products: [{ ...fresh().study.products[0], rack: undefined, height: 190 }], building: { ...fresh().study.building, height: 12 } };
  assert.equal(judge(tall).kind, "incompatible");
  const narrow = judge({ ...demand(zoned(), 100), aisle: 7 });
  assert.equal(narrow.kind, "incompatible");
  assert.match(narrow.next[0], /Widen the aisles/);
  const heavy = zoned();
  heavy.products = heavy.products.map((p) => ({ ...p, weight: 9000 }));
  assert.equal(judge(heavy).kind, "incompatible");
});

test("a study of the version before opens without losing anything", () => {
  const study = newStudy(), old = JSON.parse(JSON.stringify({ v: 1, name: "Old", study: withRows(study), budget: { custom: [{ id: "m", label: "Mezzanine", unit: "lot", qty: 2, rate: 5000 }], positionRates: { "Single Selective": 120 } } }));
  const now = readSaved(old);
  assert.equal(now.v, 2);
  assert.deepEqual(now.study.rows, old.study.rows);
  assert.equal(now.lite.operation.inbound, 100 * 8 + 80 * 8);
  assert.deepEqual(readSaved(JSON.parse(JSON.stringify(now))), JSON.parse(JSON.stringify(now)));
  for (const bad of [null, {}, { v: 9, study }, { v: 1, study: { ...study, products: [] } }]) assert.equal(readSaved(bad), undefined);
});

test("comparing stays quick on a large building", () => {
  const s = demand(zoned(), 20000);
  s.building = { ...s.building, length: 1000, width: 600, ...proposeGrid({ length: 1000, width: 600 }).values };
  const from = performance.now();
  compare(s, {});
  const spent = performance.now() - from;
  assert.ok(spent < 3000, `${Math.round(spent)} ms`);
  assert.ok(mostPositions(s) > 20000);
});

test("double deep stands back to back and no column stands in an aisle, in any system", () => {
  for (const a of applications) {
    const s = withApplication(demand({ ...fresh().study, building: { ...fresh().study.building, length: 278, width: 180, spacingX: 30.8, spacingY: 30 } }, 50000), a),
      auto = layout(s), drawn = layout(withRows(s)), columns = buildingResult(s.building).columns, b = s.building;
    for (const r of [auto, drawn])
      for (const aisle of r.accessAisles)
        assert.ok(!columns.some((c) => c.x > b.left && c.x < b.width - b.right && c.x > aisle.x + 0.01 && c.x < aisle.x + aisle.width - 0.01), `${a.id}: a column in an aisle`);
    assert.ok(Math.abs(auto.capacity - drawn.capacity) / auto.capacity < 0.02);
    assert.deepEqual(narrowAisles(withRows(s)), []);
  }
  const s = demand(fresh().study, 50000), xs = (r) => [...new Set(r.bays.map((x) => x.x))];
  const rows = xs(layout(withApplication(s, applications[2])));
  assert.equal(rows.length % 2, 0);
});

test("another grid is proposed only when it holds more, within the limits", () => {
  let better = 0;
  for (const [length, width] of [[278, 180], [350, 220], [1000, 600]])
    for (const a of applications) {
      const s = withApplication(demand(fresh().study, 3000), a);
      s.building = { ...s.building, length, width, ...proposeGrid({ length, width }).values };
      const from = performance.now(), got = betterGrid(s), spent = performance.now() - from;
      assert.ok(spent < 3000, `${Math.round(spent)} ms`);
      if (typeof got === "string") continue;
      better++;
      const { spacingX, spacingY } = got.values;
      assert.ok(Math.min(spacingX, spacingY) <= 30.01 && Math.max(spacingX, spacingY) <= 40.01);
      assert.ok(mostPositions({ ...s, building: { ...s.building, ...got.values } }) > mostPositions(s));
    }
  assert.ok(better > 0);
});

test("3D: a person stands in a free place, sees far, and does not walk through racks or rooms", async () => {
  const { atDocks, free, inAisle, obstacles } = await import("../src/wizard-lite/scene/place.ts");
  const { study } = fresh();
  study.zones = proposeZones(study.building, { dockDoors: 9, picking: true }).values;
  const made = layout(study), blocks = obstacles(study, made.bays), b = study.building;
  for (const at of [atDocks(study, blocks), inAisle(study, made.accessAisles, blocks)]) assert.ok(free(at.x, at.z, b, blocks), JSON.stringify(at));
  const bay = made.bays[0], office = study.zones.find((z) => z.kind === "office");
  assert.ok(!free(bay.x + 1, bay.z + 1, b, blocks));
  assert.ok(!free(office.x + office.width / 2, office.z + office.length / 2, b, blocks));
  assert.ok(!free(-1, 10, b, blocks));
});

test("a study keeps the person's own costs, and never a price of Checkpoint", () => {
  const old = readSaved({ v: 2, name: "Old", study: fresh().study, budget: { custom: [{ id: "m", label: "Mezzanine", unit: "lot", qty: 2, rate: 5000 }], positionRates: { x: 120 } }, lite: fresh().lite });
  assert.deepEqual(old.costs, [{ id: "m", label: "Mezzanine", amount: 10000 }]);
  assert.ok(!JSON.stringify(old).includes("positionRates"));
});

test("a typed sentence says what it changes, and changes only that", async () => {
  const { ask } = await import("../src/wizard-lite/domain/ask.ts");
  const start = fresh(), all = ask("New building 300 x 200 ft, 32 ft clear, 8 dock doors, 3,000 positions, 40 x 48 pallets 60 in high 2,000 lb, double deep", start), s = all.apply(start);
  assert.deepEqual([s.study.building.length, s.study.building.width, s.study.building.height], [300, 200, 32]);
  assert.equal(s.lite.operation.dockDoors, 8);
  assert.equal(s.study.system, "Double Deep");
  assert.equal(s.study.products.reduce((n, p) => n + p.demand, 0), 3000);
  assert.deepEqual([s.study.products[0].palletWidth, s.study.products[0].height, s.study.products[0].weight], [40, 60, 2000]);
  assert.equal(start.study.building.length, 350);
  const office = ask("office 3,000 sqft", start).apply(start).study.zones[0];
  assert.equal(office.kind, "office");
  assert.ok(Math.abs(office.width * office.length - 3000) < 100);
  assert.deepEqual(ask("400 pallets in a day and 380 pallets out", start).says, ["400 pallets in a day", "380 pallets out a day"]);
  const area = ask("50,000 sqft", start).apply(start).study.building;
  assert.ok(Math.abs(area.length * area.width - 50000) < 500);
  assert.equal(ask("make it nicer", start), undefined);
});

test("the slab is only OK or a problem against a limit somebody gave", async () => {
  const { floorLoads, slabCheck } = await import("../src/wizard-lite/domain/slab.ts");
  const { study } = fresh();
  study.products[0].weight = undefined;
  assert.equal(floorLoads(study), undefined);
  assert.equal(slabCheck(study, {}).state, "unchecked");
  study.products[0].weight = 2000;
  const { post, average } = floorLoads(study), bay = layout(study).bays[0], raised = bay.shelves ? bay.shelves.filter((s) => s.y > 0).length : bay.levels - 1;
  assert.equal(post, (raised * bay.palletsAcross * 2000) / 2);
  assert.ok(average > 0);
  assert.equal(slabCheck(study, { thickness: 6 }).state, "unchecked");
  assert.equal(slabCheck(study, { postLimit: post + 1 }).state, "ok");
  assert.equal(slabCheck(study, { postLimit: post - 1 }).state, "problem");
});

test("every phrase the AI may write is read by the rules, alone and together", async () => {
  const { ask, askAll } = await import("../src/wizard-lite/domain/ask.ts");
  const { readFileSync } = await import("node:fs");
  const start = fresh(), phrases = JSON.parse(readFileSync(new URL("../backend/features/lite/phrases.json", import.meta.url), "utf8"));
  const two = { ...start, study: { ...start.study, products: [start.study.products[0], { ...start.study.products[0], id: "b", name: "Product B" }] } };
  for (const phrase of phrases) assert.ok(ask(phrase, two), phrase);
  const { made, missed } = askAll(["existing building", "300 x 200 ft", "32 ft clear", "10 dock doors", "400 pallets in a day", "office 3,000 sqft", "3,000 positions", "40 x 48 pallets, 60 in high, 2,000 lb", "paint it blue"], start), s = made.apply(start);
  assert.deepEqual(missed, ["paint it blue"]);
  assert.deepEqual([s.lite.kind, s.study.building.length, s.study.building.height, s.lite.operation.dockDoors, s.lite.operation.inbound], ["existing", 300, 32, 10, 400]);
  assert.deepEqual([s.study.products[0].palletWidth, s.study.products[0].weight, s.study.products[0].demand], [40, 2000, 3000]);
  assert.deepEqual(askAll(["paint it blue"], start), { made: undefined, missed: ["paint it blue"] });
});

test("the requests given as examples in the meeting change what they say", async () => {
  const { ask } = await import("../src/wizard-lite/domain/ask.ts");
  const start = fresh();
  start.study.zones = proposeZones(start.study.building, { dockDoors: 8, picking: true, packing: true }).values;
  const zone = (s, kind) => s.study.zones.find((z) => z.kind === kind), run = (text, from = start) => ask(text, from).apply(from);
  assert.equal(run("Widen the aisles to 10 ft").study.aisle, 10);
  assert.equal(run("double deep, 13 ft aisles").study.aisle, 13);
  const far = { ...start, study: { ...start.study, zones: start.study.zones.map((z) => (z.kind === "picking" ? { ...z, z: 200 } : z)) } }, moved = run("Move picking next to the docks", far);
  assert.ok(zone(moved, "picking").z < 100 && zone(moved, "picking").width === zone(far, "picking").width);
  assert.equal(overlaps(moved.study.zones).length, 0);
  const p = run("40 x 48 pallets, 59 in high, 2,205 lb").study.products[0];
  assert.deepEqual([p.palletWidth, p.height, p.weight], [40, 59, 2205]);
});

test("a number of the request that the answer lost is shown", async () => {
  const { lostNumbers, numbersIn } = await import("../src/wizard-lite/domain/numbers.ts");
  assert.deepEqual(numbersIn("50 000 pieds, 50,000 sqft, 1,5 m, 3PL"), [50000, 50000, 1.5]);
  assert.deepEqual(lostNumbers("50 000 pieds carrés, 28 pieds libres", ["50,000 sqft", "32 ft clear"], [300, 200, 32]), [28]);
  assert.deepEqual(lostNumbers("90 m sur 60 m, 1000 kg", ["295 x 197 ft", "2,205 lb"], []), []);
  assert.deepEqual(lostNumbers("20 ft longer", ["320 x 200 ft"], [300, 200]), []);
});
