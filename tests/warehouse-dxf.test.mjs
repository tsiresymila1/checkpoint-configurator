import assert from "node:assert/strict";
import test from "node:test";
import DxfParser from "dxf-parser";
import { drawingOf } from "../src/warehouse-dxf.ts";

const file = (...pairs) => pairs.join("\n") + "\n";
const line = (x0, y0, x1, y1) => [0, "LINE", 8, "0", 10, x0, 20, y0, 11, x1, 21, y1];

test("an AutoCAD drawing gives its lines, its real size and its blocks", () => {
  const source = file(
    0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 6, 0, "ENDSEC",
    0, "SECTION", 2, "BLOCKS", 0, "BLOCK", 8, "0", 2, "DOOR", 10, 0, 20, 0, ...line(0, 0, 1, 0), 0, "ENDBLK", 0, "ENDSEC",
    0, "SECTION", 2, "ENTITIES", ...line(0, 0, 30, 0), ...line(30, 0, 30, 20), 0, "INSERT", 8, "0", 2, "DOOR", 10, 10, 20, 20, 41, 2, 42, 2, 50, 90, 0, "ENDSEC",
    0, "EOF",
  );
  const drawing = drawingOf(new DxfParser().parseSync(source));
  assert.equal(drawing.paths.length, 3);
  assert.ok(Math.abs(drawing.bounds.x1 - 30) < 1e-9 && Math.abs(drawing.bounds.y1 - 22) < 1e-9);
  assert.ok(Math.abs(drawing.feetPerUnit - 3.28084) < 1e-4);
});

test("an empty drawing is refused", () => {
  assert.throws(() => drawingOf(new DxfParser().parseSync(file(0, "SECTION", 2, "ENTITIES", 0, "ENDSEC", 0, "EOF"))));
});
