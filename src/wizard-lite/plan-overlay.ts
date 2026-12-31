import type { PlanFindings, PlanSpace } from "@/warehouse-ai";
import { partOf, type Underlay } from "@/warehouse-underlay";
import { spacesOf } from "./domain/plan";

type Box = NonNullable<PlanSpace["building"]>;
const EDGE = 46, MOST = 6;

/** The enlarged parts of the page to look at: each building with its surroundings, a long one in two or three. */
export function partsOf(found: PlanFindings, page: { px: number; py: number }): Box[] {
  const parts: Box[] = [];
  for (const s of spacesOf(found)) {
    if (s.kind === "unit" || !s.building) continue;
    const b = s.building, w = ((b.x1 - b.x0) * page.px) / 1000, h = ((b.y1 - b.y0) * page.py) / 1000,
      count = Math.min(3, Math.max(1, Math.round(Math.max(w, h) / Math.min(w, h) / 1.8))), tall = h > w,
      // Room for the docks and the texts around it.
      mx = (Math.min(w, h) * 0.3 * 1000) / page.px, my = (Math.min(w, h) * 0.3 * 1000) / page.py;
    for (let i = 0; i < count; i++) {
      const cut = (a: number, c: number) => [a + ((c - a) * i) / count, a + ((c - a) * (i + 1)) / count],
        [x0, x1] = tall ? [b.x0, b.x1] : cut(b.x0, b.x1), [y0, y1] = tall ? cut(b.y0, b.y1) : [b.y0, b.y1];
      parts.push({ x0: Math.max(0, x0 - mx), x1: Math.min(1000, x1 + mx), y0: Math.max(0, y0 - (tall ? my / 3 : my)), y1: Math.min(1000, y1 + (tall ? my / 3 : my)) });
    }
  }
  return parts.slice(0, MOST);
}

/** A part of the page with what was read drawn over it, and rulers in thousandths of the page. */
export async function drawnPart(u: Underlay, file: File | undefined, page: number, box: Box, found: PlanFindings): Promise<string> {
  const plan = await partOf(u, file, page, box), canvas = document.createElement("canvas");
  canvas.width = plan.width + EDGE;
  canvas.height = plan.height + EDGE;
  const c = canvas.getContext("2d")!, kx = plan.width / (box.x1 - box.x0), ky = plan.height / (box.y1 - box.y0),
    X = (x: number) => EDGE + (x - box.x0) * kx, Y = (y: number) => EDGE + (y - box.y0) * ky;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(plan, EDGE, EDGE);
  c.save();
  c.beginPath();
  c.rect(EDGE, EDGE, plan.width, plan.height);
  c.clip();
  const label = (text: string, x: number, y: number, color: string) => {
    c.font = "bold 17px sans-serif";
    const w = c.measureText(text).width;
    c.fillStyle = "#ffffffd9";
    c.fillRect(x - 3, y - 16, w + 6, 21);
    c.fillStyle = color;
    c.fillText(text, x, y);
  };
  const frame = (b: Box, color: string, width: number, dash: number[] = []) => { c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash); c.strokeRect(X(b.x0), Y(b.y0), (b.x1 - b.x0) * kx, (b.y1 - b.y0) * ky); c.setLineDash([]); };
  for (const s of spacesOf(found)) {
    if (!s.building) continue;
    const b = s.building;
    frame(b, "#d6008f", s.kind === "unit" ? 1.5 : 3);
    label(s.name || "?", Math.max(EDGE + 6, X((b.x0 + b.x1) / 2) - 60), Math.max(EDGE + 20, Y(b.y0) + 40), "#d6008f");
    for (const z of s.zones) { frame(z.box, "#0b63ce", 2.5); label(z.label.slice(0, 34) || z.kind, X(z.box.x0) + 3, Y(z.box.y1) + 18, "#0b63ce"); }
    for (const r of s.recesses ?? []) frame(r, "#e02020", 3.5, [10, 6]);
    for (const g of s.docks ?? []) {
      const color = g.kind === "dock" ? "#0a9a3d" : "#f07800", upright = g.side === "left" || g.side === "right",
        at = upright ? X(g.side === "left" ? b.x0 : b.x1) + (g.side === "left" ? -9 : 9) : Y(g.side === "top" ? b.y0 : b.y1) + (g.side === "top" ? -9 : 9),
        [from, to] = upright ? [Y(g.start), Y(g.end)] : [X(g.start), X(g.end)];
      c.strokeStyle = color;
      c.lineWidth = 6;
      c.beginPath();
      for (const [a, d] of upright ? [[at, from], [at, to]] : [[from, at], [to, at]]) c.lineTo(a, d);
      c.stroke();
      c.lineWidth = 3;
      for (const end of [from, to]) { c.beginPath(); if (upright) { c.moveTo(at - 14, end); c.lineTo(at + 14, end); } else { c.moveTo(end, at - 14); c.lineTo(end, at + 14); } c.stroke(); }
      const say = g.kind === "dock" ? `${g.doors} doors` : "drive-in";
      if (upright) label(say, g.side === "left" ? at - 100 : at + 18, (from + to) / 2, color); else label(say, (from + to) / 2, g.side === "top" ? at - 18 : at + 32, color);
    }
  }
  c.restore();
  // The rulers: a mark every 5 thousandths, a figure every 10 or 20.
  c.fillStyle = c.strokeStyle = "#111";
  c.lineWidth = 1;
  c.font = "14px sans-serif";
  for (const [lo, hi, k, across] of [[box.x0, box.x1, kx, true], [box.y0, box.y1, ky, false]] as const)
    for (let t = Math.ceil(lo / 5) * 5; t <= hi; t += 5) {
      const p = across ? X(t) : Y(t), major = t % (k * 10 < 34 ? 20 : 10) === 0, size = major ? 13 : 6;
      c.beginPath();
      if (across) { c.moveTo(p, EDGE - size); c.lineTo(p, EDGE); } else { c.moveTo(EDGE - size, p); c.lineTo(EDGE, p); }
      c.stroke();
      if (major) { if (across) c.fillText(String(t), p - 12, EDGE - 18); else c.fillText(String(t), 3, p + 5); }
    }
  return canvas.toDataURL("image/jpeg", 0.82);
}
