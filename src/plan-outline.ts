import { hundredth, type PlanFindings, type Side } from "./warehouse-ai.ts";
import { fitBays } from "./warehouse-study.ts";

/** What the texts of a plan say about one outlined building, without any AI: they are exact and carry their places. */
type Box = { x0: number; y0: number; x1: number; y1: number };
type Text = { x: number; y: number; angle: number; value: string };
type Length = Text & { feet: number };

const FEET = /^(\d{1,4})\s*['’]\s*(?:-?\s*(\d{1,2})\s*(?:["”]|'')?)?$/,
  METRES = /^(\d{1,3}(?:[.,]\d{1,3})?)\s*m$/i;

const textsOf = (words: string): Text[] =>
  words.split("\n").flatMap((line) => {
    const m = /^(-?\d+),(-?\d+),(-?\d+) (.*)$/.exec(line);
    return m ? [{ x: +m[1], y: +m[2], angle: +m[3], value: m[4].trim() }] : [];
  });
const level = (t: Text) => Math.abs(t.angle) <= 5;
const upright = (t: Text) => Math.abs(Math.abs(t.angle) - 90) <= 5;

/** The lengths written on the page: in feet, or in metres when it has no feet. */
function lengthsOf(texts: Text[]): Length[] {
  const feet = texts.flatMap((t) => { const m = FEET.exec(t.value); return m ? [{ ...t, feet: Number(m[1]) + Number(m[2] ?? 0) / 12 }] : []; });
  if (feet.length > 1) return feet;
  return texts.flatMap((t) => { const m = METRES.exec(t.value); return m ? [{ ...t, feet: Number(m[1].replace(",", ".")) * 3.28084 }] : []; });
}

/** The chain of dimensions, on one line, that fills a side. */
function chain(list: Length[], line: (t: Length) => number, along: (t: Length) => number, size: number): number[] {
  let best: number[] = [];
  for (const start of list) {
    const bays = list.filter((t) => Math.abs(line(t) - line(start)) <= 2).sort((a, b) => along(a) - along(b)).map((t) => hundredth(t.feet));
    if (bays.length > 1 && bays.length > best.length && fitBays(bays, size)) best = bays;
  }
  return best;
}

export function readOutline(words: string, box: Box, picture: { px: number; py: number }): PlanFindings {
  const texts = textsOf(words), lengths = lengthsOf(texts),
    acrossX = (t: Text) => t.x >= box.x0 && t.x <= box.x1, acrossY = (t: Text) => t.y >= box.y0 && t.y <= box.y1,
    // A dimension can stand outside the walls it measures; one for several units is in one of them only.
    levels = lengths.filter((t) => level(t) && acrossX(t)), uprights = lengths.filter((t) => upright(t) && acrossY(t)),
    drawn = ((box.x1 - box.x0) * picture.px) / ((box.y1 - box.y0) * picture.py);
  // The two sizes have the proportions of the outline: the largest pair that has them.
  const pair = (across: Length[], down: Length[]) => {
    let best: { width: number; length: number } | undefined;
    for (const w of across) for (const l of down)
      if (w.feet >= 50 && l.feet >= 50 && Math.abs(Math.log(w.feet / l.feet / drawn)) < 0.03 && w.feet * l.feet > (best ? best.width * best.length : 0)) best = { width: hundredth(w.feet), length: hundredth(l.feet) };
    return best;
  };
  // The dimensions beside this building first: those of its neighbour have the same height on the page.
  const nearX = (box.x1 - box.x0) * 0.2, nearY = (box.y1 - box.y0) * 0.2,
    levelsBy = levels.filter((t) => t.y >= box.y0 - nearY && t.y <= box.y1 + nearY), uprightsBy = uprights.filter((t) => t.x >= box.x0 - nearX && t.x <= box.x1 + nearX),
    sizes = pair(levelsBy, uprightsBy) ?? pair(levels, uprightsBy) ?? pair(levelsBy, uprights),
    width = sizes?.width ?? null, length = sizes?.length ?? null;
  const inside = texts.filter((t) => acrossX(t) && acrossY(t)),
    area = width && length ? width * length : 0,
    areas = inside.flatMap((t) => { const m = /(\d[\d\s,.]*)\s*(?:pi²|pi2|sq\.?\s?ft|sf|ft²)/i.exec(t.value); return m ? [{ ...t, sqft: Number(m[1].replace(/[\s,]/g, "")) }] : []; })
      .filter((t) => area && Math.abs(t.sqft / area - 1) < 0.05).sort((a, b) => Math.abs(a.sqft - area) - Math.abs(b.sqft - area)),
    // The name beside that area: the name of a unit is also inside its building.
    names = inside.filter((t) => /^(b[âa]timent|building|local|unit|suite)\s+\S{1,4}$/i.test(t.value)),
    away = (t: Text) => Math.hypot(t.x - (areas[0]?.x ?? 0), t.y - (areas[0]?.y ?? 0));
  const first = (near: number[], all: () => number[]) => (near.length ? near : all()),
    bx = width ? first(chain(levels.filter(acrossY), (t) => t.y, (t) => t.x, width), () => chain(levels, (t) => t.y, (t) => t.x, width!)) : [],
    byY = length ? first(chain(uprights.filter(acrossX), (t) => t.x, (t) => t.y, length), () => chain(uprights, (t) => t.x, (t) => t.y, length!)) : [];
  // Dock doors: said along a wall, just outside it.
  const doors: Record<Side, number> = { left: 0, right: 0, top: 0, bottom: 0 }, reachX = 45, reachY = (reachX * picture.px) / picture.py;
  for (const t of texts) {
    const m = /^(\d{1,3})\s+(?:portes? de quai|quais?\b|(?:loading |truck )?dock doors?|truck doors?|docks?\b)/i.exec(t.value);
    if (!m) continue;
    const n = Number(m[1]);
    if (upright(t) && acrossY(t)) { if (t.x < box.x0 && box.x0 - t.x <= reachX) doors.left += n; else if (t.x > box.x1 && t.x - box.x1 <= reachX) doors.right += n; }
    else if (level(t) && acrossX(t)) { if (t.y < box.y0 && box.y0 - t.y <= reachY) doors.top += n; else if (t.y > box.y1 && t.y - box.y1 <= reachY) doors.bottom += n; }
  }
  const [side, most] = (Object.entries(doors) as [Side, number][]).reduce((a, c) => (c[1] > a[1] ? c : a)),
    total = Object.values(doors).reduce((n, v) => n + v, 0);
  const said = inside.find((t) => /hauteur libre|clear height|hauteur d[ée]gag|\bclr\b/i.test(t.value)),
    // Written after the words, or on the line under them.
    clear = said && [said.value.replace(/^\D*/, ""), ...inside.filter((t) => t !== said && Math.hypot(t.x - said.x, t.y - said.y) < 15).map((t) => t.value)]
      .map((v) => { const f = FEET.exec(v), m = METRES.exec(v); return f ? Number(f[1]) + Number(f[2] ?? 0) / 12 : m ? Number(m[1].replace(",", ".")) * 3.28084 : 0; }).find((n) => n >= 10 && n <= 80);
  const usual = (bays: number[], size: number | null) => (bays.length && size ? hundredth(fitBays(bays, size)!.usual) : null);
  return {
    name: (areas.length ? names.sort((a, b) => away(a) - away(b)) : names)[0]?.value ?? "",
    kind: "building", building: box, width_ft: width, length_ft: length, area_sqft: areas[0]?.sqft ?? null,
    clear_height_ft: clear ? hundredth(clear) : null,
    column_spacing_x_ft: usual(bx, width), column_spacing_y_ft: usual(byY, length), bays_x_ft: bx, bays_y_ft: byY,
    dock_side: most ? side : null, dock_doors: total || null, drive_in_doors: null,
    zones: [], evidence: [], questions: [],
  };
}

/** The building inside a rectangle drawn around it by hand: of the lines that can be its walls, those whose proportions and
 *  area are the ones written on the plan. Without such texts, the lines the closest to the rectangle. */
export function findBuilding(words: string, drawn: Box, lines: Record<keyof Box, number[]>, picture: { px: number; py: number }): PlanFindings {
  const near = (side: keyof Box) => [...lines[side]].sort((a, b) => Math.abs(a - drawn[side]) - Math.abs(b - drawn[side]))[0] ?? drawn[side],
    own = (side: keyof Box) => (lines[side].length ? lines[side] : [drawn[side]]);
  let best: { found: PlanFindings; score: number } | undefined;
  for (const x0 of own("x0")) for (const x1 of own("x1")) for (const y0 of own("y0")) for (const y1 of own("y1")) {
    if (x1 - x0 < 5 || y1 - y0 < 5) continue;
    const box = { x0, y0, x1, y1 }, found = readOutline(words, box, picture);
    if (!found.width_ft || !found.length_ft) continue;
    const shape = Math.abs(Math.log(found.width_ft / found.length_ft / (((x1 - x0) * picture.px) / ((y1 - y0) * picture.py)))),
      area = found.area_sqft ? Math.abs(found.width_ft * found.length_ft / found.area_sqft - 1) : 0.05,
      moved = (Math.abs(x0 - drawn.x0) + Math.abs(x1 - drawn.x1)) / (x1 - x0) + (Math.abs(y0 - drawn.y0) + Math.abs(y1 - drawn.y1)) / (y1 - y0),
      score = shape + area + moved * 0.1;
    if (!best || score < best.score) best = { found, score };
  }
  return best?.found ?? readOutline(words, { x0: near("x0"), y0: near("y0"), x1: near("x1"), y1: near("y1") }, picture);
}
