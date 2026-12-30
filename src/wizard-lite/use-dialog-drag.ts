import { useRef, type PointerEvent } from "react";

type Point = { x: number; y: number };

/** Move the window on the compositor; publish its position only when released. */
export function useDialogDrag(onFinish: (point: Point) => void) {
  const drag = useRef<{ element: HTMLElement; startX: number; startY: number; left: number; top: number; width: number; height: number; next: Point; frame: number } | null>(null);
  function down(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const element = e.currentTarget.parentElement!;
    const box = element.getBoundingClientRect();
    element.dataset.dragging = "true";
    Object.assign(element.style, { left: box.left + "px", top: box.top + "px", right: "auto", bottom: "auto", translate: "none", transform: "none" });
    drag.current = { element, startX: e.clientX, startY: e.clientY, left: box.left, top: box.top, width: box.width, height: box.height, next: { x: box.left, y: box.top }, frame: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d) return;
    d.next = { x: Math.max(0, Math.min(window.innerWidth - d.width, d.left + e.clientX - d.startX)), y: Math.max(0, Math.min(window.innerHeight - d.height, d.top + e.clientY - d.startY)) };
    if (!d.frame) d.frame = requestAnimationFrame(() => {
      d.element.style.transform = "translate3d(" + (d.next.x - d.left) + "px," + (d.next.y - d.top) + "px,0)";
      d.frame = 0;
    });
  }
  function end() {
    const d = drag.current;
    if (!d) return;
    if (d.frame) cancelAnimationFrame(d.frame);
    Object.assign(d.element.style, { left: d.next.x + "px", top: d.next.y + "px", transform: "none" });
    // Kept on the window: without it the opening animation would start again, from the first place.
    d.element.dataset.dragging = "false";
    drag.current = null;
    onFinish(d.next);
  }
  return { onPointerDown: down, onPointerMove: move, onPointerUp: end, onLostPointerCapture: end };
}