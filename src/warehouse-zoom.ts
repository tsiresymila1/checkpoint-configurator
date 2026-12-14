import { useEffect, useState, type RefObject } from "react";

export type Frame = { x: number; y: number; width: number; height: number };
const CLOSEST = 40;

/** Zoom and pan of a plan drawn in an SVG: the wheel zooms on the pointer, a drag on empty floor (or with the
 *  middle button) moves. `active` says the plan is on screen. */
export function usePlanZoom(whole: Frame, svg: RefObject<SVGSVGElement | null>, active: boolean) {
  const [view, setView] = useState<{ zoom: number; x: number; y: number } | null>(null);
  const zoom = view?.zoom ?? 1,
    centre = view ?? { x: whole.x + whole.width / 2, y: whole.y + whole.height / 2 },
    frame = { x: centre.x - whole.width / zoom / 2, y: centre.y - whole.height / zoom / 2, width: whole.width / zoom, height: whole.height / zoom };

  /** Zoom by a factor, keeping the given point of the plan where it is on the screen. */
  const zoomBy = (factor: number, at?: { x: number; y: number }) =>
    setView((now) => {
      const from = now ?? { zoom: 1, x: whole.x + whole.width / 2, y: whole.y + whole.height / 2 },
        next = Math.min(CLOSEST, Math.max(1, from.zoom * factor));
      if (next === 1) return null;
      const keep = at ?? from,
        share = from.zoom / next;
      return { zoom: next, x: keep.x + (from.x - keep.x) * share, y: keep.y + (from.y - keep.y) * share };
    });

  useEffect(() => {
    const el = svg.current;
    if (!active || !el) return;
    const point = (e: { clientX: number; clientY: number }) => {
      const matrix = el.getScreenCTM();
      return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : undefined;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.0015), point(e));
    };
    let held: { x: number; y: number } | null = null;
    const press = (e: PointerEvent) => {
      // The left button moves the plan only where nothing else is to be picked or drawn.
      const free = ["auto", "default", "grab-plan"].includes(getComputedStyle(e.target as Element).cursor);
      if (e.button === 1 || (e.button === 0 && free)) held = { x: e.clientX, y: e.clientY };
      if (e.button === 1) e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const matrix = el.getScreenCTM();
      if (!held || !matrix) return;
      const dx = (e.clientX - held.x) / matrix.a,
        dy = (e.clientY - held.y) / matrix.d;
      held = { x: e.clientX, y: e.clientY };
      setView((now) => (now ? { ...now, x: now.x - dx, y: now.y - dy } : now));
    };
    const release = () => { held = null; };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", press);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", press);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
    // The listeners read the frame of the moment through setView.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, whole.x, whole.y, whole.width, whole.height]);

  return { frame, zoom, zoomIn: () => zoomBy(1.5), zoomOut: () => zoomBy(1 / 1.5), fit: () => setView(null) };
}
