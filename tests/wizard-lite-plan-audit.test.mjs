import assert from "node:assert/strict";
import test from "node:test";
import { audit, unused } from "../src/wizard-lite/domain/plan-audit.ts";

const page = { px: 1000, py: 1000 };
const hall = {
  name: "Hall", kind: "building", building: { x0: 100, y0: 100, x1: 300, y1: 500 }, width_ft: 200, length_ft: 400, area_sqft: 80000, clear_height_ft: 36, column_spacing_x_ft: 50, column_spacing_y_ft: 40,
  bays_x_ft: [50, 50, 50, 50], bays_y_ft: Array(10).fill(40), dock_doors: 10, drive_in_doors: 2, zones: [],
  docks: [{ kind: "dock", side: "left", doors: 10, start: 120, end: 260 }, { kind: "drive_in", side: "left", doors: 1, start: 470, end: 490 }], facts: [{ label: "Lot", value: "5 ac" }], evidence: [], questions: [],
};
const wrong = (found) => audit(found, page).filter((c) => c.result !== "ok").map((c) => c.what);

test("counting finds what does not agree, and nothing else", () => {
  assert.deepEqual(wrong(hall), ["Hall: drive-in doors"]);
  assert.deepEqual(wrong({ ...hall, drive_in_doors: 1, width_ft: 300 }), ["Hall: area", "Hall: outline", "Hall: columns left to right"]);
  assert.deepEqual(wrong({ ...hall, drive_in_doors: 1, dock_doors: 12, bays_y_ft: [] }), ["Hall: columns top to bottom", "Hall: dock doors"]);
  // Ten doors in 30 ft: the row is not at its place.
  assert.deepEqual(wrong({ ...hall, drive_in_doors: 1, docks: [{ ...hall.docks[0], start: 100, end: 130 }, hall.docks[1]] }), ["Hall: row of 10 doors"]);
});

test("the texts of the page that the answer leaves out are listed", () => {
  const words = ["1,1,0 200' - 0\"", "1,2,0 60.96 m", "1,3,0 HALL", "1,4,0 5 ac", "1,5,-90 24 TRAILERS @ 12'-0\"", "1,6,0 75' - 0\"", "1,7,0 75' - 0\"", "1,8,0 N", "1,9,0 40' - 0\""].join("\n");
  assert.deepEqual(unused(hall, words), ["1,5,-90 24 TRAILERS @ 12'-0\"", "1,6,0 75' - 0\""]);
});
