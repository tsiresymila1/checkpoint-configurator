import { useEffect, useRef, useState } from "react";
import { api, json } from "@/api";
import { findBuilding } from "@/plan-outline";
import { applyFindings, turnSpace, turnsFor, type PlanFindings, type PlanSpace } from "@/warehouse-ai";
import { darkness, onWalls, readPlan, turnPlan, wallLines, type Underlay } from "@/warehouse-underlay";
import { complete, dockWall, drawPlan, spacesOf } from "./domain/plan";
import type { Saved } from "./domain/types";

type Box = NonNullable<PlanSpace["building"]>;
type Models = { default: string; models: { value: string; label: string }[] };

/** A page of a plan: imported, read by the AI, then drawn as the building of the study. Without an answer of the AI, the
 *  person draws a rectangle around the building and the texts of the file are read. */
export function usePlanImport(saved: Saved, change: (edit: (s: Saved) => Saved) => void, showPlan: () => void) {
  const [page, setPage] = useState<Underlay | null>(null),
    [pages, setPages] = useState({ count: 1, at: 1 }),
    /** The page is on the screen: being read, or waiting for a building to be chosen on it. */
    [sheet, setSheet] = useState(false),
    [busy, setBusy] = useState<"" | "file" | "ai">(""),
    [started, setStarted] = useState(0),
    [error, setError] = useState(""),
    [models, setModels] = useState<Models>(),
    [model, setModel] = useState(""),
    /** A building whose sizes are not written: they are asked for. */
    [asked, setAsked] = useState<{ found: PlanFindings; ratio: number }>(),
    [under, setUnder] = useState<Underlay | null>(null),
    [compare, setCompare] = useState(false);
  const file = useRef<File>(undefined), details = useRef<string[]>(undefined), turn = useRef(0);
  const plan = saved.lite.plan;

  useEffect(() => { api<Models>("/plan-reading/models").then((m) => { setModels(m); setModel(m.default || m.models[0]?.value || ""); }, () => setModels({ default: "", models: [] })); }, []);

  /** The building drawn from what was read. The page, when it is still here, gives its walls. */
  async function draw(found: PlanFindings, chosen: number, size?: { width: number; length: number }, from = page) {
    const all = spacesOf(found), space = all[chosen];
    if (!size && !(space.width_ft && space.length_ft)) {
      const b = space.building;
      setAsked({ found: { ...space, evidence: [], questions: [] }, ratio: b && from ? ((b.x1 - b.x0) * from.px) / ((b.y1 - b.y0) * from.py) : 0 });
      return;
    }
    let box: Box | null = space.building;
    if (box && from) box = await onWalls(from, box).catch(() => box);
    change((s) => drawPlan(s, found, chosen, from ?? { px: 1, py: 1 }, box, size));
    setAsked(undefined);
    setSheet(false);
    showPlan();
    if (!from) return setUnder(null);
    const own = { ...complete(space, all), building: box }, turns = turnsFor(dockWall(own)), across = turns % 2 === 1,
      width = size?.width ?? space.width_ft!, length = size?.length ?? space.length_ft!;
    try { setUnder({ ...applyFindings(saved.study, await turnPlan(from, turns), turnSpace(own, turns), across ? length : width, across ? width : length).plan, opacity: 0.6 }); } catch { setUnder(null); }
  }
  async function read(from = page) {
    if (!from) return;
    const mine = ++turn.current;
    setError("");
    setBusy("ai");
    setStarted(Date.now());
    setSheet(true);
    setCompare(false);
    showPlan();
    try {
      const found = await api<PlanFindings>("/plan-reading", json({ image: from.src, words: from.words ?? "", details: details.current ?? [], model }));
      if (mine === turn.current) await draw(found, 0, undefined, from);
    } catch (e) {
      if (mine === turn.current) setError((e as Error).message);
    } finally {
      if (mine === turn.current) setBusy("");
    }
  }
  async function load(next: File, number = 1) {
    turn.current++;
    setBusy("file");
    setError("");
    setAsked(undefined);
    setUnder(null);
    try {
      const { pages: count, details: large, src, px, py, words } = await readPlan(next, number),
        made: Underlay = { src, px, py, words, name: next.name, width: 200, x: 0, z: 0, opacity: 0.6 };
      file.current = next;
      details.current = large;
      setPages({ count, at: number });
      setPage(made);
      setSheet(true);
      showPlan();
      setBusy("");
      // A set of drawings: the person says which page first.
      if (models?.models.length && count === 1) await read(made);
    } catch (e) {
      setBusy("");
      setError(/DWG|DXF is larger/.test((e as Error).message) ? (e as Error).message : "This file could not be read. Use a PDF, a DXF (text format), a PNG or a JPEG plan that is not password protected.");
    }
  }
  /** A rectangle drawn around a building, instead of the AI. */
  async function outline(box: Box) {
    if (!page || busy) return;
    setError("");
    const found = findBuilding(page.words ?? "", box, wallLines(box, page.px, page.py, await darkness(page)), page);
    await draw(found, 0);
  }
  return {
    page, pages, sheet, busy, started, error, models, model, setModel, asked, plan, compare, setCompare,
    under: compare && !sheet ? under : null, canCompare: !!under,
    load, read: () => read(), outline, draw,
    turnTo: (n: number) => file.current && void load(file.current, n),
    stop: () => { turn.current++; setBusy(""); },
    openSheet: () => { setSheet(true); showPlan(); },
    closeSheet: () => { setSheet(false); setAsked(undefined); },
  };
}
export type PlanImportState = ReturnType<typeof usePlanImport>;
