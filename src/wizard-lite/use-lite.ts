import { useCallback, useRef, useState } from "react";
import type { Study } from "@/warehouse-study";
import { rowsKey } from "@/warehouse-study";
import { withElevation } from "./domain/elevation";
import { rowsEdited, withoutRows } from "./domain/rows";
import type { LiteInput, Saved } from "./domain/types";

const pallet = (p: Study["products"][number], height: number) => JSON.stringify([p.width, p.length, p.height, p.weight, p.palletWidth, p.palletLength, p.rack?.pallets, height]);

/** A change with what follows from it: the elevations of the pallets that changed, and rows drawn again. */
export function settle(before: Saved, next: Saved): Saved {
  const height = next.study.building.height,
    products = next.study.products.map((p) => {
      const was = before.study.products.find((x) => x.id === p.id);
      return was && pallet(was, before.study.building.height) === pallet(p, height) ? p : withElevation(p, height);
    });
  const study = { ...next.study, products };
  // Rows nobody has touched follow the inputs.
  return { ...next, study: before.study.rows && !rowsEdited(before.study) ? withoutRows(study) : study };
}

/** The study and the one way to change it. A change that would erase rows placed by hand waits for a yes. */
export function useLite(saved: Saved, persist: (next: Saved) => void) {
  const live = useRef(saved);
  live.current = saved;
  const [waiting, setWaiting] = useState<Saved | null>(null);
  const keep = useCallback((next: Saved) => { live.current = next; persist(next); }, [persist]);
  const change = useCallback((edit: (s: Saved) => Saved) => {
    const before = live.current,
      next = settle(before, edit(before));
    if (before.study.rows && rowsEdited(before.study) && rowsKey(before.study) !== rowsKey(next.study)) return setWaiting(next);
    keep(next);
  }, [keep]);
  const setStudy = useCallback((edit: (s: Study) => Study) => change((s) => ({ ...s, study: edit(s.study) })), [change]);
  const setLite = useCallback((values: Partial<LiteInput>) => change((s) => ({ ...s, lite: { ...s.lite, ...values } })), [change]);
  /** The edits of the rows themselves, which nothing has to follow. */
  const design = useCallback((edit: Study | ((s: Study) => Study)) => {
    const s = live.current,
      study = typeof edit === "function" ? edit(s.study) : edit;
    if (study !== s.study) keep({ ...s, study });
  }, [keep]);
  return {
    change, setStudy, setLite, design,
    waiting: !!waiting,
    accept: () => { if (waiting) keep({ ...waiting, study: withoutRows(waiting.study) }); setWaiting(null); },
    refuse: () => setWaiting(null),
  };
}
