import { useMemo, useState } from "react";
import { Activity, Building2, Calculator, ClipboardCheck, Layers, LayoutGrid, Package } from "lucide-react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import WarehouseBudget from "@/WarehouseBudget";
import { useRowDesign } from "@/WarehouseDesignPanel";
import { usePlanMeasure, type PlanHost } from "@/WarehouseExtras";
import { layout } from "@/warehouse-study";
import { useUnderlay } from "@/warehouse-underlay";
import "@/warehouse-study.css";
import "./lite.css";
import { compare } from "./domain/applications";
import type { Saved } from "./domain/types";
import { areas } from "./domain/zones";
import { liteDesign } from "./lite-design";
import BuildingStep from "./steps/building-step";
import OperationStep from "./steps/operation-step";
import ProductStep from "./steps/product-step";
import ResultStep from "./steps/result-step";
import { fmt } from "./steps/step";
import StorageStep from "./steps/storage-step";
import ZoningStep from "./steps/zoning-step";
import { useLite } from "./use-lite";
import Viewer from "./viewer";
import ZoneEditor from "./zone-editor";

const STEPS = [
  ["building", "Building", Building2],
  ["operation", "Operation", Activity],
  ["zoning", "Zoning", LayoutGrid],
  ["products", "Pallets", Package],
  ["storage", "Storage layout", Layers],
  ["budget", "Budget", Calculator],
  ["result", "Result", ClipboardCheck],
] as const;

/** The seven questions of Warehouse Wizard Lite, over the engine of the full wizard. */
export default function Wizard({ saved, onChange }: { saved: Saved; onChange: (next: Saved) => void }) {
  const lite = useLite(saved, onChange),
    { study } = saved;
  const [step, setStep] = useState(0),
    [plan, setPlan] = useState(true),
    [zone, setZone] = useState<string | null>(null);
  const at = STEPS[step][0],
    racks = step >= 3;
  const designer = useRowDesign(study, lite.design, at === "storage", 0, true),
    ruler = usePlanMeasure(),
    underlay = useUnderlay();
  const result = useMemo(() => layout(study), [study]),
    options = useMemo(() => (at === "storage" || at === "result" ? compare(study, saved.lite.operation) : []), [at, study, saved.lite.operation]);
  const host: PlanHost = {
    measure: ruler.measure,
    setMeasure: (next) => { ruler.setMeasure(next); if (next) setPlan(true); },
    askView: () => setPlan(true),
    applyScale: ruler.applyScale,
    applyPlan: (building, _, zones) => lite.change((s) => ({ ...s, study: { ...s.study, building, zones }, lite: { ...s.lite, kind: "existing", confirmed: { ...s.lite.confirmed, building: true, grid: true, zones: !!zones.length } } })),
    keepsZones: true,
  };
  const props = { saved, change: lite.change, setStudy: lite.setStudy, setLite: lite.setLite };
  const go = (next: number) => { ruler.setMeasure(null); setZone(null); setStep(next); };
  const storage = areas(study.building, study.zones).at(-1)!.sqft;
  return (
    <div className="warehouse-study wl-wizard">
      <nav className="study-steps" aria-label="WH Wizard Lite steps">
        {STEPS.map(([id, label, Icon], i) => (
          <button key={id} type="button" aria-current={step === i ? "step" : undefined} onClick={() => go(i)}><Icon size={16} aria-hidden="true" />{i + 1}. {label}</button>
        ))}
      </nav>
      <div className="study-statusbar">
        <div className="study-metrics" aria-live="polite">
          <div><span>Building</span><strong>{fmt(Math.round(study.building.length * study.building.width))} sqft</strong></div>
          <div><span>Storage area</span><strong>{fmt(Math.round(storage))} sqft</strong></div>
          {racks && <div><span>Positions asked</span><strong>{fmt(result.demand)}</strong></div>}
          {racks && <div data-warning={result.deficit > 0}><span>Positions placed</span><strong>{fmt(result.allocated)}</strong></div>}
        </div>
      </div>
      <div className="study-workspace">
        <Viewer study={study} name={saved.name} doors={saved.lite.operation.dockDoors} zone={zone} onZone={at === "zoning" ? setZone : undefined} racks={racks} plan={plan} onPlan={setPlan} design={at === "storage" ? liteDesign(designer.view) : undefined} underlay={underlay.underlay}
          measure={ruler.measure ? { points: ruler.measure.points, onPoint: ruler.onPoint } : undefined}
          planLayer={at === "zoning" ? (svg) => <ZoneEditor zones={study.zones ?? []} building={study.building} selected={zone} svg={svg} onSelect={setZone} onChange={(zones) => lite.change((s) => ({ ...s, study: { ...s.study, zones }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, zones: true } } }))} /> : undefined} />
        <aside className="study-panel" aria-label="Study inputs" tabIndex={0}>
          <h2>{STEPS[step][1]}</h2>
          {at === "building" && <BuildingStep {...props} plan={underlay} host={host} />}
          {at === "operation" && <OperationStep {...props} />}
          {at === "zoning" && <ZoningStep {...props} selected={zone} onSelect={setZone} />}
          {at === "products" && <ProductStep {...props} />}
          {at === "storage" && <StorageStep {...props} options={options} designer={designer} />}
          {at === "budget" && <WarehouseBudget shared study={study} initial={saved.budget} onChange={(budget) => { if (JSON.stringify(budget) !== JSON.stringify(saved.budget)) lite.change((s) => ({ ...s, budget })); }} onValue={() => {}} />}
          {at === "result" && <ResultStep {...props} options={options} />}
          <div className="study-step-footer">
            <Button variant="ghost" disabled={!step} onClick={() => go(step - 1)}>Back</Button>
            {step < STEPS.length - 1 && <Button onClick={() => go(step + 1)}>Next</Button>}
          </div>
        </aside>
      </div>
      <ConfirmDialog open={lite.waiting} onOpenChange={(open) => { if (!open) lite.refuse(); }} title="Draw the rows again?" description="You have changed the rows by hand. This change draws them again and your own changes are lost." confirmLabel="Draw them again" destructive onConfirm={lite.accept} />
    </div>
  );
}
