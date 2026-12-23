import assert from "node:assert/strict";
import test from "node:test";
import { bayShelves, newStudy, levelLimit, layout, rowConflicts, rowSpec, rowsKey } from "../src/warehouse-study.ts";
import { addRow, autoRows, autoSpan, copyRowsBy, mirrorRows, moveRows, rowsInBox, snapEnd, snapGuides, snapMove, spanLimits, straddleColumn, turnRows, polarRows, withRows } from "../src/warehouse-design.ts";

const study = () => withRows(newStudy());

test("the generated layout becomes rows with the same capacity", () => {
  const s = newStudy(), generated = layout(s), edited = layout(withRows(s));
  assert.ok(autoRows(s).length > 0);
  assert.equal(edited.capacity, generated.capacity);
  assert.equal(edited.allocated, generated.allocated);
});
test("rows are drawn again when the inputs change", () => {
  const s = study();
  assert.equal(withRows(s), s);
  const changed = { ...s, building: { ...s.building, length: 450 } };
  assert.notEqual(rowsKey(changed), changed.rowsKey);
  assert.notEqual(withRows(changed), changed);
});
test("a row span stops before the next row on its line, and auto span fills the free floor", () => {
  const s = study(), a = { ...s.rows[0], z1: s.rows[0].z0 + 30 }, c = { ...a, id: "other", z0: a.z1 + 40, z1: a.z1 + 80 };
  const both = { ...s, rows: [a, c] };
  assert.equal(spanLimits(both, a).max, c.z0);
  const spanned = autoSpan([a, c], both);
  assert.equal(spanned[0].z1, c.z0);
  assert.equal(rowConflicts({ ...s, rows: spanned }).size, 0);
});
test("dragging an end snaps to whole bays and to the free limit", () => {
  const s = study(), row = s.rows[0], { max } = spanLimits(s, row);
  assert.equal(snapEnd(s, row, "end", max + 5).z1, max);
  assert.ok(snapEnd(s, row, "end", row.z0 + 1).z1 > row.z0);
});
test("moving a row clamps it to the floor and keeps its length", () => {
  const s = study(), row = s.rows[0], moved = snapMove(s, row, -50, -50);
  assert.ok(moved.x >= s.building.left && moved.z0 >= s.building.front);
  assert.equal(moved.z1 - moved.z0, row.z1 - row.z0);
});
test("a row is added where there is room, and deleting rows lowers the capacity", () => {
  const base = study(), s = { ...base, rows: base.rows.slice(0, 2) }, before = layout(s).capacity;
  const rows = addRow(s, s.products[0].id);
  assert.ok(rows && rows.length === 3);
  assert.ok(layout({ ...s, rows }).capacity > before);
  assert.equal(layout({ ...s, rows: [] }).capacity, 0);
});

import { duplicateRows } from "../src/warehouse-design.ts";
test("duplicating rows copies them beside the originals, once per copy, without overlaps", () => {
  const base = study(), s = { ...base, rows: base.rows.slice(0, 1) };
  const result = duplicateRows(s, [s.rows[0].id], 3);
  assert.ok(result);
  assert.equal(result.rows.length, 4);
  assert.equal(result.added.length, 3);
  assert.equal(rowConflicts({ ...s, rows: result.rows }).size, 0);
  assert.ok(layout({ ...s, rows: result.rows }).capacity > layout(s).capacity);
});
test("editing a product keeps the rows; removing a product hands its rows to another", () => {
  const s = study();
  const edited = { ...s, products: s.products.map((p, i) => (i ? p : { ...p, demand: 5, name: "Renamed" })) };
  assert.equal(withRows(edited), edited);
  const removed = withRows({ ...s, products: s.products.slice(1) });
  assert.ok(removed.rows.every((r) => r.productId === s.products[1].id));
});

import { rotateTunnel, tunnelRect } from "../src/warehouse-study.ts";
import { setFrameFoot, addTunnel, applyProduct, deletePicks, removeLevel, editCell, editShelf, placeAt, detach, editBay, overBays, removeBay, shiftRow } from "../src/warehouse-design.ts";
test("a bay taken out and a tunnel across a row remove positions; the gap follows a moved row", () => {
  const base = study(), row = { ...base.rows[0], gaps: undefined, z1: base.rows[0].z0 + 200 }, s = { ...base, rows: [row] };
  const full = layout(s).capacity, bay = layout(s).bays[3], b0 = s.building;
  const cut = { ...s, rows: [removeBay(row, bay.z, bay.z + bay.depth)] };
  assert.ok(layout(cut).capacity < full);
  // one column spacing further, so that the columns fall on the same bays
  const moved = shiftRow(cut.rows[0], b0.spacingX);
  assert.equal(layout({ ...s, rows: [moved] }).capacity, layout(cut).capacity);
  const tunnel = addTunnel(s, [row.id]);
  assert.ok(layout({ ...s, tunnels: [tunnel] }).capacity < full);
});
test("a tunnel turns a quarter round its centre", () => {
  const t = { id: "t", x: 10, z: 20, length: 30, width: 8, dir: "x" }, r = rotateTunnel(t), a = tunnelRect(t), b = tunnelRect(r);
  assert.equal(r.dir, "z");
  assert.equal((a.x0 + a.x1) / 2, (b.x0 + b.x1) / 2);
  assert.equal((a.z0 + a.z1) / 2, (b.z0 + b.z1) / 2);
  assert.equal(b.x1 - b.x0, 8);
  assert.equal(b.z1 - b.z0, 30);
});
test("a full layout of a large building is generated in well under three seconds", () => {
  const s = newStudy();
  s.building = { ...s.building, length: 800, width: 625 };
  s.products = s.products.map((p) => ({ ...p, demand: 6000 }));
  const t = performance.now(), ready = withRows(s);
  layout(ready);
  assert.ok(performance.now() - t < 3000);
});

