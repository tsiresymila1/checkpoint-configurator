import { jsPDF } from "jspdf";
import { kindLabel, type BomRow } from "./domain/bom-total.ts";
import { POST_HOLES } from "./domain/connector.ts";
import { braceLayout, plateDims } from "./domain/geometry.ts";
import { PALETTE, rgb } from "./palette.ts";

/**
 * Assembly drawings of the configuration on screen (A3 landscape): the numbered parts list, the order of assembly and the
 * two connections that matter (beam on post, post on floor). It reads plain data only.
 */
export type AssemblyInput = {
  name: string;
  config: any;
  derived: any;
  bom: BomRow[];
};

type RGB = [number, number, number];
const W = 420,
  H = 297;
const INK: RGB = rgb(PALETTE.ink);
const FRAME: RGB = rgb(PALETTE.frame);
const BEAM: RGB = rgb(PALETTE.beam);
const DIM: RGB = rgb(PALETTE.dimension);
const PALE: RGB = [196, 205, 214];
const STEEL: RGB = [170, 178, 186];

const fmt = (v: number) => String(Math.round(v * 100) / 100);
const inch = (v: number) => `${fmt(v)}"`;

function text(doc: jsPDF, value: string | string[], x: number, y: number, size = 8, o: { bold?: boolean; color?: RGB; align?: "left" | "center" | "right"; angle?: number } = {}) {
  doc.setFont("helvetica", o.bold ? "bold" : "normal");
  doc.setFontSize(size);
  doc.setTextColor(...(o.color ?? INK));
  doc.text(value, x, y, { align: o.align ?? "left", ...(o.angle ? { angle: o.angle } : {}) });
}
function line(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, color: RGB = INK, width = 0.2) {
  doc.setDrawColor(...color);
  doc.setLineWidth(width);
  doc.line(x1, y1, x2, y2);
}
function rect(doc: jsPDF, x: number, y: number, w: number, h: number, fill: RGB, stroke: RGB = INK) {
  doc.setFillColor(...fill);
  doc.setDrawColor(...stroke);
  doc.setLineWidth(0.2);
  doc.rect(x, y, w, h, "FD");
}
/** A measure between two points of a horizontal or vertical line, with its end ticks. */
function dim(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, label: string) {
  line(doc, x1, y1, x2, y2, DIM);
  const flat = y1 === y2;
  for (const [x, y] of [[x1, y1], [x2, y2]]) line(doc, x - (flat ? 0 : 1.6), y - (flat ? 1.6 : 0), x + (flat ? 0 : 1.6), y + (flat ? 1.6 : 0), DIM);
  if (flat) text(doc, label, (x1 + x2) / 2, y1 - 1.2, 8, { color: DIM, align: "center" });
  else text(doc, label, x1 - 1.6, (y1 + y2) / 2, 8, { color: DIM, align: "center", angle: 90 });
}
/** The number of a part, as in the parts list, joined to the part by a leader. */
function balloon(doc: jsPDF, n: number, x: number, y: number, toX: number, toY: number) {
  if (!n) return;
  line(doc, x, y, toX, toY, INK, 0.25);
  doc.setFillColor(...INK);
  doc.circle(toX, toY, 0.6, "F");
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...INK);
  doc.circle(x, y, 3.6, "FD");
  text(doc, String(n), x, y + 1.2, 8, { bold: true, align: "center" });
}

function sheet(doc: jsPDF, title: string, info: string) {
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.5);
  doc.rect(8, 8, W - 16, H - 16);
  text(doc, title, 14, 19, 15, { bold: true });
  text(doc, info, W - 14, 19, 9, { align: "right" });
  line(doc, 8, 23, W - 8, 23, INK, 0.4);
  text(doc, "Indicative assembly drawing, in inches. Not a certified installation drawing: follow the manufacturer's manual and the engineer's stamped plans.", 14, H - 11, 7);
}

