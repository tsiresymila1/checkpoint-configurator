import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Activity, Building2, Calculator, Check, ClipboardCheck, Layers, LayoutGrid, Package, PanelRight, PanelRightOpen, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useRowDesign } from "@/WarehouseDesignPanel";
import { layout } from "@/warehouse-study";
import "@/warehouse-study.css";
import "./lite.css";
import { useDialogDrag } from "./use-dialog-drag";
import { verdict } from "./domain/verdict";
import AskBar from "./ask-bar";
import ConflictMarks from "./conflict-marks";
import PlanMarks from "./plan-marks";
import { compare } from "./domain/applications";
import { conflicts } from "./domain/conflicts";
import type { Saved } from "./domain/types";
import { areas } from "./domain/zones";
import { OUTSIDE } from "./domain/plan";
import { useMay } from "./features";
import { liteDesign } from "./lite-design";
import BudgetStep from "./steps/budget-step";
import BuildingStep from "./steps/building-step";
import OperationStep from "./steps/operation-step";
import ProductStep from "./steps/product-step";
import ResultStep from "./steps/result-step";
import { fmt } from "./steps/step";
import StorageStep from "./steps/storage-step";
import ZoningStep from "./steps/zoning-step";
import Tour, { useSeen } from "./tour";
import { PROJECT, STEP } from "./tour-stops";
import { useEstimate } from "./use-estimate";
import { useLite } from "./use-lite";
import ChooseBuilding from "./workspace/choose-building";
import { usePlanImport } from "./use-plan-import";
import Viewer from "./viewer";
import ZoneEditor from "./zone-editor";

const ALL_STEPS = [
  ["building", "Building", Building2],
  ["operation", "Operation", Activity],
  ["zoning", "Zoning", LayoutGrid],
  ["products", "Pallets", Package],
  ["storage", "Storage layout", Layers],
  ["budget", "Budget", Calculator],
  ["result", "Result", ClipboardCheck],
] as const;

const EXAMPLES = { building: "300 x 200 ft, 32 ft clear", operation: "8 dock doors, 400 pallets in a day", zoning: "office 3,000 sqft, add packing", products: "40 x 48 pallets, 60 in high, 2,000 lb", storage: "double deep", budget: "3,000 positions", result: "reach truck, 36 ft clear" };

