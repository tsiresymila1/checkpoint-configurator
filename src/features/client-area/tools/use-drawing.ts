import { useEffect, useRef, useState, type PointerEvent } from "react";

export const WIDTH = 900;
export const HEIGHT = 560;
const KEPT = 20; // how many strokes can be undone

/** Drawing with a finger or a mouse. `color` is null for the eraser. */
export function useDrawing(color: string | null) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [past, setPast] = useState<ImageData[]>([]);
  const context = () => canvas.current!.getContext("2d", { willReadFrequently: true })!;

  function whiten() {
    context().fillStyle = "#fff";
    context().fillRect(0, 0, WIDTH, HEIGHT);
  }
  useEffect(whiten, []);

  const remember = () => {
    const now = context().getImageData(0, 0, WIDTH, HEIGHT);
    setPast((images) => [...images.slice(1 - KEPT), now]);
  };
  function place(event: PointerEvent) {
    const box = canvas.current!.getBoundingClientRect();
    const scale = WIDTH / box.width;
    return [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale] as const;
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    remember();
    drawing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const pen = context();
    const [x, y] = place(event);
    pen.lineCap = pen.lineJoin = "round";
    pen.lineWidth = color ? 4 : 24;
    pen.strokeStyle = color ?? "#fff";
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + 0.01, y); // a simple tap leaves a dot
    pen.stroke();
  }
  function move(event: PointerEvent) {
    if (!drawing.current) return;
    context().lineTo(...place(event));
    context().stroke();
  }
  const stop = () => void (drawing.current = false);

  function undo() {
    context().putImageData(past.at(-1)!, 0, 0);
    setPast(past.slice(0, -1));
  }
  function clear() {
    remember();
    whiten();
  }
  const toFile = (name: string) =>
    new Promise<File>((resolve) => canvas.current!.toBlob((image) => resolve(new File([image!], name, { type: "image/png" }))));

  const events = { onPointerDown: start, onPointerMove: move, onPointerUp: stop, onPointerCancel: stop };
  return { canvas, events, undo, clear, toFile, empty: past.length === 0 };
}