import { bayTunnel, blockRows, scopeIds, setSideGap, sideGaps } from "../src/warehouse-design.ts";

const only = (s, row) => ({ ...s, rows: [row] });

test("a row has its own levels, capped by the height, and can leave the floor empty", () => {
  const s = study(), row = s.rows[0], base = layout(only(s, row)), levels = base.bays[0].levels;
  const less = layout(only(s, { ...row, levels: 1 }));
  assert.equal(less.bays[0].levels, 1);
  const tall = layout(only(s, { ...row, levels: 99 }));
  assert.equal(tall.bays[0].levels, levels);
  assert.ok(tall.warnings.some((w) => w.includes("99 levels asked")));
  const bare = layout(only(s, { ...row, floor: false }));
  assert.equal(bare.capacity, base.capacity / levels * (levels - 1));
  assert.ok(bare.bays.every((b) => b.from === 1));
});

test("a block fills the drawn zone with whole bays and keeps the aisle", () => {
  const s = { ...study(), rows: [] }, b = s.building, productId = s.products[0].id;
  const rows = blockRows(s, { x0: 60, z0: 90, x1: 0, z1: 0 }, { productId, aisle: 12, paired: false, count: 0 });
  assert.ok(rows.length > 1);
  assert.equal(rowConflicts({ ...s, rows }).size, 0);
  assert.ok(rows.every((r) => r.x >= b.left && r.z0 >= b.front && r.z1 <= 90));
  // the aisle is measured between the loads, which stick 3 in out of the frames on each side
  assert.ok(Math.abs(sideGaps({ ...s, rows }, rows[0]).right.gap - 12.5) < 1e-9);
  assert.equal(blockRows(s, { x0: 0, z0: 0, x1: 60, z1: 90 }, { productId, aisle: 12, paired: false, count: 2 }).length, 2);
  const paired = blockRows(s, { x0: 0, z0: 0, x1: 90, z1: 90 }, { productId, aisle: 12, paired: true, count: 3 });
  assert.ok(Math.abs(sideGaps({ ...s, rows: paired }, paired[0]).right.gap - 1) < 1e-9);
  assert.ok(Math.abs(sideGaps({ ...s, rows: paired }, paired[1]).right.gap - 12.5) < 1e-9);
  assert.deepEqual(blockRows(s, { x0: 0, z0: 0, x1: 2, z1: 2 }, { productId, aisle: 12, paired: false, count: 0 }), []);
});

test("the distance to the next row can be set, and an overlap is refused", () => {
  const s = { ...study(), rows: [] };
  const rows = blockRows(s, { x0: 0, z0: 0, x1: 120, z1: 90 }, { productId: s.products[0].id, aisle: 12, paired: false, count: 3 });
  const both = { ...s, rows }, moved = setSideGap(both, rows[1], "left", 9);
  assert.ok(Math.abs(sideGaps({ ...both, rows: [rows[0], moved, rows[2]] }, moved).left.gap - 9) < 1e-9);
  assert.equal(setSideGap(both, rows[1], "left", 1000), undefined);
  assert.equal(setSideGap(both, rows[1], "left", -1), undefined);
});

test("a change can be spread to the selection, the product or all rows", () => {
  const s = study(), [a, c] = s.rows, rows = [a, { ...c, productId: "other" }], t = { ...s, rows };
  assert.deepEqual(scopeIds(t, a.id, [], "row"), [a.id]);
  assert.deepEqual(scopeIds(t, a.id, [a.id, c.id], "selected"), [a.id, c.id]);
  assert.deepEqual(scopeIds(t, a.id, [], "product"), [a.id]);
  assert.deepEqual(scopeIds(t, a.id, [], "all"), [a.id, c.id]);
});
test("taking one bay out leaves every other bay where its neighbours are", () => {
  for (const system of ["Single Selective", "Push Back"]) {
    const base = withRows({ ...newStudy(), system }), row = base.rows[0];
    const one = layout({ ...base, rows: [{ ...row, z1: row.z0 + 60 }] }).bays;
    assert.ok(one.length >= 3);
    const length = one[2].z + one[2].depth - row.z0;
    const s = { ...base, rows: [{ ...row, z1: row.z0 + length }] };
    const before = layout(s).bays;
    assert.equal(before.length, 3);
    for (const gone of before) {
      const after = layout({ ...s, rows: [removeBay(s.rows[0], gone.z, gone.z + gone.depth)] }).bays;
      assert.equal(after.length, 2, `${system}: only one bay goes`);
    }
  }
});

