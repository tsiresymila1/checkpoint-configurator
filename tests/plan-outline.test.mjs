import assert from "node:assert/strict";
import test from "node:test";
import { wallLines } from "../src/warehouse-underlay.ts";
import { findBuilding, readOutline } from "../src/plan-outline.ts";

// Two made-up buildings side by side on a page twice as wide as high: 200 x 400 ft and 150 x 380 ft.
const page = { px: 2000, py: 1000 },
  left = { x0: 100, y0: 100, x1: 200, y1: 500 }, right = { x0: 300, y0: 100, x1: 375, y1: 480 };
const words = [
  "150,90,0 200' - 0\"", "190,300,-90 400' - 0\"", "335,200,0 150' - 0\"", "370,300,-90 380' - 0\"",
  // The bays, with the metres beside them, which are not other bays.
  "110,150,0 60' - 0\"", "110,155,0 18.29 m", "135,150,0 46' - 8\"", "160,150,0 46' - 8\"", "185,150,0 46' - 8\"",
  "120,130,-90 100' - 0\"", "120,230,-90 100' - 0\"", "120,330,-90 100' - 0\"", "120,430,-90 100' - 0\"",
  "85,200,-90 12 PORTES DE QUAI @ 14'-0\" c/c", "70,200,-90 20 REMORQUES @ 12'-0\" c/c", "85,400,-90 10 PORTES DE QUAI @ 14'-0\" c/c", "390,300,-90 9 dock doors",
  "150,250,0 BUILDING A", "145,262,0 ±80,000 pi² / ±7,432 m²", "150,140,0 LOCAL 1", "335,250,0 BUILDING B", "330,262,0 57,000 sq ft",
  "130,350,0 HAUTEUR LIBRE", "135,356,0 36'-0\"", "240,300,0 90' - 0\"",
].join("\n");

test("an outlined building is read from the texts of the page, without AI", () => {
  const a = readOutline(words, left, page);
  assert.deepEqual([a.name, a.width_ft, a.length_ft, a.area_sqft, a.clear_height_ft], ["BUILDING A", 200, 400, 80000, 36]);
  assert.deepEqual(a.bays_x_ft, [60, 46.67, 46.67, 46.67]);
  assert.deepEqual(a.bays_y_ft, [100, 100, 100, 100]);
  // Trailers are not doors, and the doors of the other building are not its own.
  assert.deepEqual([a.dock_side, a.dock_doors], ["left", 22]);
});

test("the sizes of the neighbour are not taken", () => {
  const b = readOutline(words, right, page);
  assert.deepEqual([b.name, b.width_ft, b.length_ft, b.area_sqft, b.clear_height_ft, b.dock_side, b.dock_doors], ["BUILDING B", 150, 380, 57000, null, "right", 9]);
});

test("without a text that fits, nothing is made up", () => {
  const none = readOutline("", left, page), wrong = readOutline(words, { x0: 100, y0: 100, x1: 200, y1: 250 }, page);
  assert.deepEqual([none.width_ft, none.length_ft, none.dock_doors, none.name], [null, null, null, ""]);
  assert.equal(wrong.width_ft, null);
});

test("a rectangle drawn around a building finds the walls that have its written sizes", () => {
  // Beside the walls: a line of the yard, a dimension line, the edge of a parking.
  const lines = { x0: [92, 100, 110], x1: [208, 200], y0: [96, 100], y1: [500, 515, 470] },
    found = findBuilding(words, { x0: 90, y0: 92, x1: 212, y1: 512 }, lines, page);
  assert.deepEqual(found.building, left);
  assert.deepEqual([found.width_ft, found.length_ft], [200, 400]);
  assert.deepEqual(findBuilding("", { x0: 90, y0: 92, x1: 212, y1: 512 }, lines, page).building, { x0: 92, y0: 96, x1: 208, y1: 515 });
});

test("a wall is a line, a dark photograph is not", () => {
  // A dark photograph on the left of 100, a white building with walls at 100 and 400, 50 and 350.
  const dark = (x, y) => (x < 98 ? 0.6 : x >= 99 && x <= 401 && y >= 49 && y <= 351 && [100, 400].some((w) => Math.abs(x - w) <= 1) ? 1 : y >= 49 && y <= 351 && [50, 350].some((w) => Math.abs(y - w) <= 1) ? 1 : 0),
    lines = wallLines({ x0: 95, y0: 45, x1: 405, y1: 355 }, 1000, 1000, dark);
  for (const [side, at] of [["x0", 100], ["x1", 400], ["y0", 50], ["y1", 350]]) assert.ok(lines[side].some((n) => Math.abs(n - at) < 2), `${side}: ${lines[side]}`);
});
