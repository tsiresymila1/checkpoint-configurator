/** The lines and texts of an AutoCAD drawing (DXF), flattened for a picture: blocks are expanded and
 *  everything is in the drawing's own units, y upwards. */
export type Drawing = {
  paths: [number, number][][];
  texts: { x: number; y: number; height: number; angle: number; value: string }[];
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Feet in one drawing unit, when the file says its unit. */
  feetPerUnit: number | null;
};

// $INSUNITS: inches, feet, millimetres, centimetres, metres.
const UNITS: Record<number, number> = { 1: 1 / 12, 2: 1, 4: 1 / 304.8, 5: 1 / 30.48, 6: 1 / 0.3048 };
const LIMIT = 200_000;
type Move = (x: number, y: number) => [number, number];

export function drawingOf(dxf: any): Drawing {
  const paths: Drawing["paths"] = [],
    texts: Drawing["texts"] = [],
    layers = dxf?.tables?.layer?.layers ?? {},
    blocks = dxf?.blocks ?? {};
  let count = 0;
  const arc = (move: Move, c: { x: number; y: number }, rx: number, from: number, to: number, ry = rx, turn = 0) => {
    const sweep = to > from ? to - from : to - from + Math.PI * 2,
      steps = Math.max(6, Math.ceil((sweep / (Math.PI * 2)) * 48));
    paths.push(
      Array.from({ length: steps + 1 }, (_, i) => {
        const a = from + (sweep * i) / steps,
          x = rx * Math.cos(a),
          y = ry * Math.sin(a);
        return move(c.x + x * Math.cos(turn) - y * Math.sin(turn), c.y + x * Math.sin(turn) + y * Math.cos(turn));
      }),
    );
  };
  const walk = (entities: any[], move: Move, scale: number, turned: number, depth: number) => {
    for (const e of entities ?? []) {
      if (++count > LIMIT) return;
      const layer = layers[e.layer];
      if (e.inPaperSpace || e.visible === false || layer?.frozen || layer?.visible === false) continue;
      if (e.vertices?.length > 1) {
        const path = e.vertices.map((v: any) => move(v.x, v.y));
        if (e.shape) path.push(path[0]);
        paths.push(path);
      } else if (e.type === "CIRCLE" && e.center) arc(move, e.center, e.radius, 0, Math.PI * 2);
      else if (e.type === "ARC" && e.center) arc(move, e.center, e.radius, e.startAngle, e.endAngle);
      else if (e.type === "ELLIPSE" && e.center && e.majorAxisEndPoint) {
        const r = Math.hypot(e.majorAxisEndPoint.x, e.majorAxisEndPoint.y);
        arc(move, e.center, r, e.startAngle ?? 0, e.endAngle ?? Math.PI * 2, r * e.axisRatio, Math.atan2(e.majorAxisEndPoint.y, e.majorAxisEndPoint.x));
      } else if (e.type === "SPLINE" && e.controlPoints?.length > 1) paths.push(e.controlPoints.map((v: any) => move(v.x, v.y)));
      else if ((e.type === "TEXT" || e.type === "MTEXT") && e.text) {
        const at = e.startPoint ?? e.position;
        if (!at) continue;
        const [x, y] = move(at.x, at.y);
        // MTEXT carries formatting codes: only the words are kept.
        const value = String(e.text).replace(/\\P/g, " ").replace(/\\[A-Za-z][^;\\]*;|[{}]/g, "").trim();
        if (value) texts.push({ x, y, height: (e.textHeight ?? e.height ?? 1) * scale, angle: turned + (e.rotation ?? 0), value });
      } else if (e.type === "DIMENSION" && blocks[e.block] && depth < 8) walk(blocks[e.block].entities, move, scale, turned, depth + 1);
      else if (e.type === "INSERT" && blocks[e.name] && e.position && depth < 8) {
        const base = blocks[e.name].position ?? { x: 0, y: 0 },
          sx = e.xScale ?? 1,
          sy = e.yScale ?? 1,
          a = ((e.rotation ?? 0) * Math.PI) / 180;
        walk(
          blocks[e.name].entities,
          (x, y) => {
            const lx = (x - base.x) * sx,
              ly = (y - base.y) * sy;
            return move(e.position.x + lx * Math.cos(a) - ly * Math.sin(a), e.position.y + lx * Math.sin(a) + ly * Math.cos(a));
          },
          scale * Math.abs(sx),
          turned + (e.rotation ?? 0),
          depth + 1,
        );
      }
    }
  };
  walk(dxf?.entities, (x, y) => [x, y], 1, 0, 0);
  const bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of [...paths.flat(), ...texts.map((t) => [t.x, t.y] as [number, number])]) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    bounds.x0 = Math.min(bounds.x0, x);
    bounds.y0 = Math.min(bounds.y0, y);
    bounds.x1 = Math.max(bounds.x1, x);
    bounds.y1 = Math.max(bounds.y1, y);
  }
  if (!(bounds.x1 > bounds.x0 && bounds.y1 > bounds.y0)) throw new Error("Nothing to draw in this file.");
  return { paths, texts, bounds, feetPerUnit: UNITS[dxf?.header?.$INSUNITS] ?? null };
}
