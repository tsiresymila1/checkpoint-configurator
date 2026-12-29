import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import StudyNumber from "@/StudyNumber";
import { PlanImport, type PlanHost } from "@/WarehouseExtras";
import type { Building } from "@/warehouse-study";
import type { useUnderlay } from "@/warehouse-underlay";
import { proposeGrid, sizeFromArea, SIZE } from "../domain/building";
import type { BuildingKind } from "../domain/types";
import OptionalNumber from "../optional-number";
import BuildingDetails from "./building-details";
import { fmt, type StepProps } from "./step";

export default function BuildingStep(props: StepProps & { plan: ReturnType<typeof useUnderlay>; host: PlanHost }) {
  const { saved, change, setLite, setStudy, plan, host } = props,
    { study, lite } = saved,
    b = study.building;
  const [tab, setTab] = useState<"size" | "structure" | "plan">("size");
  /** A new size. The grid of a new building follows it until the person sets another one. */
  const resize = (size: Partial<Building>) =>
    change((s) => {
      const building = { ...s.study.building, ...size };
      if (!s.lite.confirmed.grid && ("length" in size || "width" in size)) Object.assign(building, proposeGrid(building).values);
      return { ...s, study: { ...s.study, building }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, building: true } } };
    });
  return (
    <>
      <nav className="wl-subtabs" role="tablist" aria-label="Building details">
        {([ ["size", "Size"], ["structure", "Columns & floor"], ["plan", "Plan"] ] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </nav>
      {tab === "size" && <>
      <div className="wl-choice" role="group" aria-label="New or existing building">
        {(["new", "existing"] as BuildingKind[]).map((kind) => (
          <button key={kind} type="button" aria-pressed={lite.kind === kind} onClick={() => setLite({ kind })}>
            {kind === "new" ? "New building" : "Existing building"}
          </button>
        ))}
      </div>
      <p className="study-note">{lite.kind === "new" ? "Not built yet: the columns can still move." : "Already built: the columns stay where they are."}</p>
      <section>
        <h3>Size</h3>
        <div className="study-fields">
          <OptionalNumber label="Floor area" unit="sqft" value={Math.round(b.length * b.width)} max={SIZE.most ** 2} onChange={(area) => { if (area && area >= SIZE.least ** 2) resize(sizeFromArea(area)); }} />
          <StudyNumber label="Clear height" unit="ft" value={b.height} min={10} max={80} onChange={(height) => resize({ height })} />
          <StudyNumber label="Length" unit="ft" value={b.length} min={SIZE.least} max={SIZE.most} onChange={(length) => resize({ length })} />
          <StudyNumber label="Width" unit="ft" value={b.width} min={SIZE.least} max={SIZE.most} onChange={(width) => resize({ width })} />
        </div>
        <p className="study-note">{fmt(b.length * b.width)} sqft. With an area only, the shape is an assumption: change the length or the width.</p>
      </section>
      <section className="study-fields">
        <label className="study-field">
          <span>Industry</span>
          <Select aria-label="Industry" value={lite.industry} onValueChange={(industry) => setLite({ industry: industry as typeof lite.industry })} options={[{ value: "general", label: "General" }, { value: "food", label: "Food" }]} />
        </label>
        <label className="study-field">
          <span>Postal code</span>
          <Input aria-label="Postal code" placeholder="Optional" maxLength={10} value={lite.postalCode} onChange={(e) => setLite({ postalCode: e.target.value.toUpperCase() })} />
        </label>
      </section>
      </>}
      {tab === "structure" && <BuildingDetails {...props} />}
      {tab === "plan" && <section className="study-design"><PlanImport plan={plan} host={host} study={study} setStudy={(next) => setStudy(typeof next === "function" ? next : () => next)} /></section>}
    </>
  );
}