test("a tunnel in a bay leaves the passage free and keeps the levels above", () => {
  const s = study(), row = s.rows[0], one = only(s, row), base = layout(one), bay = base.bays[1];
  const tunnel = bayTunnel(one, [row.id], { z0: bay.z, z1: bay.z + bay.depth });
  const next = layout({ ...one, tunnels: [{ ...tunnel, clear: 1 }] });
  assert.equal(next.bays.length, base.bays.length);
  assert.equal(next.bays[1].from, 1);
  assert.equal(next.bays[1].positions, bay.positions / bay.levels * (bay.levels - 1));
  assert.equal(next.capacity, base.capacity - bay.positions / bay.levels);
  // Higher than the rack, or without a passage height: the bay is gone.
  for (const clear of [200, undefined]) assert.equal(layout({ ...one, tunnels: [{ ...tunnel, clear }] }).bays.length, base.bays.length - 1);
});
test("a bay changed on its own leaves the other bays as they were", () => {
  const base = study(), row = { ...base.rows[0], gaps: undefined };
  const s = { ...base, rows: [{ ...row, z1: row.z0 + 60 }] };
  const before = layout(s).bays, target = before[1];
  const same = (a, b) => a.levels === b.levels && a.palletsAcross === b.palletsAcross && !a.from === !b.from;
  for (const change of [{ levels: target.levels - 1 }, { floor: false }, { bay: target.palletsAcross === 2 ? 1 : 2 }]) {
    const rows = editBay(s, row.id, target.z, change);
    assert.ok(rows);
    const after = layout({ ...s, rows }).bays;
    assert.ok(!same(after[1], target));
    assert.equal(after.length, before.length);
    for (const i of [0, 2, 3]) assert.ok(same(after[i], before[i]) && Math.abs(after[i].z - before[i].z) < 0.01);
  }
  const narrow = editBay(s, row.id, target.z, { bay: 1 });
  const back = editBay({ ...s, rows: narrow }, row.id, target.z, { bay: 2 });
  assert.deepEqual(layout({ ...s, rows: back }).bays.map((b) => [b.z, b.palletsAcross]), before.map((b) => [b.z, b.palletsAcross]));
  const rows = editBay(s, row.id, target.z, { levels: 1 });
  assert.equal(layout({ ...s, rows: [overBays(rows[0], { levels: 2 })] }).bays[1].levels, 2);
});
test("a bay or a group is cut out of its row without changing the racking, and can then move alone", () => {
  const s = study(), full = layout(s), shape = (l) => l.bays.map((b) => [b.x, b.z.toFixed(3), b.positions].join());
  const index = 3, bays = full.bays.filter((b) => b.row === index + 1), bay = bays[Math.floor(bays.length / 2)];
  for (const what of ["bay", "group"]) {
    const made = detach(s, s.rows[index].id, bay.z, what);
    assert.ok(made);
    assert.deepEqual(shape(layout({ ...s, rows: made.rows })), shape(full));
    assert.equal(rowConflicts({ ...s, rows: made.rows }).size, 0);
    const part = made.rows.find((r) => r.id === made.id);
    assert.ok(part.z0 <= bay.z + 1e-6 && part.z1 >= bay.z + bay.depth - 1e-6);
    assert.ok(part.z1 - part.z0 < s.rows[index].z1 - s.rows[index].z0);
  }
});
test("a copy goes further down the floor when the sides are full, and none when the floor is full", () => {
  const base = study(), row = { ...base.rows[0], gaps: undefined, z1: base.rows[0].z0 + 30 };
  const narrow = { ...base, building: { ...base.building, width: row.x + 6 + base.building.right }, rows: [row] };
  const made = duplicateRows(narrow, [row.id]);
  assert.ok(made);
  assert.equal(rowConflicts({ ...narrow, rows: made.rows }).has(made.added[0]), false);
  const full = { ...narrow, building: { ...narrow.building, left: row.x, length: row.z1 + narrow.building.back } };
  assert.equal(duplicateRows(full, [row.id]), undefined);
});
test("the level limit says what the layout really does, and moves with height and truck", () => {
  const s = study(), row = s.rows[0], limit = levelLimit(s, row.productId);
  const asked = { ...s, rows: [{ ...row, levels: 12 }] };
  assert.equal(Math.max(...layout(asked).bays.map((b) => b.levels)), limit.max);
  const tall = { ...s, building: { ...s.building, height: 40 }, truck: "vna" };
  assert.ok(levelLimit(tall, row.productId).max > limit.max);
  // Following the advice gives one level more.
  const advised = { ...s, building: { ...s.building, height: limit.height?.needed ?? s.building.height }, truck: "vna" };
  assert.equal(levelLimit(advised, row.productId).max >= limit.max + 1, true);
});
test("a tool places a bay, a row, a tunnel or protectors where the floor is clicked", () => {
  const base = study(), first = { ...base.rows[0], z1: base.rows[0].z0 + 30 }, s = { ...base, rows: [first] }, id = first.productId;
  const free = { x: s.building.width / 2, z: s.building.length / 2 };
  for (const kind of ["bay", "row"]) {
    let spot;
    for (let x = 30; x < s.building.width - 30 && !spot; x += 1) { const p = placeAt(s, kind, id, { x, z: free.z }); if (p.ok) spot = p; }
    assert.ok(spot, kind);
    const after = layout({ ...s, rows: spot.rows });
    assert.ok(after.bays.some((b) => b.row === 2));
    if (kind === "bay") assert.equal(after.bays.filter((b) => b.row === 2).length, 1);
  }
  const on = { x: first.x + 1, z: first.z0 + 2 };
  assert.equal(placeAt(s, "bay", id, on).ok, false);
  assert.equal(placeAt(s, "guard", id, on).rows[0].guards, true);
  assert.equal(placeAt(s, "guard", id, free).ok, false);
  assert.equal(placeAt(s, "tunnel", id, on).tunnels.length, 1);
});
test("catalog things are put on the bay and level clicked", () => {
  const n = newStudy(), s = withRows({ ...n, building: { ...n.building, height: 40 }, truck: "vna" });
  const bay = layout(s).bays.find((b) => b.row === 1), other = s.products.find((p) => p.id !== bay.productId);
  const at = { x: bay.x + bay.width / 2, z: bay.z + bay.depth / 2 }, high = { ...at, y: bayShelves(bay, s.products, s.system)[1].y + 2 };
  const first = (rows) => layout({ ...s, rows }).bays.find((b) => b.row === 1 && Math.abs(b.z - bay.z) < 0.01);
  const mesh = first(placeAt(s, "deck-mesh", other.id, high).rows);
  assert.deepEqual(mesh.shelves.map((x) => x.deck ?? ""), mesh.shelves.map((_, i) => (i === 1 ? "mesh" : "")));
  // In 3D one pallet takes the product; the others of the level keep theirs.
  const cells = first(placeAt(s, "product", other.id, high).rows).shelves[1].cells;
  assert.equal(cells.filter((id) => id === other.id).length, 1);
  assert.equal(cells.length, bay.palletsAcross);
  assert.ok(first(placeAt(s, "product", other.id, at).rows).shelves.every((x) => x.productId === other.id));
  assert.equal(first(placeAt(s, "level-remove", other.id, at).rows).levels, bay.levels - 1);
  assert.equal(first(placeAt(s, "bay-remove", other.id, at).rows), undefined);
  assert.equal(placeAt(s, "deck-mesh", other.id, { x: 1, z: 1 }).ok, false);
});
test("pallets are filled one by one, and an empty position is not counted", () => {
  const n = newStudy(), s = withRows({ ...n, building: { ...n.building, height: 40 }, truck: "vna" });
  const row = s.rows[0], bay = layout(s).bays.filter((b) => b.row === 1)[1], other = s.products.find((p) => p.id !== row.productId);
  const find = (rows) => layout({ ...s, rows }).bays.find((b) => b.row === 1 && Math.abs(b.z - bay.z) < 0.01);
  const one = editCell(s, row.id, bay.z, 1, 0, other.id);
  assert.equal(find(one).shelves[1].cells[0], other.id);
  assert.equal(find(one).positions, bay.positions);
  const none = editCell({ ...s, rows: one }, row.id, bay.z, 1, 0, "");
  assert.equal(find(none).positions, bay.positions - 1);
});
test("a level takes a product and a beam height in every storage system", async () => {
  const { systems, storageRules } = await import("../src/warehouse-study.ts").then(async (m) => ({ systems: m.systems, storageRules: (await import("../src/warehouse-systems.ts")).storageRules }));
  for (const system of systems) {
    const n = newStudy(), s = withRows({ ...n, system, truck: storageRules[system].trucks.at(-1), building: { ...n.building, height: 40 } });
    const bay = layout(s).bays.find((b) => b.levels > 1);
    assert.ok(bay, system);
    const row = s.rows[bay.row - 1], other = s.products.find((p) => p.id !== row.productId);
    const rows = editShelf(s, row.id, bay.z, 1, { productId: other.id });
    const after = layout({ ...s, rows }).bays.find((b) => b.row === bay.row && Math.abs(b.z - bay.z) < 0.01);
    assert.equal(after.shelves?.[1]?.productId, other.id, system);
  }
});
test("each pallet in depth is its own, and a level can be taken out alone", () => {
  const n = newStudy(), s = withRows({ ...n, system: "Double Deep", truck: "double", building: { ...n.building, height: 40 } });
  const bay = layout(s).bays.find((b) => b.levels > 2), row = s.rows[bay.row - 1], other = s.products.find((p) => p.id !== row.productId);
  const find = (rows) => layout({ ...s, rows }).bays.find((b) => b.row === bay.row && Math.abs(b.z - bay.z) < 0.01);
  const one = editCell(s, row.id, bay.z, 1, 1, other.id);
  assert.equal(find(one).shelves[1].cells.length, bay.palletsAcross * 2);
  assert.equal(find(one).shelves[1].cells.filter((id) => id === other.id).length, 1);
  const less = removeLevel({ ...s, rows: one }, row.id, bay.z, 2);
  assert.equal(find(less).levels, bay.levels - 1);
  assert.equal(find(less).shelves[1].cells[1], other.id);
  assert.equal(layout({ ...s, rows: less }).bays.length, layout(s).bays.length);
});
test("several pallets, levels and bays picked together take a product or go together", () => {
  const n = newStudy(), s = withRows({ ...n, building: { ...n.building, height: 40 }, truck: "vna" });
  const bays = layout(s).bays.filter((b) => b.levels > 2).slice(0, 3), other = s.products[1];
  const rowOf = (b) => s.rows[b.row - 1].id;
  const picks = [{ rowId: rowOf(bays[0]), z0: bays[0].z, level: 1, cell: 0 }, { rowId: rowOf(bays[1]), z0: bays[1].z, level: 1, cell: null }];
  const rows = applyProduct(s, picks, other.id);
  const after = layout({ ...s, rows }).bays;
  const at = (b) => after.find((x) => x.row === b.row && Math.abs(x.z - b.z) < 0.01);
  assert.equal(at(bays[0]).shelves[1].cells[0], other.id);
  assert.equal(at(bays[1]).shelves[1].productId, other.id);
  assert.equal(at(bays[2]).shelves, undefined);
  const gone = deletePicks(s, [{ rowId: rowOf(bays[0]), z0: bays[0].z, level: 1, cell: 0 }, { rowId: rowOf(bays[1]), z0: bays[1].z, level: 2, cell: null }, { rowId: rowOf(bays[2]), z0: bays[2].z, level: null, cell: null }]);
  const left = layout({ ...s, rows: gone }).bays;
  assert.equal(left.length, layout(s).bays.length - 1);
  assert.equal(left.find((x) => x.row === bays[1].row && Math.abs(x.z - bays[1].z) < 0.01).levels, bays[1].levels - 1);
  assert.equal(left.find((x) => x.row === bays[0].row && Math.abs(x.z - bays[0].z) < 0.01).shelves[1].cells[0], "");
});
test("the feet of a frame are cut to a height, follow the row and can be put back", () => {
  const s = study(), row = s.rows[0], bay = layout(s).bays.find((b) => b.row === 1 && b.levels > 1);
  const cut = setFrameFoot(s, row.id, bay.z, 8);
  const after = layout({ ...s, rows: cut }).bays.find((b) => b.row === 1 && Math.abs(b.z - bay.z) < 0.01);
  assert.deepEqual(after.feet, [8, 0]);
  assert.equal(after.positions, bay.positions);
  const moved = shiftRow(cut[0], 5);
  assert.equal(moved.frames[0].z, bay.z + 5);
  const back = setFrameFoot({ ...s, rows: cut }, row.id, bay.z, 0);
  assert.equal(back[0].frames, undefined);
});
test("one level of one bay takes its own product, beam height and deck", () => {
  const n = newStudy(), s = withRows({ ...n, building: { ...n.building, height: 40 }, truck: "vna" });
  const row = s.rows[0], other = s.products.find((p) => p.id !== row.productId);
  const before = layout(s).bays.filter((b) => b.row === 1), bay = before[1];
  const rows = editShelf(s, row.id, bay.z, 1, { productId: other.id, deck: "mesh" });
  const after = layout({ ...s, rows }).bays.filter((b) => b.row === 1);
  assert.equal(after[1].shelves[1].productId, other.id);
  assert.equal(after[1].shelves[1].deck, "mesh");
  assert.equal(after[0].shelves, undefined);
  assert.equal(after.length, before.length);
  const high = bayShelves(after[1], s.products, s.system)[1].y + 2;
  const raised = layout({ ...s, rows: editShelf({ ...s, rows }, row.id, bay.z, 1, { at: high }) }).bays.filter((b) => b.row === 1)[1];
  assert.equal(raised.shelves[1].y, high);
  assert.equal(raised.shelves[1].productId, other.id);
  const low = layout({ ...s, rows: editShelf({ ...s, rows }, row.id, bay.z, 1, { at: 0.1 }) }).bays.filter((b) => b.row === 1)[1];
  assert.ok(low.shelves[1].y > 1);
});
test("rows move by a typed distance, and stay where they are when there is no room", () => {
  const s = study(), row = { ...s.rows[0], z1: s.rows[0].z0 + 30 }, one = { ...s, rows: [row] };
  const moved = moveRows(one, [row.id], 4, 6);
  assert.deepEqual([moved[0].x, moved[0].z0, moved[0].z1], [row.x + 4, row.z0 + 6, row.z1 + 6]);
  assert.equal(moveRows(one, [row.id], -1000, 0), undefined);
});

