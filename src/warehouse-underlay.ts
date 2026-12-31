import { useCallback, useEffect, useState } from "react";
import { drawingOf, type Drawing } from "./warehouse-dxf.ts";

/** `words` are the texts of the page with their places, for the AI: exact, where the picture is only read.
 *  A plan of the client's building, drawn under the racking to trace over. It stays in this browser:
 *  it is not part of the study, so it never travels in a share link. */
export type Underlay = { src: string; name: string; px: number; py: number; width: number; x: number; z: number; opacity: number; words?: string; };
export const underlayLength = (u: Underlay) => (u.width * u.py) / u.px;

export const UNDERLAY_KEY = "warehouse-wizard-lite-plan";
const MAX_SIDE = 2200;

/** The scale from two points picked on the plan and the real distance between them. The first point stays where it is. */
export function calibrate(u: Underlay, a: { x: number; z: number }, b: { x: number; z: number }, feet: number): Underlay {
  const drawn = Math.hypot(b.x - a.x, b.z - a.z);
  if (!(drawn > 0) || !(feet > 0) || !Number.isFinite(feet)) return u;
  const k = feet / drawn;
  return { ...u, width: u.width * k, x: a.x + (u.x - a.x) * k, z: a.z + (u.z - a.z) * k };
}

const MAX_WORDS = 60_000;
/** One text a line, `x,y,angle text`, in thousandths of the picture and degrees clockwise. */
export const wordLines = (texts: { x: number; y: number; angle: number; value: string }[]) => {
  const lines: string[] = [];
  let size = 0;
  for (const t of texts) {
    const value = t.value.replace(/\s+/g, " ").trim(),
      line = `${Math.round(t.x)},${Math.round(t.y)},${Math.round(t.angle)} ${value}`;
    if (!value) continue;
    if ((size += line.length + 1) > MAX_WORDS) break;
    lines.push(line);
  }
  return lines.join("\n");
};

type Box = { x0: number; y0: number; x1: number; y1: number };
/** How far (thousandths of the picture) a wall is looked for around the place the AI gave. */
const REACH = 10;

/** The outline moved onto the walls as drawn: each side goes to the darkest line along it. `dark` says how dark a pixel
 *  is, from 0 to 1. A side with no clear line near it stays where it was. */
export function snapBox(box: Box, width: number, height: number, dark: (x: number, y: number) => number): Box {
  const side = (at: number, from: number, to: number, size: number, other: number, pixel: (along: number, over: number) => number) => {
    const middle = Math.round((at / 1000) * size), reach = Math.round((REACH / 1000) * size),
      // The corners are left out: the lines that cross there are of the other sides.
      start = Math.round(((from + (to - from) * 0.05) / 1000) * other), end = Math.round(((to - (to - from) * 0.05) / 1000) * other);
    let best = middle, most = 0;
    for (let n = Math.max(1, middle - reach); n <= Math.min(size - 2, middle + reach); n++) {
      let sum = 0;
      // Three pixels wide: a wall is thicker than a dimension line.
      for (let i = start; i < end; i++) sum += pixel(n - 1, i) + pixel(n, i) + pixel(n + 1, i);
      const share = sum / (3 * Math.max(1, end - start));
      if (share > most) { most = share; best = n; }
    }
    return most >= 0.35 ? ((best + 0.5) / size) * 1000 : at;
  };
  const across = (n: number, i: number) => dark(n, i), down = (n: number, i: number) => dark(i, n);
  return {
    x0: side(box.x0, box.y0, box.y1, width, height, across),
    x1: side(box.x1, box.y0, box.y1, width, height, across),
    y0: side(box.y0, box.x0, box.x1, height, width, down),
    y1: side(box.y1, box.x0, box.x1, height, width, down),
  };
}

/** The lines that can be a wall on each side of a rectangle drawn around a building: a little outside it, or inside up to an
 *  eighth of its size. A line is darker than what is on its two sides, which a dark photograph is not. */
