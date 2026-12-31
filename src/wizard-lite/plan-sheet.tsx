import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { PlanSpace } from "@/warehouse-ai";
import { spacesOf } from "./domain/plan";
import type { PlanImportState } from "./use-plan-import";

type Box = NonNullable<PlanSpace["building"]>;
const size = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);

/** The page of a plan before the building is known: alone, to draw a rectangle around the building, or to pick one of those
 *  that were read. */
export default function PlanSheet({ plan: p }: { plan: PlanImportState }) {
  const u = p.page!, spaces = p.plan ? spacesOf(p.plan.found) : [], pick = p.plan?.chosen ?? -1, reading = p.busy === "ai";
  const svg = useRef<SVGSVGElement>(null),
    from = useRef<{ x: number; y: number } | null>(null);
  const [drawn, setDrawn] = useState<Box | null>(null),
    [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const at = (e: { clientX: number; clientY: number }) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x: Math.min(1000, Math.max(0, (p.x / u.px) * 1000)), y: Math.min(1000, Math.max(0, (p.y / u.py) * 1000)) };
  };
  const box = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });
  // React listens to the wheel without the right to stop the page.
  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = at(e);
      setView((v) => {
        const zoom = Math.min(8, Math.max(1, v.zoom * Math.exp(-e.deltaY * 0.003))), k = v.zoom / zoom, X = (p.x / 1000) * u.px, Y = (p.y / 1000) * u.py,
          keep = (n: number, full: number) => Math.min(full - full / zoom, Math.max(0, n));
        return { zoom, x: keep(X - (X - v.x) * k, u.px), y: keep(Y - (Y - v.y) * k, u.py) };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [u.px, u.py]);
  const up = (e: PointerEvent) => {
    const a = from.current, b = a && at(e);
    from.current = null;
    setDrawn(null);
    if (!a || !b) return;
    const made = box(a, b);
    if (made.x1 - made.x0 >= 10 && made.y1 - made.y0 >= 10) return void p.outline(made);
    // A click: the smallest space it is in.
    const hit = spaces.map((s, i) => ({ s, i })).filter(({ s }) => s.building && b.x >= s.building.x0 && b.x <= s.building.x1 && b.y >= s.building.y0 && b.y <= s.building.y1).sort((x, y) => size(x.s.building!) - size(y.s.building!))[0];
    if (hit) void p.draw(p.plan!.found, hit.i);
  };
  const rect = (b: Box) => ({ x: (b.x0 / 1000) * u.px, y: (b.y0 / 1000) * u.py, width: ((b.x1 - b.x0) / 1000) * u.px, height: ((b.y1 - b.y0) / 1000) * u.py });
  const chosen = spaces[pick]?.building;
  return (
    <div className="wl-sheet" data-reading={reading}>
      <svg ref={svg} viewBox={`${view.x} ${view.y} ${u.px / view.zoom} ${u.py / view.zoom}`} role="img" aria-label={`Plan ${u.name}: drag a rectangle around the building`}
        onPointerDown={(e) => { if (e.button || p.busy) return; from.current = at(e); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (from.current) setDrawn(box(from.current, at(e))); }}
        onPointerUp={up} onPointerCancel={() => { from.current = null; setDrawn(null); }}>
        <image href={u.src} width={u.px} height={u.py} />
        {!drawn && spaces.map((s, i) => s.building && i !== pick && <rect key={i} className="wl-sheet-space" {...rect(s.building)} />)}
        {!drawn && chosen && <rect className="wl-sheet-chosen" {...rect(chosen)} />}
        {drawn && <rect className="wl-sheet-chosen" {...rect(drawn)} />}
      </svg>
      <p className="wl-hint">{reading ? "The AI is reading this page. The building is drawn when it is done." : spaces.length > 1 ? "Click a building or a unit to draw it, or drag a rectangle around another one. Scroll to zoom." : "Drag a rectangle around the building. Scroll to zoom."}</p>
    </div>
  );
}