const widthOf = (s, r) => rowSpec(s, r.productId).width;

test("snap off drops a row exactly where it is let go", () => {
  const s = study(), row = s.rows[0], on = snapMove(s, row, row.x + 0.37, row.z0 + 0.12, true), off = snapMove(s, row, row.x + 0.37, row.z0 + 0.12, false);
  assert.equal(off.x, Math.round((row.x + 0.37) * 100) / 100);
  assert.notEqual(on.x, off.x);
});
test("a row dragged near a column line stands against its clearance, on either side", () => {
  const s = study(), b = s.building, half = b.columnWidth / 2 + b.columnGap, w = widthOf(s, s.rows[0]);
  const row = { id: "x", productId: s.products[0].id, x: 5, z0: 60, z1: 90 }, only = { ...s, rows: [row] };
  assert.equal(snapMove(only, row, 100 + half + 0.4, 60).x, 100 + half);
  assert.equal(snapMove(only, row, 100 - half - w - 0.4, 60).x, 100 - half - w);
});
test("rectangles pick rows like AutoCAD: from the left the rows inside, from the right the ones touched", () => {
  const s = study(), a = s.rows[0], w = widthOf(s, a);
  const all = { x0: -10, z0: -10, x1: s.building.width + 10, z1: s.building.length + 10 };
  assert.equal(rowsInBox(s, all).length, s.rows.length);
  const part = { x0: a.x - 0.5, z0: a.z0 - 0.5, x1: a.x + w / 2, z1: a.z1 + 0.5 };
  assert.ok(!rowsInBox(s, part).includes(a.id), "a window that holds only half of a row does not pick it");
  assert.ok(rowsInBox(s, { x0: part.x1, z0: part.z0, x1: part.x0, z1: part.z1 }).includes(a.id), "a crossing picks the row it touches");
  const whole = { x0: a.x - 0.5, z0: a.z0 - 0.5, x1: a.x + w + 0.5, z1: a.z1 + 0.5 };
  assert.ok(rowsInBox(s, whole).includes(a.id), "a window that holds the whole row picks it");
});
test("two rows can be set apart so that a column stands between them", () => {
  const s = study(), b = s.building, w = widthOf(s, s.rows[0]), half = b.columnWidth / 2 + b.columnGap;
  const id = s.products[0].id,
    a = { id: "a", productId: id, x: 30, z0: 60, z1: 90 },
    c = { id: "c", productId: id, x: 30 + w + 1, z0: 60, z1: 90 };
  const next = straddleColumn({ ...s, rows: [a, c] }, ["a", "c"]);
  assert.ok(next, "a pair with room is moved");
  const [na, nc] = next;
  assert.ok(Math.abs(nc.x - (na.x + w) - 2 * half) < 1e-6, "the gap holds a column and its clearance");
  assert.equal((na.x + w + half) % (b.width / Math.floor(b.width / b.spacingY)), 0, "and its middle is a column line");
  assert.equal(rowConflicts({ ...s, rows: next }).size, 0);
  assert.equal(straddleColumn({ ...s, rows: [a, c] }, ["a"]), undefined, "one row is not a pair");
});
test("guides tell what the selected rows are lined up with", () => {
  const s = study(), lined = { ...s.rows[0], x: s.building.left };
  const guides = snapGuides({ ...s, rows: [lined, ...s.rows.slice(1)] }, [lined.id]);
  assert.ok(guides.some((g) => g.label === "wall"));
  assert.deepEqual(snapGuides(s, []), []);
});
test("a copy by a typed displacement lands exactly there, or is refused", () => {
  const s = study(), a = s.rows[0], w = widthOf(s, a);
  const lone = { ...s, rows: [a] };
  const done = copyRowsBy(lone, [a.id], 0, 0);
  assert.equal(done, undefined, "a copy on the same place overlaps");
  const free = copyRowsBy(lone, [a.id], w + 9, 0);
  assert.equal(free.rows.length, 2);
  const made = free.rows.find((r) => r.id === free.added[0]);
  assert.ok(Math.abs(made.x - (a.x + w + 9)) < 1e-9 && made.z0 === a.z0 && made.z1 === a.z1);
  assert.equal(copyRowsBy(lone, [a.id], 1e6, 0), undefined, "off the floor");
});
test("mirror: left to right twice gives the rows back; with keep the copy stands beside the original", () => {
  const s = study(), a = s.rows[0], w = widthOf(s, a), lone = { ...s, rows: [{ ...a, x: s.building.left + 20 }] };
  const once = mirrorRows(lone, [a.id], "x", "building", false);
  assert.ok(once.rows, "mirrored about the building");
  assert.ok(Math.abs(once.rows[0].x - (s.building.width - lone.rows[0].x - w)) < 1e-9);
  const twice = mirrorRows({ ...lone, rows: once.rows }, [a.id], "x", "building", false);
  assert.ok(Math.abs(twice.rows[0].x - lone.rows[0].x) < 1e-9, "twice is the identity");
  const kept = mirrorRows(lone, [a.id], "x", "selection", true);
  assert.equal(kept.rows.length, 2);
  const copy = kept.rows.find((r) => r.id === kept.ids[0]);
  assert.ok(Math.abs(copy.x - (lone.rows[0].x + w)) < 1e-9, "the copy touches the original on its far side");
  assert.equal(rowConflicts({ ...s, rows: kept.rows }).size, 0);
  assert.ok(mirrorRows(lone, [a.id], "x", "building", false).rows[0].id === a.id, "without keep the row keeps its id");
  assert.ok(mirrorRows(lone, ["nothing"], "x", "building", false).why);
});
const clear = () => { const s = newStudy(); return withRows({ ...s, building: { ...s.building, columnWidth: 0, columnGap: 0 } }); };
test("mirror: front to back reverses the bays of a row, settings included, and twice is the identity", () => {
  const s = clear(), row = s.rows[0], bays = layout(s).bays.filter((b) => b.row === 1);
  const first = bays[0], last = bays[bays.length - 1];
  const edited = editBay(s, row.id, first.z, { levels: Math.max(1, first.levels - 1) });
  assert.ok(edited, "a bay is edited");
  const base = { ...s, rows: edited };
  const once = mirrorRows(base, [row.id], "z", "selection", false);
  assert.ok(once.rows, once.why);
  const now = layout({ ...base, rows: once.rows }).bays.filter((b) => b.row === 1);
  assert.equal(now.length, bays.length);
  assert.equal(now[now.length - 1].levels, Math.max(1, first.levels - 1), "the edited bay is now at the other end");
  assert.equal(now[0].levels, last.levels);
  const twice = mirrorRows({ ...base, rows: once.rows }, [row.id], "z", "selection", false);
  assert.ok(twice.rows, twice.why);
  assert.ok(Math.abs(twice.rows[0].z0 - base.rows[0].z0) < 0.01 && Math.abs(twice.rows[0].z1 - base.rows[0].z1) < 0.01, "twice brings the row back");
  const again = layout({ ...base, rows: twice.rows }).bays.filter((b) => b.row === 1);
  assert.deepEqual(again.map((b) => [Math.round(b.z * 100), b.levels]), bays.map((b, i) => [Math.round(b.z * 100), i === 0 ? Math.max(1, first.levels - 1) : b.levels]));
});
test("mirror: a row with a bay removed keeps its gap on the mirrored side", () => {
  const s = clear(), row = s.rows[0], bays = layout(s).bays.filter((b) => b.row === 1), cut = bays[1];
  const gapped = { ...s, rows: s.rows.map((r, i) => (i === 0 ? removeBay(r, cut.z, cut.z + cut.depth) : r)) };
  const result = mirrorRows(gapped, [row.id], "z", "selection", false);
  assert.ok(result.rows, result.why);
  const g = result.rows[0].gaps[0], lo = Math.min(row.z0, ...bays.map((b) => b.z)), hi = Math.max(...bays.map((b) => b.z + b.depth));
  assert.ok(Math.abs(g.z0 - (lo + hi - (cut.z + cut.depth))) < 0.01 && Math.abs(g.z1 - (lo + hi - cut.z)) < 0.01);
});
const nonePlaced = (s) => { const t = { ...s, building: { ...s.building, columnWidth: 0, columnDepth: 0, columnGap: 0 } }; return { ...t, rowsKey: rowsKey(t) }; };
test("turn: a row runs across the building, keeps its bays, and turned again comes back as it was", () => {
  const base = nonePlaced(study()), a = { ...base.rows[0], x: base.building.left + 30, z0: base.building.front + 10, z1: base.building.front + 10 + 40 };
  const lone = { ...base, rows: [a] };
  const before = layout(lone);
  const once = turnRows(lone, [a.id]);
  assert.ok(once.rows, once.why);
  const t = once.rows[0], turned = { ...lone, rows: once.rows };
  assert.equal(t.turned, true);
  assert.equal(rowConflicts(turned).size, 0);
  const after = layout(turned);
  assert.equal(after.capacity, before.capacity, "same positions");
  assert.equal(after.bays.length, before.bays.length);
  const ext = (L) => L.bays.reduce((m, b) => ({ x0: Math.min(m.x0, b.x), x1: Math.max(m.x1, b.x + b.width), z0: Math.min(m.z0, b.z), z1: Math.max(m.z1, b.z + b.depth) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }), e0 = ext(before), e1 = ext(after);
  assert.ok(Math.abs(e1.x1 - e1.x0 - (e0.z1 - e0.z0)) < 1e-6 && Math.abs(e1.z1 - e1.z0 - (e0.x1 - e0.x0)) < 1e-6, "the row lies along the width now");
  const back = turnRows(turned, [a.id]);
  assert.ok(back.rows);
  assert.equal(back.rows[0].turned, undefined);
  for (const k of ["x", "z0", "z1"]) assert.ok(Math.abs(back.rows[0][k] - a[k]) < 1e-6, k);
});
test("turn: refused when the turned row would meet another row, a wall is respected", () => {
  const base = nonePlaced(study()), w = widthOf(base, base.rows[0]);
  const a = { ...base.rows[0], x: base.building.left, z0: base.building.front, z1: base.building.front + 40 },
    c = { ...a, id: "block", x: base.building.left + w + 2, z0: base.building.front, z1: base.building.front + 40 };
  const s = { ...base, rows: [a, c] };
  const r = turnRows(s, [a.id]);
  assert.ok(r.why, "turned about its own middle it would sit on the other row");
  const both = turnRows(s, [a.id, c.id]);
  assert.ok(both.rows && rowConflicts({ ...s, rows: both.rows }).size === 0, "turned together they keep their relation");
});
test("a turned row is moved, copied and found by a box on the floor like any other", () => {
  const base = nonePlaced(study()), a = { ...base.rows[0], x: base.building.left + 10, z0: base.building.front + 10, z1: base.building.front + 50 };
  const lone = { ...base, rows: [a] }, t = turnRows(lone, [a.id]).rows, s = { ...lone, rows: t };
  const [row] = t, w = widthOf(s, row);
  const moved = moveRows(s, [row.id], 5, 7);
  assert.ok(Math.abs(moved[0].z0 - (row.z0 + 5)) < 1e-9 && Math.abs(moved[0].x - (row.x + 7)) < 1e-9);
  const copy = copyRowsBy(s, [row.id], 0, w + 12);
  assert.ok(copy && copy.rows.length === 2 && copy.rows[1].turned === true);
  assert.deepEqual(rowsInBox(s, { x0: 0, z0: 0, x1: base.building.width, z1: base.building.length }), [row.id]);
  assert.deepEqual(rowsInBox(s, { x0: 0, z0: 0, x1: 3, z1: 3 }), []);
  const dragged = snapMove(s, row, -100, -100);
  assert.ok(dragged.z0 >= base.building.left - 1e-9 && dragged.x >= base.building.front - 1e-9, "kept on the floor");
});
test("the 3D file of a turned row has the same racks lying along the other axis", async () => {
  const { warehouseModel } = await import("../src/warehouse-export.ts");
  const THREE = await import("three");
  const base = nonePlaced(study()), a = { ...base.rows[0], x: base.building.left + 30, z0: base.building.front + 10, z1: base.building.front + 50 };
  const lone = { ...base, rows: [a] }, turned = { ...lone, rows: turnRows(lone, [a.id]).rows };
  const racks = (s) => {
    const m = warehouseModel(s), box = new THREE.Box3();
    m.children.filter((c) => c.name !== "Floor" && c.name !== "Building columns").forEach((c) => box.expandByObject(c));
    return box.getSize(new THREE.Vector3());
  };
  const p = racks(lone), q = racks(turned);
  assert.ok(Math.abs(p.x - q.z) < 1e-6 && Math.abs(p.z - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6, `${[p.x, p.y, p.z]} against ${[q.x, q.y, q.z]}`);
});
test("polar array: three copies 90 degrees apart about the middle of the building, none off the floor or on another row", () => {
  const base = nonePlaced(study()), b = base.building, w = widthOf(base, base.rows[0]);
  const a = { ...base.rows[0], x: b.width / 2 + 10, z0: b.length / 2 - 30, z1: b.length / 2 + 10 };
  const lone = { ...base, rows: [a] }, made = polarRows(lone, [a.id], "building", 3);
  assert.ok(made.rows, made.why);
  assert.equal(made.rows.length, 4);
  assert.equal(made.ids.length, 3);
  assert.deepEqual(made.rows.map((r) => !!r.turned), [false, true, false, true]);
  assert.equal(rowConflicts({ ...lone, rows: made.rows }).size, 0);
  const lengths = made.rows.map((r) => r.z1 - r.z0);
  assert.ok(lengths.every((n) => Math.abs(n - 40) < 1e-6), "each copy keeps its length");
  // the 180 degree copy is the original turned about the centre
  const half = made.rows[2], c = [b.width / 2, b.length / 2];
  assert.ok(Math.abs(half.x - (2 * c[0] - a.x - w)) < 1e-6 && Math.abs(half.z0 - (2 * c[1] - a.z1)) < 1e-6, "half a round away");
  assert.ok(polarRows(lone, [a.id], "building", 4).why, "more than three copies is refused");
  // a row with bays set one by one cannot run the other way round
  const edited = { ...lone, rows: [{ ...a, gaps: [{ z0: a.z0 + 8, z1: a.z0 + 12 }] }] };
  assert.ok(polarRows(edited, [a.id], "building", 2).why, "the 180 degree copy would reverse the gap");
  assert.ok(polarRows(edited, [a.id], "building", 1).rows, "a quarter keeps the gap");
});
