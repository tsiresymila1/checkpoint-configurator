import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Building, Tunnel, Zone } from "./warehouse-study";
import { FileUp, Grid3x3, Ruler, Shield, Sparkles, Trash2 } from "lucide-react";
import { api, ApiError, json } from "@/api";
import { applyFindings, doubts, hundredth, turnSpace, turnsFor, turnWords, type PlanFindings, type PlanSpace } from "./warehouse-ai";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import StudyNumber from "./StudyNumber";
import { fitBays, MOST_FEET, sayBays, trucks, type Study } from "./warehouse-study";
import { calibrate, onWalls, readPlan, turnPlan, underlayLength, type useUnderlay } from "./warehouse-underlay";
import type { RowDesigner } from "./WarehouseDesignPanel";
import { GUARD_DRAG } from "./warehouse-drag";

const round = (n: number) => Math.round(n * 100) / 100;

/** Draw a zone on the plan and fill it with rows. */
export function BlockTool({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const t = d.block,
    truckAisle = trucks.find((x) => x.id === study.truck)?.aisle ?? 9;
  if (!t) return <Button variant="outline" onClick={d.startBlock}><Grid3x3 size={14} /> Place a block</Button>;
  const set = (change: Partial<typeof t.spec>) => d.setBlock({ ...t, spec: { ...t.spec, ...change } });
  return (
    <div className="study-design-card">
      <h4>Place a block</h4>
      <p className="study-note">{t.rect ? "Check the preview on the plan, then place it. Draw again to change the zone." : "Drag a rectangle on the 2D plan."}</p>
      <label className="study-field">
        <span>Product</span>
        <Select aria-label="Product of the block" value={t.spec.productId} onValueChange={(productId) => set({ productId })} options={study.products.map((p) => ({ value: p.id, label: p.name }))} />
      </label>
      <div className="study-fields">
        <StudyNumber label="Aisle width" unit="ft" value={t.spec.aisle} min={0} max={100} step={0.5} onChange={(aisle) => set({ aisle })} />
        <StudyNumber label="Rows (0 = as many as fit)" value={t.spec.count} min={0} max={200} step={1} onChange={(count) => set({ count })} />
      </div>
      <label className="study-design-check"><input type="checkbox" checked={t.spec.paired} onChange={(e) => set({ paired: e.target.checked })} /> Rows back to back, in pairs</label>
      {t.spec.aisle < truckAisle && <p role="alert" className="study-note study-bad">The truck needs a {truckAisle} ft aisle.</p>}
      {t.rect && <p className="study-note">{d.preview.length ? `${d.preview.length} rows will be added.` : "No row fits in this zone."}</p>}
      <div className="study-design-actions">
        <Button disabled={!d.preview.length} onClick={d.placeBlock}>Place {d.preview.length || ""} rows</Button>
        <Button variant="outline" onClick={() => d.setBlock(null)}>Cancel</Button>
      </div>
    </div>
  );
}

export function Accessories({ study }: { study: Study }) {
  const guarded = (study.rows ?? []).filter((r) => r.guards).length;
  return (
    <>
      <h4>Accessories</h4>
      <div className="study-chip" draggable onDragStart={(e) => { e.dataTransfer.setData(GUARD_DRAG, "1"); e.dataTransfer.effectAllowed = "copy"; }}>
        <Shield size={14} /> Row protectors
      </div>
      <p className="study-note">Drag onto a rack row, in 2D or 3D, or use the right-click menu. {guarded ? `${guarded * 2} protectors on ${guarded} rows.` : ""}</p>
    </>
  );
}

type Points = { x: number; z: number }[];

/** The two points of a known distance, picked on the 2D plan to give the imported plan its scale. */
export function usePlanMeasure() {
  const [measure, setMeasure] = useState<{ points: Points } | null>(null),
    [asked, setAsked] = useState(0);
  useEffect(() => {
    if (!measure) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMeasure(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [measure]);
  return {
    measure,
    setMeasure,
    /** Tools drawn on the plan ask for it to be shown. */
    asked,
    askView: () => setAsked((n) => n + 1),
    onPoint: (p: Points[number]) => setMeasure((m) => (m && m.points.length < 2 ? { points: [...m.points, p] } : { points: [p] })),
    applyScale(plan: ReturnType<typeof useUnderlay>, feet: number) {
      const [a, b] = measure?.points ?? [];
      if (plan.underlay && a && b) plan.setUnderlay(calibrate(plan.underlay, a, b, feet));
      setMeasure(null);
    },
  };
}
/** What the plan import needs from the screen it is on. */
export type PlanHost = Pick<ReturnType<typeof usePlanMeasure>, "measure" | "askView" | "applyScale"> & {
  setMeasure: (next: { points: Points } | null) => void;
  /** Sizes the building from the plan; `zones` are the areas to keep free of racking. */
  applyPlan: (building: Building, zones: Tunnel[], areas: Zone[], dockDoors?: number) => void;
  /** This screen draws the docks on the front wall: the plan is turned to bring them there. */
  docksInFront?: boolean;
  /** Whether this screen can keep those areas free. */
  keepsZones: boolean;
};

/** Import the client's plan (PDF, AutoCAD DXF or image) and size the building from it. */
export function PlanImport({ plan, host: d, study, setStudy }: { plan: ReturnType<typeof useUnderlay>; host: PlanHost; study: Study; setStudy: Dispatch<SetStateAction<Study>> }) {
  const input = useRef<HTMLInputElement>(null),
    file = useRef<File | null>(null);
  const [pages, setPages] = useState(1),
    [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const u = plan.underlay;
  async function load(next: File, number: number) {
    setBusy(true);
    setError("");
    try {
      const picture = await readPlan(next, number);
      file.current = next;
      setPages(picture.pages);
      setPage(number);
      // A DXF that says its unit arrives at its real size; otherwise the scale is set by hand.
      plan.setUnderlay((old) => ({ width: picture.feet ?? old?.width ?? 200, x: picture.feet ? 0 : (old?.x ?? 0), z: picture.feet ? 0 : (old?.z ?? 0), opacity: old?.opacity ?? 0.6, name: next.name, src: picture.src, px: picture.px, py: picture.py, words: picture.words }));
      d.askView();
    } catch (e) {
      setError(/DWG|DXF is larger/.test((e as Error).message) ? (e as Error).message : "This file could not be read. Use a PDF, a DXF (text format), a PNG or a JPEG plan that is not password protected.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h4>Building plan (PDF, AutoCAD or image)</h4>
      <input ref={input} type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp,.dxf,.dwg" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void load(f, 1); }} />
      <div className="study-design-actions">
        <Button className={u ? undefined : "study-import"} variant={u ? "outline" : "default"} disabled={busy} onClick={() => input.current?.click()}><FileUp size={14} /> {busy ? "Reading…" : u ? "Replace plan" : "Import a plan"}</Button>
        {u && <Button variant="outline" aria-pressed={!!d.measure} onClick={() => d.setMeasure(d.measure ? null : { points: [] })}><Ruler size={14} /> Set scale</Button>}
        {u && <Button variant="outline" onClick={() => { plan.setUnderlay(null); d.setMeasure(null); }}><Trash2 size={14} /> Remove</Button>}
      </div>
      {error && <p role="alert" className="study-note study-bad">{error}</p>}
      {!u && <p className="study-note">PDF, DXF, PNG or JPEG. The plan stays in this browser until you ask the AI to read it.</p>}
      {u && (
        <>
          <p className="study-note">{u.name} · {Math.round(u.width)} × {Math.round(underlayLength(u))} ft{plan.kept ? "" : " · too large to keep after a reload"}</p>
          {d.measure && (
            <div className="study-design-card">
              <p className="study-note">{d.measure.points.length < 2 ? `Click ${d.measure.points.length ? "the second" : "the first"} point of a known distance on the 2D plan.` : "Type the real distance between the two points."}</p>
              {d.measure.points.length === 2 && (
                <label className="study-design-check">
                  <input type="number" step="any" min="0.1" autoFocus aria-label="Real distance in feet" className="study-feet"
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    onBlur={(e) => { const feet = Number(e.currentTarget.value); if (feet > 0) d.applyScale(plan, feet); }} /> ft, then press Enter
                </label>
              )}
            </div>
          )}
          {pages > 1 && file.current && <StudyNumber label={`Page (of ${pages})`} value={page} min={1} max={pages} step={1} onChange={(n) => n >= 1 && n <= pages && void load(file.current!, n)} />}
          <div className="study-fields">
            <StudyNumber label="Plan width" unit="ft" value={round(u.width)} min={1} max={5000} onChange={(width) => width > 0 && plan.patch({ width })} />
            <StudyNumber label="Left edge" unit="ft" value={round(u.x)} min={-5000} max={5000} onChange={(x) => plan.patch({ x })} />
            <StudyNumber label="Top edge" unit="ft" value={round(u.z)} min={-5000} max={5000} onChange={(z) => plan.patch({ z })} />
            <StudyNumber label="Visibility" unit="%" value={Math.round(u.opacity * 100)} min={5} max={100} step={5} onChange={(v) => plan.patch({ opacity: v / 100 })} />
          </div>
          <Button variant="outline" onClick={() => {
            const width = Math.round(u.width), length = Math.round(underlayLength(u));
            setStudy((s) => ({ ...s, building: { ...s.building, width, length } }));
            plan.patch({ x: 0, z: 0 });
          }}>Use as building size</Button>
          <p className="study-note">Changing the building size lays out the racking again from the demand.</p>
          <PlanReading key={u.src.length} plan={plan} host={d} study={study} />
        </>
      )}
    </>
  );
}

type Models = { default: string; models: { value: string; label: string }[] };

/** The AI reads the plan and proposes; the user checks the figures and applies them. */
function PlanReading({ plan, host: d, study }: { plan: ReturnType<typeof useUnderlay>; host: PlanHost; study: Study }) {
  const [access, setAccess] = useState<"checking" | "ready" | "signin" | "none">("checking");
  const [models, setModels] = useState<Models["models"]>([]),
    [model, setModel] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [found, setFound] = useState<PlanFindings | null>(null),
    [chosen, setChosen] = useState(0),
    [size, setSize] = useState({ width: 0, length: 0 });
  const u = plan.underlay!,
    spaces: PlanSpace[] = found ? [found, ...(found.others ?? [])] : [],
    space = spaces[chosen];
  /** The building, or the unit of it, that the study is for. */
  function choose(list: PlanSpace[], i: number) {
    const s = list[i], box = s.building ?? { x0: 0, y0: 0, x1: 1000, y1: 1000 };
    setChosen(i);
    // A size that is not written on the plan is taken from the scale already set.
    setSize({
      width: hundredth(s.width_ft ?? ((box.x1 - box.x0) / 1000) * u.width),
      length: hundredth(s.length_ft ?? ((box.y1 - box.y0) / 1000) * underlayLength(u)),
    });
  }
  async function check() {
    setAccess("checking");
    setError("");
    try {
      const answer = await api<Models>("/plan-reading/models");
      setModels(answer.models);
      setModel(answer.default || answer.models[0]?.value || "");
      setAccess(answer.models.length ? "ready" : "none");
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setAccess(status === 401 ? "signin" : "none");
      if (status !== 401) setError((e as Error).message);
    }
  }
  useEffect(() => { void check(); }, []);
  async function read() {
    setBusy(true);
    setError("");
    try {
      const answer = await api<PlanFindings>("/plan-reading", json({ image: u.src, words: u.words ?? "", model }));
      choose([answer, ...(answer.others ?? [])], 0);
      setFound(answer);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setAccess("signin");
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    const turns = d.docksInFront ? turnsFor(space.dock_side) : 0,
      across = turns % 2 === 1;
    let turned = u, placed = space;
    try {
      if (space.building) placed = { ...space, building: await onWalls(u, space.building) };
      turned = { ...(await turnPlan(u, turns)), words: turnWords(u.words ?? "", turns) };
    } catch {
      return setError("The plan could not be placed. Import it again.");
    }
    const result = applyFindings(study, turned, turnSpace(placed, turns), across ? size.length : size.width, across ? size.width : size.length);
    d.applyPlan(result.building, result.zones, result.areas, space.dock_doors ?? undefined);
    plan.setUnderlay(result.plan);
    setFound(null);
  }
  return (
    <div className="study-design-card">
      <h4><Sparkles size={13} /> Read the plan with AI</h4>
      {access === "checking" && <p className="study-note">Checking your access…</p>}
      {access === "signin" && (
        <>
          <p className="study-note">AI reading needs a CPG Studio account. Sign in in the new tab, then come back here.</p>
          <div className="study-design-actions">
            <Button variant="outline" asChild><a href="/login" target="_blank" rel="noreferrer">Sign in</a></Button>
            <Button variant="outline" onClick={() => void check()}>I am signed in</Button>
          </div>
        </>
      )}
      {access === "none" && !error && <p className="study-note">No AI model is available to your account. Ask an administrator for a model connection.</p>}
      {access === "ready" && (
        <>
          {models.length > 1 && <Select aria-label="AI model" value={model} onValueChange={setModel} options={models} />}
          <p className="study-note">The picture and the texts of this page are sent to the AI model through the CPG Studio server. They are not stored there. A plan with several buildings takes a minute or two.</p>
          <Button disabled={busy} onClick={() => void read()}>{busy ? "Reading the plan…" : found ? "Read again" : "Read the plan"}</Button>
        </>
      )}
      {error && <p role="alert" className="study-note study-bad">{error}</p>}
      {found && space && (
        <>
          {spaces.length > 1 && (
            <label className="study-field">
              <span>Building or unit ({spaces.length} on the plan)</span>
              <Select aria-label="Building or unit" value={String(chosen)} onValueChange={(i) => choose(spaces, Number(i))} options={spaces.map((s, i) => ({ value: String(i), label: `${s.name || (s.kind === "unit" ? "Unit" : "Building")}${s.area_sqft ? ` · ${s.area_sqft.toLocaleString("en-CA")} sqft` : ""}` }))} />
            </label>
          )}
          <div className="study-fields">
            <StudyNumber label={space.width_ft ? "Width (read on the plan)" : "Width (check it)"} unit="ft" value={size.width} min={50} max={MOST_FEET} onChange={(width) => setSize((s) => ({ ...s, width }))} />
            <StudyNumber label={space.length_ft ? "Length (read on the plan)" : "Length (check it)"} unit="ft" value={size.length} min={50} max={MOST_FEET} onChange={(length) => setSize((s) => ({ ...s, length }))} />
          </div>
          <p className="study-note">Width is from left to right on the plan, length from top to bottom.</p>
          {doubts(space, u, size.width, size.length).map((text) => <p key={text} role="alert" className="study-note study-bad">{text}</p>)}
          <ul className="study-findings">
            <li>Clear height: {space.clear_height_ft ? `${space.clear_height_ft} ft` : "not on the plan, kept as it is"}</li>
            <li>Column grid: {space.column_spacing_x_ft || space.column_spacing_y_ft ? `${space.column_spacing_x_ft ?? "?"} × ${space.column_spacing_y_ft ?? "?"} ft` : "not on the plan, kept as it is"}</li>
            {([["left to right", space.bays_x_ft, size.width], ["top to bottom", space.bays_y_ft, size.length]] as const).map(([way, bays, long]) => !!bays?.length && fitBays(bays, long) && <li key={way}>Bays, {way}: {sayBays(bays)} ft</li>)}
            {space.bays_note && <li>{space.bays_note}</li>}
            {(!!space.dock_doors || !!space.drive_in_doors) && <li>Docks: {[space.dock_doors && `${space.dock_doors} dock doors`, space.drive_in_doors && `${space.drive_in_doors} drive-in doors`].filter(Boolean).join(", ")}{space.dock_side ? `, on the ${space.dock_side} of the plan` : ""}</li>}
            {d.docksInFront && !!turnsFor(space.dock_side) && <li>The plan will be turned to put the docks on the front wall.</li>}
            <li>{d.keepsZones ? "Areas kept free of racking" : "Areas seen, not removed from the layout"}: {space.zones.length ? space.zones.map((z) => z.label || z.kind).join(", ") : "none found"}</li>
            {found.evidence.map((e) => <li key={e}>Read: {e}</li>)}
            {found.questions.map((q) => <li key={q}>To confirm: {q}</li>)}
          </ul>
          <p className="study-note">AI can misread a drawing. Check the figures on the plan before you use them.</p>
          <div className="study-design-actions">
            <Button disabled={!(size.width >= 50 && size.length >= 50)} onClick={() => void apply()}>Apply to the building</Button>
            <Button variant="outline" onClick={() => setFound(null)}>Discard</Button>
          </div>
        </>
      )}
    </div>
  );
}