/** The seven questions of Warehouse Wizard Lite, over the engine of the full wizard. */
export default function Wizard({ saved, titles, onChange, tour }: { saved: Saved; titles: { customer: string; location: string }; onChange: (next: Saved) => void; /** Goes up each time the tour is asked for again. */ tour?: number }) {
  const seen = useSeen(),
    may = useMay(),
    STEPS = ALL_STEPS.filter(([id]) => id !== "budget" || may("budget"));
  const lite = useLite(saved, onChange),
    { study } = saved;
  const [position, setPosition] = useState<{ x: number; y: number } | null>(() => {
    try { const p = JSON.parse(localStorage.getItem("wizard-lite.dialog-position") ?? "null"); return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Math.max(0, Math.min(p.x, window.innerWidth - 100)), y: Math.max(0, Math.min(p.y, window.innerHeight - 80)) } : null; } catch { return null; }
  });
  const [step, setStep] = useState(0),
    [panelOpen, setPanelOpen] = useState(true),
    [plan, setPlan] = useState(false),
    [zone, setZone] = useState<string | null>(null);
  const at = STEPS[step][0],
    // Once the pallets are known the rows are on every step, to be moved from any of them.
    racks = step >= 3 || !!saved.lite.confirmed.products;
  const designer = useRowDesign(study, lite.design, !!saved.lite.confirmed.products, 0, true),
    source = usePlanImport(saved, lite.change, () => setPlan(true), titles);
  const result = useMemo(() => layout(study), [study]),
    options = useMemo(() => (at === "storage" || at === "result" ? compare(study, saved.lite.operation) : []), [at, study, saved.lite.operation]);
  // Counted a moment after the rows: moving one stays smooth in a large building.
  const settled = useDeferredValue(study),
    clash = useMemo(() => (at === "storage" ? conflicts(settled) : undefined), [at, settled]);
  const { estimate, error } = useEstimate(saved, may("budget") && (at === "budget" || at === "result")),
    { confirmed, operation } = saved.lite,
    done: Record<string, boolean> = { building: !!confirmed.building, operation: Object.values(operation).some((v) => v !== undefined), zoning: !!study.zones?.length, products: !!confirmed.products, storage: !!confirmed.products && !result.deficit };
  const props = { saved, change: lite.change, setStudy: lite.setStudy, setLite: lite.setLite };
  const go = (next: number) => { setPanelOpen(true); setZone(null); setStep(next); };
  const dragHandlers = useDialogDrag((next) => {
    setPosition(next);
    try { localStorage.setItem("wizard-lite.dialog-position", JSON.stringify(next)); } catch { /* Storage unavailable. */ }
  });
  /** Back beside the warehouse, from wherever the window was dragged. */
  const dock = (window: HTMLElement | null) => {
    window?.removeAttribute("data-dragging");
    setPosition(null);
    try { localStorage.removeItem("wizard-lite.dialog-position"); } catch { /* Storage unavailable. */ }
  };
  // Asked again from the bar: from the first step, with its questions open.
  useEffect(() => { if (tour) { seen.clear(); go(0); } }, [tour]);
  const design = confirmed.products && may("move_rows") ? liteDesign(designer.view, () => setZone(null)) : undefined;
  const status = useMemo(() => verdict(study, saved.lite, options), [study, saved.lite, options]);
  const storage = areas(study.building, study.zones).at(-1)!.sqft;
  return (
    <div className="warehouse-study wl-wizard" data-panel-open={panelOpen} data-docked={!position} data-step={at}>
      <nav className="study-steps" aria-label="WH Wizard Lite steps">
        {STEPS.map(([id, label, Icon], i) => (
          <button key={id} type="button" title={label} aria-label={label} aria-current={step === i ? "step" : undefined} onClick={() => go(i)}><Icon size={17} aria-hidden="true" /><span>{label}</span>{done[id] && <Check size={14} aria-label="Filled in" />}</button>
        ))}
      </nav>
      <div className="study-statusbar">
        <div className="study-metrics" aria-live="polite">
          <div><span>Building</span><strong>{fmt(Math.round(study.building.length * study.building.width))} sqft</strong></div>
          <div><span>Storage area</span><strong>{fmt(Math.round(storage))} sqft</strong></div>
          {racks && <div><span>Positions asked</span><strong>{fmt(result.demand)}</strong></div>}
          {racks && <div data-warning={result.deficit > 0}><span>Positions placed</span><strong>{fmt(result.allocated)}</strong></div>}
        </div>
        <button type="button" className="wl-live-verdict" title={`${fmt(status.possible)} positions possible, ${fmt(status.asked)} asked`} data-kind={status.kind} onClick={() => go(STEPS.length - 1)}><strong>{status.title}</strong><span>{fmt(status.possible)} positions possible · {fmt(status.asked)} asked</span></button>
      </div>
      <div className="study-workspace">
        <Viewer study={study} name={saved.name} doors={saved.lite.operation.dockDoors} zone={zone} onZone={setZone} onMoveZone={(next) => lite.change((s) => ({ ...s, study: { ...s.study, zones: s.study.zones?.map((z) => (z.id === next.id ? next : z)) }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, zones: true } } }))} racks={racks} clash={clash?.columns} plan={plan} onPlan={setPlan} design={design} drawing={saved.lite.plan} sheet={source}
          planLayer={(svg) => <><PlanMarks building={study.building} zones={study.zones} doors={operation.dockDoors ?? 0} racks={racks} drawing={saved.lite.plan} />{clash && <ConflictMarks columns={clash.columns} building={study.building} />}<ZoneEditor zones={(study.zones ?? []).filter((z) => z.name !== OUTSIDE)} building={study.building} selected={zone} rows={!!design} svg={svg} onSelect={setZone} onChange={(zones) => lite.change((s) => ({ ...s, study: { ...s.study, zones: [...(s.study.zones ?? []).filter((z) => z.name === OUTSIDE), ...zones] }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, zones: true } } }))} /></>} />
        <AskBar key={at} saved={saved} example={EXAMPLES[at]} change={lite.change} />
        <button type="button" className="wl-panel-toggle" aria-label={panelOpen ? "Close study inputs" : "Open study inputs"} aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)}><PanelRightOpen size={18} /> Inputs</button>
        <Dialog open={panelOpen} onOpenChange={setPanelOpen} modal={false}>
          <DialogContent className={["wl-floating-dialog", at === "result" && "wl-result-dialog", !position && "wl-docked"].filter(Boolean).join(" ")} showCloseButton={false} onInteractOutside={(e) => e.preventDefault()}
            style={position ? { left: `clamp(0px, ${position.x}px, 100vw - var(--wl-window-width))`, top: `clamp(0px, ${position.y}px, 100dvh - var(--wl-window-height))`, right: "auto", bottom: "auto", translate: "none" } : undefined}>
            <DialogDescription className="sr-only">Study settings</DialogDescription>
            <div className="wl-drag-header"
              {...dragHandlers}>
              <DialogTitle>{STEPS[step][1]}</DialogTitle>
              {position && <button type="button" aria-label="Put the window back on the side" title="Put back on the side" onClick={(e) => dock(e.currentTarget.closest<HTMLElement>(".wl-floating-dialog"))}><PanelRight size={16} /></button>}
              <button type="button" aria-label="Close study inputs" onClick={() => setPanelOpen(false)}><X size={18} /></button>
            </div>
          <div className="wl-panel-scroll" key={at}>

          {at === "building" && <BuildingStep {...props} plan={source} />}
          {at === "operation" && <OperationStep {...props} />}
          {at === "zoning" && <ZoningStep {...props} selected={zone} onSelect={setZone} />}
          {at === "products" && <ProductStep {...props} />}
          {at === "storage" && <StorageStep {...props} options={options} designer={designer} clash={clash} />}
          {at === "budget" && <BudgetStep {...props} estimate={estimate} error={error} />}
          {at === "result" && <ResultStep {...props} options={options} estimate={estimate} titles={titles} />}
          </div>
          <div className="study-step-footer">
            <Button variant="ghost" disabled={!step} onClick={() => go(step - 1)}>Back</Button>
            {step < STEPS.length - 1 && <Button onClick={() => go(step + 1)}>Next</Button>}
          </div>
          </DialogContent>
        </Dialog>
      </div>
      {!lite.waiting && !source.choosing && (!seen.has("project")
        ? <Tour key={`project-${tour}`} stops={PROJECT} onEnd={() => seen.add("project")} onSkipAll={seen.skipAll} />
        : STEP[at] && panelOpen && !seen.has(at) && <Tour key={at} stops={[STEP[at]]} onEnd={() => seen.add(at)} onSkipAll={seen.skipAll} />)}
      {source.choosing && <ChooseBuilding found={source.choosing} project={saved.name} made={source.siblings.map((s) => s.index)} onChoose={(c) => void source.choose(c)} onClose={source.later} />}
      <ConfirmDialog open={lite.waiting} onOpenChange={(open) => { if (!open) lite.refuse(); }} title="Draw the rows again?" description="You have changed the rows by hand. This change draws them again and your own changes are lost." confirmLabel="Draw them again" destructive onConfirm={lite.accept} />
    </div>
  );
}
