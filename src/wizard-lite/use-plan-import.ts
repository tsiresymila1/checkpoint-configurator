import { useEffect, useRef, useState } from "react";
import { api, ApiError, json } from "@/api";
import { findBuilding } from "@/plan-outline";
import { applyFindings, turnSpace, turnsFor, type PlanFindings, type PlanSpace } from "@/warehouse-ai";
import { darkness, onWalls, readPlan, turnPlan, wallLines, type Underlay } from "@/warehouse-underlay";
import { lite } from "./api";
import { buildingsOf, complete, dockWall, drawPlan, forAnother, spacesOf } from "./domain/plan";
import { audit, unused, type PlanCheck } from "./domain/plan-audit";
import { drawnPart, partsOf } from "./plan-overlay";
import { written } from "./domain/summary";
import type { Saved } from "./domain/types";
import type { Choice } from "./workspace/choose-building";

type Box = NonNullable<PlanSpace["building"]>;
type Models = { default: string; models: { value: string; label: string }[] };

/** What a redraw would erase: the building and its areas. */
const trace = (s: Saved) => JSON.stringify([s.study.building, s.study.zones]);

/** A page of a plan: imported, read by the AI, drawn as the building of the study, then checked against the page. Without an answer of the AI, the
 *  person draws a rectangle around the building and the texts of the file are read. */
