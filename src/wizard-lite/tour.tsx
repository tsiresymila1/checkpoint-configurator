import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { ALL } from "./tour-stops";

/** One thing pointed at. `target` is a selector; a stop whose target is not on the screen is passed over. */
export type Stop = { target: string; title: string; text: string };
type Rect = { left: number; top: number; width: number; height: number };

const key = (user: string) => `wizard-lite.tour.${user}`;
const seenBy = (user: string): string[] => { try { const v = JSON.parse(localStorage.getItem(key(user)) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };

/** What this account has already been shown, on this browser. */
export function useSeen() {
  const user = useAuth().user?.id ?? "";
  const [seen, setSeen] = useState(() => seenBy(user));
  const keep = (next: string[]) => { setSeen(next); try { localStorage.setItem(key(user), JSON.stringify(next)); } catch { /* Shown again next time. */ } };
  return { has: (id: string) => seen.includes(id), add: (id: string) => { const now = seenBy(user); if (!now.includes(id)) keep([...now, id]); }, clear: () => keep([]), /** No bubble any more, on any screen. */ skipAll: () => keep(ALL) };
}

const find = (target: string) => [...document.querySelectorAll<HTMLElement>(target)].find((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
const GAP = 12, EDGE = 10;

/** Where the bubble goes: on the side of its target with room for it, never out of the window. */
function placeOf(t: Rect, w: number, h: number) {
  const W = innerWidth, H = innerHeight, fit = (n: number, size: number, most: number) => Math.min(most - size - EDGE, Math.max(EDGE, n)),
    middleY = fit(t.top + t.height / 2 - h / 2, h, H), middleX = fit(t.left + t.width / 2 - w / 2, w, W);
  if (W - t.left - t.width >= w + GAP + EDGE) return { left: t.left + t.width + GAP, top: middleY };
  if (t.left >= w + GAP + EDGE) return { left: t.left - w - GAP, top: middleY };
  if (H - t.top - t.height >= h + GAP + EDGE) return { left: middleX, top: t.top + t.height + GAP };
  if (t.top >= h + GAP + EDGE) return { left: middleX, top: t.top - h - GAP };
  // A target as large as the window: over it.
  return { left: middleX, top: fit(t.top + t.height - h - GAP, h, H) };
}

/** Bubbles that show the screen, one after the other. Nothing is blocked: the screen can be used at any moment. */
export default function Tour({ stops, onEnd, onSkipAll }: { stops: Stop[]; onEnd: () => void; onSkipAll: () => void }) {
  const [at, setAt] = useState(0), [rect, setRect] = useState<Rect>(), [place, setPlace] = useState<{ left: number; top: number }>();
  const bubble = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null), missing = useRef(0), way = useRef(1);
  const stop = stops[at], last = at === stops.length - 1;
  const go = useCallback((by: number) => {
    way.current = by;
    missing.current = 0;
    setRect(undefined);
    setAt((i) => { const n = i + by; if (n >= stops.length) queueMicrotask(onEnd); return Math.min(stops.length - 1, Math.max(0, n)); });
  }, [stops.length, onEnd]);
  // The target is followed: the screen lives under the bubble.
  useEffect(() => {
    const look = () => {
      const element = find(stop.target);
      if (!element) {
        setRect(undefined);
        // It may only be late; then the stop is passed over.
        if (++missing.current > 12) go(at === 0 ? 1 : way.current);
        return;
      }
      missing.current = 0;
      const b = element.getBoundingClientRect();
      setRect((r) => (r && r.left === b.left && r.top === b.top && r.width === b.width && r.height === b.height ? r : { left: b.left, top: b.top, width: b.width, height: b.height }));
    };
    find(stop.target)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    look();
    const timer = setInterval(look, 150);
    addEventListener("resize", look);
    return () => { clearInterval(timer); removeEventListener("resize", look); };
  }, [stop, at, go]);
  useLayoutEffect(() => { const b = bubble.current; if (rect && b) setPlace(placeOf(rect, b.offsetWidth, b.offsetHeight)); }, [rect, at]);
  useEffect(() => { if (rect) next.current?.focus({ preventScroll: true }); }, [!!rect, at]);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onEnd(); }
      // The arrows walk in the 3D view and move in a field: they turn the pages only from the bubble.
      else if (bubble.current?.contains(document.activeElement)) { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft" && at) go(-1); }
    };
    addEventListener("keydown", press, true);
    return () => removeEventListener("keydown", press, true);
  }, [go, at, onEnd]);
  if (!rect) return null;
  return createPortal(
    <div className="wl-tour">
      <div className="wl-tour-ring" style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} />
      <div ref={bubble} className="wl-tour-bubble" role="dialog" aria-labelledby="wl-tour-title" aria-describedby="wl-tour-text" style={place ?? { left: 0, top: 0, visibility: "hidden" }}>
        <button type="button" className="wl-tour-close" aria-label="Close the tour" onClick={onEnd}><X size={14} /></button>
        <h2 id="wl-tour-title">{stop.title}</h2>
        <p id="wl-tour-text">{stop.text}</p>
        <div>
          {stops.length > 1 && <span>{at + 1} of {stops.length}</span>}
          <Button size="sm" variant="ghost" onClick={onSkipAll}>Skip all</Button>
          {at > 0 && <Button size="sm" variant="ghost" onClick={() => go(-1)}>Back</Button>}
          <Button ref={next} size="sm" onClick={() => go(1)}>{last ? (stops.length > 1 ? "Start" : "Got it") : "Next"}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