export function wallLines(box: Box, width: number, height: number, dark: (x: number, y: number) => number): Record<keyof Box, number[]> {
  const side = (at: number, inward: 1 | -1, from: number, to: number, size: number, other: number, pixel: (over: number, along: number) => number) => {
    const reach = Math.round(size * 0.015), px = Math.round((at / 1000) * size),
      start = Math.round(((from + (to - from) * 0.2) / 1000) * other), end = Math.round(((to - (to - from) * 0.2) / 1000) * other), step = Math.max(1, Math.floor((end - start) / 300)),
      deep = Math.round(((inward > 0 ? box[size === width ? "x1" : "y1"] - at : at - box[size === width ? "x0" : "y0"]) / 1000) * size * 0.125),
      low = Math.max(6, inward > 0 ? px - reach : px - deep), high = Math.min(size - 7, inward > 0 ? px + deep : px + reach);
    const share = (n: number) => { let sum = 0, count = 0; for (let i = start; i < end; i += step) { sum += pixel(n, i); count++; } return sum / Math.max(1, count); };
    const values = Array.from({ length: Math.max(0, high - low + 11) }, (_, i) => share(low - 5 + i)),
      lines: { at: number; sharp: number }[] = [];
    for (let n = low; n <= high; n++) {
      const i = n - low + 5, sharp = values[i] - (values[i - 5] + values[i + 5]) / 2;
      if (sharp > 0.15 && values[i] >= values[i - 1] && values[i] >= values[i + 1]) lines.push({ at: ((n + 0.5) / size) * 1000, sharp });
    }
    return lines.sort((a, b) => b.sharp - a.sharp).slice(0, 6).map((l) => l.at);
  };
  const across = (n: number, i: number) => dark(n, i), down = (n: number, i: number) => dark(i, n);
  return {
    x0: side(box.x0, 1, box.y0, box.y1, width, height, across), x1: side(box.x1, -1, box.y0, box.y1, width, height, across),
    y0: side(box.y0, 1, box.x0, box.x1, height, width, down), y1: side(box.y1, -1, box.x0, box.x1, height, width, down),
  };
}

/** How dark each pixel of the page is, from 0 to 1. */
export async function darkness(u: Underlay) {
  const image = new Image();
  image.src = u.src;
  await image.decode();
  const { context } = canvasOf(u.px, u.py);
  context.drawImage(image, 0, 0, u.px, u.py);
  const { data } = context.getImageData(0, 0, u.px, u.py);
  return (x: number, y: number) => {
    const i = (y * u.px + x) * 4;
    return 1 - Math.max(data[i], data[i + 1], data[i + 2]) / 255;
  };
}

/** The outline read by the AI, on the walls of the plan. */
export const onWalls = async (u: Underlay, box: Box): Promise<Box> => snapBox(box, u.px, u.py, await darkness(u));

/** The same plan after quarter turns clockwise. */
export async function turnPlan(u: Underlay, turns: number): Promise<Underlay> {
  if (!turns) return u;
  const image = new Image();
  image.src = u.src;
  await image.decode();
  const across = turns % 2 === 1,
    { canvas, context } = canvasOf(across ? u.py : u.px, across ? u.px : u.py);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((turns * Math.PI) / 2);
  context.drawImage(image, -u.px / 2, -u.py / 2, u.px, u.py);
  return { ...u, ...picture(canvas) };
}

const picture = (canvas: HTMLCanvasElement) => ({ src: canvas.toDataURL("image/jpeg", 0.82), px: canvas.width, py: canvas.height });
const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
};

/** The drawing of a DXF file as dark lines on white; its width in feet when the file says its unit. */
function draw(d: Drawing) {
  const { x0, y0, x1, y1 } = d.bounds,
    margin = 20,
    k = (MAX_SIDE - 2 * margin) / Math.max(x1 - x0, y1 - y0),
    { canvas, context } = canvasOf((x1 - x0) * k + 2 * margin, (y1 - y0) * k + 2 * margin),
    at = (x: number, y: number) => [margin + (x - x0) * k, margin + (y1 - y) * k] as const;
  context.strokeStyle = context.fillStyle = "#1d2b33";
  context.lineWidth = 1.4;
  context.beginPath();
  for (const path of d.paths) path.forEach(([x, y], i) => (i ? context.lineTo(...at(x, y)) : context.moveTo(...at(x, y))));
  context.stroke();
  for (const t of d.texts) {
    context.save();
    context.translate(...at(t.x, t.y));
    context.rotate((-t.angle * Math.PI) / 180);
    context.font = `${Math.max(9, Math.min(80, t.height * k))}px sans-serif`;
    context.fillText(t.value, 0, 0);
    context.restore();
  }
  const words = wordLines(d.texts.map((t) => { const [x, y] = at(t.x, t.y); return { ...t, x: (x / canvas.width) * 1000, y: (y / canvas.height) * 1000, angle: -t.angle }; }));
  return { ...picture(canvas), words, feet: d.feetPerUnit ? (canvas.width / k) * d.feetPerUnit : undefined, pages: 1 };
}

/** The four quarters of a page, larger than on its picture, for the AI to read small things. */
function quarters(page: HTMLCanvasElement): string[] {
  const w = Math.floor(page.width / 2), h = Math.floor(page.height / 2);
  return [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => {
    const { canvas, context } = canvasOf(w, h);
    context.drawImage(page, x, y, w, h, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.8);
  });
}

