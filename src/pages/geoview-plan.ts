import { useCallback, useMemo, useState } from "react";
import type { Start, Stop } from "./geoview-geo";

// The route service takes 25 points: the start and up to 24 stops.
export const MAX_STOPS = 24;

/** The route being planned: an optional start and the stops, shared by the map tools and the record panel. */
export function useRoutePlan() {
  const [stops, setStops] = useState<Stop[]>([]),
    [start, setStart] = useState<Start | null>(null),
    [roundtrip, setRoundtrip] = useState(false),
    [optimize, setOptimize] = useState(true);
  const add = useCallback((items: Stop[]) => {
    setStops((now) => {
      const known = new Set(now.map((s) => s.key));
      const fresh = items.filter(
        (s, i) => !known.has(s.key) && items.findIndex((o) => o.key === s.key) === i,
      );
      return [...now, ...fresh].slice(0, MAX_STOPS);
    });
  }, []);
  const remove = useCallback(
    (key: string) => setStops((now) => now.filter((s) => s.key !== key)),
    [],
  );
  const move = useCallback((key: string, by: -1 | 1) => {
    setStops((now) => {
      const i = now.findIndex((s) => s.key === key),
        j = i + by;
      if (i < 0 || j < 0 || j >= now.length) return now;
      const next = [...now];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }, []);
  return useMemo(
    () => ({
      stops,
      start,
      roundtrip,
      optimize,
      add,
      remove,
      move,
      setStops,
      setStart,
      setRoundtrip,
      setOptimize,
      clear: () => setStops([]),
    }),
    [stops, start, roundtrip, optimize, add, remove, move],
  );
}
export type RoutePlan = ReturnType<typeof useRoutePlan>;
