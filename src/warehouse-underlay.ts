import { useCallback, useEffect, useState } from "react";
import { drawingOf, type Drawing } from "./warehouse-dxf.ts";

/** A plan of the client's building, drawn under the racking to trace over. It stays in this browser:
 *  it is not part of the study, so it never travels in a share link. */
export type Underlay = { src: string; name: string; px: number; py: number; width: number; x: number; z: number; opacity: number };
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
  return { ...picture(canvas), feet: d.feetPerUnit ? (canvas.width / k) * d.feetPerUnit : undefined, pages: 1 };
}

/** A page of a PDF, an AutoCAD DXF, or an image, as a picture of at most MAX_SIDE pixels. Everything happens in the browser. */
export async function readPlan(file: File, page = 1): Promise<{ src: string; px: number; py: number; pages: number; feet?: number }> {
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
        viewport = sheet.getViewport({ scale: MAX_SIDE / Math.max(base.width, base.height) }),
        { canvas, context } = canvasOf(viewport.width, viewport.height);
      await sheet.render({ canvas, canvasContext: context, viewport }).promise;
      return { ...picture(canvas), pages: doc.numPages };
    } finally {
      await task.destroy();
    }
  }
  const bitmap = await createImageBitmap(file),
    k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height)),
    { canvas, context } = canvasOf(bitmap.width * k, bitmap.height * k);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { ...picture(canvas), pages: 1 };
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