/** A page of a PDF, an AutoCAD DXF, or an image, as a picture of at most MAX_SIDE pixels. Everything happens in the browser. */
export async function readPlan(file: File, page = 1): Promise<{ src: string; px: number; py: number; pages: number; feet?: number; words?: string; details?: string[] }> {
  if (/\.dwg$/i.test(file.name)) throw new Error("A DWG file cannot be read here. In AutoCAD, use Save As and choose DXF.");
  if (/\.dxf$/i.test(file.name)) {
    if (file.size > 40 * 1024 * 1024) throw new Error("This DXF is larger than 40 MB. Export only the floor plan.");
    const { default: DxfParser } = await import("dxf-parser");
    return draw(drawingOf(new DxfParser().parseSync(await file.text())));
  }
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const doc = await task.promise,
        sheet = await doc.getPage(Math.min(Math.max(1, page), doc.numPages)),
        base = sheet.getViewport({ scale: 1 }),
        viewport = sheet.getViewport({ scale: (2 * MAX_SIDE) / Math.max(base.width, base.height) }),
        large = canvasOf(viewport.width, viewport.height),
        { canvas, context } = canvasOf(viewport.width / 2, viewport.height / 2);
      await sheet.render({ canvas: large.canvas, canvasContext: large.context, viewport }).promise;
      context.imageSmoothingQuality = "high";
      context.drawImage(large.canvas, 0, 0, canvas.width, canvas.height);
      const { items } = await sheet.getTextContent(),
        words = wordLines(items.flatMap((item) => {
          if (!("str" in item)) return [];
          const [a, b, , , x, y] = pdfjs.Util.transform(viewport.transform, item.transform);
          return [{ x: (x / viewport.width) * 1000, y: (y / viewport.height) * 1000, angle: (Math.atan2(b, a) * 180) / Math.PI, value: item.str }];
        }));
      return { ...picture(canvas), words, details: quarters(large.canvas), pages: doc.numPages };
    } finally {
      await task.destroy();
    }
  }
  const bitmap = await createImageBitmap(file),
    k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height)),
    { canvas, context } = canvasOf(bitmap.width * k, bitmap.height * k);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // A scan larger than its picture has more to show.
  let details: string[] | undefined;
  if (k < 0.8) {
    const more = Math.min(1, (2 * MAX_SIDE) / Math.max(bitmap.width, bitmap.height)), large = canvasOf(bitmap.width * more, bitmap.height * more);
    large.context.drawImage(bitmap, 0, 0, large.canvas.width, large.canvas.height);
    details = quarters(large.canvas);
  }
  bitmap.close();
  return { ...picture(canvas), details, pages: 1 };
}

/** Enlarged part of a page, from the file when it is a PDF (its lines stay sharp), or else from its picture. */
export async function partOf(u: Underlay, file: File | undefined, page: number, box: { x0: number; y0: number; x1: number; y1: number }, most = 1900): Promise<HTMLCanvasElement> {
  const w = ((box.x1 - box.x0) / 1000) * u.px, h = ((box.y1 - box.y0) / 1000) * u.py, k = most / Math.max(w, h),
    { canvas, context } = canvasOf(w * k, h * k);
  if (file && (file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
    const pdfjs = await import("pdfjs-dist"), task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    pdfjs.GlobalWorkerOptions.workerSrc ||= (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    try {
      const sheet = await (await task.promise).getPage(page), base = sheet.getViewport({ scale: 1 }), scale = (u.px * k) / base.width,
        viewport = sheet.getViewport({ scale, offsetX: (-box.x0 / 1000) * base.width * scale, offsetY: (-box.y0 / 1000) * base.height * scale });
      await sheet.render({ canvas, canvasContext: context, viewport }).promise;
      return canvas;
    } finally {
      await task.destroy();
    }
  }
  const image = new Image();
  image.src = u.src;
  await image.decode();
  context.drawImage(image, (box.x0 / 1000) * u.px, (box.y0 / 1000) * u.py, w, h, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function useUnderlay(key = UNDERLAY_KEY) {
  const [underlay, setUnderlay] = useState<Underlay | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  });
  /** false: too large (or storage refused): the plan is shown but will be gone after a reload. */
  const [kept, setKept] = useState(true);
  useEffect(() => {
    try {
      if (underlay) localStorage.setItem(key, JSON.stringify(underlay));
      else localStorage.removeItem(key);
      setKept(true);
    } catch {
      setKept(false);
    }
  }, [underlay, key]);
  const patch = useCallback((change: Partial<Underlay>) => setUnderlay((u) => (u ? { ...u, ...change } : u)), []);
  return { underlay, setUnderlay, patch, kept };
}