function frameSteps(doc: jsPDF, v: AssemblyInput, part: (item: RegExp) => number) {
  const d = v.derived,
    S = v.config;
  const height = Math.max(...d.frameHeights),
    depth = d.Dp,
    levels = d.levels.filter((l: any) => l.beamTop > 0);
  const panels = [
    "1. Assemble each upright frame flat on the floor",
    "2. Stand the frames, plumb them, anchor the base plates",
    "3. Hang the beams, lowest level first",
    "4. Lock every connector, then add the decking",
  ];
  panels.forEach((title, i) => {
    const x = 8 + i * 101,
      floor = 250;
    if (i) line(doc, x, 23, x, 276, PALE, 0.3);
    text(doc, doc.splitTextToSize(title, 92), x + 6, 31, 10, { bold: true });
    const span = i ? d.beamLen + d.sx : depth;
    const k = Math.min(58 / span, 180 / height);
    const left = x + 50.5 - (span * k) / 2,
      right = left + span * k,
      top = floor - height * k,
      pw = Math.max(1.8, (i ? d.sx : d.sz) * k);
    const Y = (inches: number) => floor - inches * k;
    rect(doc, left, top, pw, height * k, FRAME);
    rect(doc, right - pw, top, pw, height * k, FRAME);
    if (i === 0) {
      const b = braceLayout(height, d.gap, S.brace, S.panel);
      for (const h of b.hs) line(doc, left + pw, Y(h), right - pw, Y(h), FRAME, 0.7);
      for (const q of b.ds) line(doc, q.dir > 0 ? left + pw : right - pw, Y(q.y0), q.dir > 0 ? right - pw : left + pw, Y(q.y1), FRAME, 0.7);
      balloon(doc, part(/^Posts$/), x + 10, top + 8, left + pw / 2, top + 20);
      balloon(doc, part(/Horizontal braces/), x + 92, top + 14, (left + right) / 2, Y(b.hs[b.hs.length - 1]));
      if (b.ds.length) balloon(doc, part(/Diagonal braces/), x + 92, floor - 40, (left + right) / 2, Y((b.ds[0].y0 + b.ds[0].y1) / 2));
      balloon(doc, part(/Brace bolts|weld joints/), x + 10, floor - 28, left + pw, Y(b.hs[0]));
      dim(doc, left, floor + 8, right, floor + 8, `${inch(depth)} deep`);
      dim(doc, x + 14, top, x + 14, floor, `${inch(height)} frame`);
      return;
    }
    line(doc, x + 6, floor + 0.8, x + 95, floor + 0.8, INK, 0.7);
    for (const px of [left, right - pw]) rect(doc, px - 2, floor - 1.2, pw + 4, 2, STEEL);
    if (i === 1) {
      balloon(doc, part(/Base plates/), x + 10, floor - 18, left - 1, floor - 0.4);
      balloon(doc, part(/Anchor bolts/), x + 92, floor - 18, right + 1, floor - 0.4);
      balloon(doc, part(/Shims/), x + 92, floor - 36, right - pw / 2, floor);
      dim(doc, left + pw / 2, floor + 8, right - pw / 2, floor + 8, `${inch(d.beamLen)} between posts`);
      return;
    }
    const beamH = Math.max(1.6, d.beamH * k);
    levels.forEach((l: any, n: number) => {
      rect(doc, left + pw, Y(l.beamTop), right - left - 2 * pw, beamH, BEAM, rgb(PALETTE.beamEdge));
      for (const bx of [left, right - pw]) rect(doc, bx, Y(l.beamTop) - 0.6, pw, beamH + 2, BEAM, rgb(PALETTE.beamEdge));
      if (i === 2) {
        const mid = (left + right) / 2;
        line(doc, mid, Y(l.beamTop) - 9, mid, Y(l.beamTop) - 2, DIM, 0.5);
        doc.setFillColor(...DIM);
        doc.triangle(mid - 1.4, Y(l.beamTop) - 3.6, mid + 1.4, Y(l.beamTop) - 3.6, mid, Y(l.beamTop) - 0.6, "F");
        text(doc, `L${n + 1}  ${inch(l.beamTop)}`, right + 2, Y(l.beamTop) + 1.5, 8, { color: DIM });
      } else if (l.deck === "wire") line(doc, left + pw, Y(l.beamTop) - 1, right - pw, Y(l.beamTop) - 1, STEEL, 1.4);
    });
    if (!levels.length) return;
    const first = Y(levels[0].beamTop),
      last = Y(levels[levels.length - 1].beamTop);
    if (i === 2) {
      balloon(doc, part(/^Beams$/), x + 16, first + 14, left + (right - left) * 0.35, first + beamH / 2);
      balloon(doc, part(/Beam end connectors/), x + 10, last - 12, left + pw / 2, last + 0.6);
      dim(doc, left + pw, floor + 8, right - pw, floor + 8, `${inch(d.beamLen - d.sx)} clear opening`);
    } else {
      balloon(doc, part(/safety|lock pin|connection bolts/i), x + 10, first + 14, left + pw / 2, first + 1);
      balloon(doc, part(/Wire mesh|Safety bars/), x + 92, last - 12, (left + right) / 2, last - 1);
    }
  });
}