export function usePlanImport(saved: Saved, change: (edit: (s: Saved) => Saved) => void, showPlan: () => void, titles: { customer: string; location: string }) {
  const [page, setPage] = useState<Underlay | null>(null),
    [pages, setPages] = useState({ count: 1, at: 1 }),
    /** The page is on the screen: being read, or waiting for a building to be chosen on it. */
    [sheet, setSheet] = useState(false),
    [busy, setBusy] = useState<"" | "file" | "ai" | "check">(""),
    [started, setStarted] = useState(0),
    [error, setError] = useState(""),
    [models, setModels] = useState<Models>(),
    [model, setModel] = useState(""),
    /** A building whose sizes are not written: they are asked for. */
    [asked, setAsked] = useState<{ found: PlanFindings; ratio: number }>(),
    [under, setUnder] = useState<Underlay | null>(null),
    [compare, setCompare] = useState(false);
  /** Corrections of the check that wait for a yes: the person has changed the building in the meantime. */
  const [waiting, setWaiting] = useState<{ found: PlanFindings; checks: PlanCheck[] }>();
  const live = useRef(saved), drawn = useRef("");
  live.current = saved;
  const file = useRef<File>(undefined), details = useRef<string[]>(undefined), turn = useRef(0), pagesAt = useRef(1);
  /** Several buildings were read: the person says which one this project is for. */
  const [choosing, setChoosing] = useState<PlanFindings>(),
    [later, setLater] = useState<PlanFindings>(),
    [note, setNote] = useState("");
  /** The projects made from this page, as they were saved: the check still corrects those nobody has opened. */
  const made = useRef<{ index: number; id: string; revision: number; start: Saved }[]>([]);
  const plan = saved.lite.plan;

  useEffect(() => { api<Models>("/plan-reading/models").then((m) => { setModels(m); setModel(m.default || m.models[0]?.value || ""); }, () => setModels({ default: "", models: [] })); }, []);

  /** The building drawn from what was read. The page, when it is still here, gives its walls. */
  async function draw(found: PlanFindings, chosen: number, size?: { width: number; length: number }, from = page, checks = plan?.found === found ? plan.checks : undefined) {
    const all = spacesOf(found), space = all[chosen];
    if (!size && !(space.width_ft && space.length_ft)) {
      const b = space.building;
      setAsked({ found: { ...space, evidence: [], questions: [] }, ratio: b && from ? ((b.x1 - b.x0) * from.px) / ((b.y1 - b.y0) * from.py) : 0 });
      return;
    }
    let box: Box | null = space.building;
    if (box && from) box = await onWalls(from, box).catch(() => box);
    change((s) => {
      const next = drawPlan(s, found, chosen, from ?? { px: 1, py: 1 }, box, size, checks);
      drawn.current = trace(next);
      return next;
    });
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
      if (mine !== turn.current) return;
      made.current = [];
      if (buildingsOf(found).length > 1) return setChoosing(found);
      await draw(found, 0, undefined, from, undefined);
      await check(found, from, mine);
    } catch (e) {
      if (mine === turn.current) setError((e as Error).message);
    } finally {
      if (mine === turn.current) setBusy("");
    }
  }
  /** The building of this project is drawn, each of the others becomes a project, then the whole page is checked. */
  async function choose(choice: Choice) {
    const found = choosing!, from = page, mine = ++turn.current;
    setChoosing(undefined);
    setLater(undefined);
    setError("");
    setNote("");
    // The others first: a drawing that waits for a yes must not undo what is noted of them here.
    const before = live.current, failed: string[] = [], siblings: NonNullable<Saved["lite"]["siblings"]> = [];
    for (const other of choice.others) {
      const start = forAnother(before, other.name);
      try {
        const card = await lite.create(written(await drawnFrom(start, found, other.index, from), titles));
        made.current.push({ index: other.index, id: card.id, revision: card.revision, start });
        siblings.push({ id: card.id, name: other.name, index: other.index });
      } catch (e) { failed.push(`${other.name}: ${(e as Error).message}`); }
    }
    change((s) => ({ ...s, name: choice.name, lite: { ...s.lite, siblings: [...(s.lite.siblings ?? []).filter((x) => !siblings.some((n) => n.index === x.index)), ...siblings] } }));
    if (siblings.length) setNote(`${siblings.length} ${siblings.length > 1 ? "projects" : "project"} created: ${siblings.map((x) => x.name).join(", ")}.`);
    await draw(found, choice.index, undefined, from, undefined);
    if (turn.current === mine) await check(found, from, mine);
    if (failed.length) setError(`Not created. ${failed.join(" ")}`);
  }
  /** A building of the page drawn in another project. One whose sizes are not written keeps what was read, and is drawn from there. */
  async function drawnFrom(start: Saved, found: PlanFindings, index: number, from: Underlay | null, checks?: PlanCheck[]): Promise<Saved> {
    const space = spacesOf(found)[index];
    if (!space.width_ft || !space.length_ft) return start;
    const box = space.building && from ? await onWalls(from, space.building).catch(() => space.building) : space.building;
    return drawPlan(start, found, index, from ?? { px: 1, py: 1 }, box, undefined, checks);
  }
  /** The other projects, corrected too. One that was changed since is left to its owner. */
  async function correct(found: PlanFindings, from: Underlay, checks: PlanCheck[]) {
    for (const one of made.current) {
      try { one.revision = (await lite.save(one.id, { ...written(await drawnFrom(one.start, found, one.index, from, checks), titles), revision: one.revision })).revision; } catch (e) { if (!(e instanceof ApiError && [404, 409].includes(e.status))) throw e; }
    }
  }
  /** A second look: what was read is drawn over the enlarged page, and the AI compares, with what counting found. */
  async function check(found: PlanFindings, from = page, mine = ++turn.current) {
    if (!from) return;
    setError("");
    setWaiting(undefined);
    setBusy("check");
    setStarted(Date.now());
    try {
      const counted = audit(found, from), parts = [];
      for (const box of partsOf(found, from)) parts.push({ box, image: await drawnPart(from, file.current, pagesAt.current, box, found) });
      if (!parts.length) return;
      const seen = await api<{ found: PlanFindings; checks: PlanCheck[] }>("/plan-reading/check", json({
        image: from.src, parts, found, model, unused: unused(found, from.words ?? ""),
        disagreements: counted.filter((c) => c.result !== "ok").map((c) => `${c.what}: ${c.detail}`.slice(0, 400)),
      }));
      if (mine !== turn.current) return;
      // Counted again on the corrected answer: these do not depend on what the AI says.
      const checks = [...audit(seen.found, from), ...seen.checks];
      await correct(seen.found, from, checks);
      if (drawn.current === trace(live.current)) await draw(seen.found, Math.min(live.current.lite.plan?.chosen ?? 0, spacesOf(seen.found).length - 1), undefined, from, checks);
      else setWaiting({ found: seen.found, checks });
    } catch (e) {
      if (mine === turn.current) setError(`${(e as Error).message} The drawing is what the first reading gave.`);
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
    setChoosing(undefined);
    setNote("");
    try {
      const { pages: count, details: large, src, px, py, words } = await readPlan(next, number),
        made: Underlay = { src, px, py, words, name: next.name, width: 200, x: 0, z: 0, opacity: 0.6 };
      file.current = next;
      details.current = large;
      setPages({ count, at: number });
      pagesAt.current = number;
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
    waiting, accept: () => { if (waiting) void draw(waiting.found, plan?.chosen ?? 0, undefined, page, waiting.checks); setWaiting(undefined); },
    choosing, choose, later: () => { setLater(choosing); setChoosing(undefined); }, note, siblings: saved.lite.siblings ?? [],
    chooseAgain: later ? () => setChoosing(later) : undefined,
    load, read: () => read(), check: () => plan && void check(plan.found), outline, draw,
    turnTo: (n: number) => file.current && void load(file.current, n),
    stop: () => { turn.current++; setBusy(""); },
    openSheet: () => { setSheet(true); showPlan(); },
    closeSheet: () => { setSheet(false); setAsked(undefined); },
  };
}
export type PlanImportState = ReturnType<typeof usePlanImport>;