function details(doc: jsPDF, v: AssemblyInput) {
  const d = v.derived,
    S = v.config,
    br = d.bracket,
    pitch = POST_HOLES[S.slot] ?? 2;
  // Detail A: the face of the post with its holes, the connector on it and the start of the beam.
  text(doc, "Detail A - beam connector on the post (front view)", 20, 34, 11, { bold: true });
  const k = 190 / Math.max(br.height + 6, 14),
    px = 62,
    pw = Math.min(46, d.sx * k),
    top = 52,
    bk = top + br.over * k;
  rect(doc, px, top - 8, pw, br.height * k + 16, FRAME);
  doc.setFillColor(255, 255, 255);
  for (let y = 1; y < br.height + 8 / k; y += pitch) doc.roundedRect(px + pw / 2 - 1.6, top + y * k - 3, 3.2, 6, 1.4, 1.4, "F");
  rect(doc, px + pw, bk, 90, d.beamH * k, BEAM, rgb(PALETTE.beamEdge));
  rect(doc, px, top, pw, br.height * k, BEAM, rgb(PALETTE.beamEdge));
  for (const m of br.marks) {
    const cy = top + m.y * k;
    doc.setFillColor(...(["tab", "hole", "slot"].includes(m.type) ? INK : STEEL));
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.3);
    if (m.type === "tab") doc.triangle(px + pw / 2 - 2.4, cy - 2.6, px + pw / 2 + 2.4, cy - 2.6, px + pw / 2, cy + 3, "F");
    else doc.circle(px + pw / 2, cy, m.type === "bolt" ? 3 : 1.8, "FD");
  }
  dim(doc, px - 8, top, px - 8, top + br.height * k, `${inch(br.height)} connector`);
  dim(doc, px + pw + 70, bk, px + pw + 70, bk + d.beamH * k, `${inch(d.beamH)} beam`);
  const holes = br.marks.filter((m: any) => m.type === "tab" || m.type === "rivet" || m.type === "bolt");
  if (holes.length > 1) dim(doc, px + pw + 8, top + holes[0].y * k, px + pw + 8, top + holes[1].y * k, inch(holes[1].y - holes[0].y));
  const how =
    S.slot === "teardrop"
      ? "Set the rivets in the teardrop slots and drive the beam down until they seat. Fit the safety lock."
      : S.slot === "redirack"
        ? "Hook the punched tabs in the post holes and drive the beam down until they seat. Fit the safety lock."
        : "Face the two connector holes to the post holes and bolt them, nut and washer, then tighten.";
  text(doc, doc.splitTextToSize(`Post holes every ${inch(pitch)}. ${how}`, 170), 20, 262, 9);

  // Detail B: the base plate seen from above, with the post on it and its anchors.
  line(doc, 210, 23, 210, 276, PALE, 0.3);
  text(doc, "Detail B - base plate on the floor (top view)", 222, 34, 11, { bold: true });
  const p = plateDims(S, d),
    q = 130 / Math.max(p.x, p.z),
    cx = 312,
    cy = 140,
    w = p.x * q,
    h = p.z * q;
  rect(doc, cx - w / 2, cy - h / 2, w, h, [226, 230, 234]);
  rect(doc, cx - (d.sx * q) / 2, cy - (d.sz * q) / 2, d.sx * q, d.sz * q, FRAME);
  const inset = 1 * q;
  const bolts =
    p.n === 2
      ? [[cx, cy - h / 2 + inset * 1.4], [cx, cy + h / 2 - inset * 1.4]]
      : [-1, 1].flatMap((a) => [-1, 1].map((b) => [cx + a * (w / 2 - inset), cy + b * (h / 2 - inset)]));
  for (const [x, y] of bolts) {
    doc.setFillColor(...STEEL);
    doc.circle(x, y, 4, "FD");
    doc.setFillColor(...INK);
    doc.circle(x, y, 1.8, "F");
  }
  dim(doc, cx - w / 2, cy + h / 2 + 12, cx + w / 2, cy + h / 2 + 12, inch(p.x));
  dim(doc, cx - w / 2 - 10, cy - h / 2, cx - w / 2 - 10, cy + h / 2, inch(p.z));
  text(doc, [`Plate: ${inch(p.x)} x ${inch(p.z)} x ${inch(p.t)}`, `${p.n} anchors per plate: ${d.anchor.l}, embedment ${d.anchor.emb}`, "Shim under the plate until the post is plumb, then tighten the anchors."], 222, 250, 9);
}

/** The numbered parts list; the numbers are the ones of the balloons on the steps. */
function partsList(doc: jsPDF, v: AssemblyInput, info: string) {
  const d = v.derived;
  const load = (d.levelLoads ?? []).find((l: any) => l);
  const facts = [
    ["Frame", `${inch(Math.max(...d.frameHeights))} high x ${inch(d.Dp)} deep`],
    ["Beam", `${inch(d.beamLen)} long, ${inch(d.beamH)} face`],
    ["Post section", `${inch(d.sx)} x ${inch(d.sz)}`],
    ["Pallet", load ? `${inch(load.palletLength)} x ${inch(load.palletDepth)} x ${inch(load.palletH)}` : "-"],
    ["Bays", String(v.config.bays)],
  ];
  sheet(doc, "Parts list", info);
  facts.forEach(([name, value], i) => {
    text(doc, name, 14 + i * 80, 31, 8, { color: DIM });
    text(doc, value, 14 + i * 80, 37, 10, { bold: true });
  });
  let y = 0;
  const head = (at: number) => {
    line(doc, 8, at - 5, W - 8, at - 5, INK, 0.4);
    for (const [label, x] of [["No.", 14], ["Part", 28], ["Qty", 140], ["Description", 156]] as const) text(doc, label, x, at, 9, { bold: true });
    y = at + 7;
  };
  head(48);
  v.bom.forEach((row, i) => {
    const what = doc.splitTextToSize(row.spec, W - 170) as string[],
      name = doc.splitTextToSize(row.kind ? `${row.item} (${kindLabel(row).toLowerCase()})` : row.item, 103) as string[],
      tall = Math.max(what.length, name.length) * 4 + 3;
    if (y + tall > H - 18) {
      doc.addPage("a3", "landscape");
      sheet(doc, "Parts list (continued)", info);
      head(34);
    }
    text(doc, String(i + 1), 14, y, 9, { bold: true });
    text(doc, name, row.kind ? 33 : 28, y, 9, row.kind ? { color: [90, 100, 112] } : {});
    text(doc, String(row.qty), 140, y, 9, { bold: true });
    text(doc, what, 156, y, 9);
    line(doc, 8, y + tall - 5, W - 8, y + tall - 5, PALE, 0.15);
    y += tall;
  });
}

export function buildAssemblyPdf(v: AssemblyInput): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3" });
  doc.setProperties({ title: "Assembly drawings", creator: "System Configurator" });
  const info = `${v.name}  -  ${new Date().toLocaleDateString("en-CA")}`;
  const part = (item: RegExp) => v.bom.findIndex((r) => item.test(r.item)) + 1;
  partsList(doc, v, info);
  doc.addPage("a3", "landscape");
  sheet(doc, "Assembly sequence", info);
  frameSteps(doc, v, part);
  doc.addPage("a3", "landscape");
  sheet(doc, "Connections", info);
  details(doc, v);
  const slug = v.name.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return { doc, filename: `assembly-${slug || "rack"}.pdf` };
}
