import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import StudyNumber from "@/StudyNumber";
import type { RowDesigner } from "@/WarehouseDesignPanel";
import { layout, rowsKey, trucks, truckOf } from "@/warehouse-study";
import { applicationOf, missingFor, proposeApplication, withApplication, type Application, type Option } from "../domain/applications";
import { conflictWords, type Conflicts } from "../domain/conflicts";
import { betterGrid } from "../domain/better-grid";
import { betterRows } from "../domain/better-rows";
import { handling } from "../domain/operation";
import { narrowAisles } from "../domain/rows";
import { slabAdvice } from "../domain/slab";
import { useMay } from "../features";
import Propose from "../propose";
import RowTools from "./row-tools";
import { fmt, type StepProps } from "./step";
import SubTabs from "./sub-tabs";

export default function StorageStep(props: StepProps & { options: Option[]; designer: RowDesigner; clash?: Conflicts }) {
  const [tab, setTab] = useState<"systems" | "aisle" | "rows">("systems");
  const may = useMay();
  const { saved, change, setStudy, options, designer, clash } = props,
    { study, lite } = saved,
    chosen = applicationOf(study),
    truck = trucks.find((t) => t.id === study.truck)!,
    result = useMemo(() => layout(study), [study]),
    narrow = narrowAisles(study),
    needs = handling(study, lite.operation),
    slab = useMemo(() => slabAdvice(study, lite.slab), [study, lite.slab]),
    proposal = proposeApplication(options);
  const use = (a: Application) => setStudy((s) => withApplication(s, a));
  return (
    <>
      <SubTabs label="Storage layout details" value={tab} onChange={setTab} tabs={[["systems", "Systems"], ["aisle", "Columns & aisle"], ...(may("move_rows") ? [["rows", "Rows & tunnels"] as const] : [])]} />
      {clash && (!!clash.columns.length || !!clash.rows.length) && (
        <div className="wl-clash" role="status">
          {!!clash.columns.length && <p>{conflictWords(clash)} In red on the plan and in 3D.</p>}
          {clash.rows.slice(0, 3).map((x) => <p key={x}>{x}</p>)}
          {!!clash.lost && tab !== "aisle" && <Button variant="outline" size="sm" onClick={() => setTab("aisle")}>Look for a better layout</Button>}
        </div>
      )}
      {slab && (slab.startsWith("Preliminary") ? <p className="study-note">{slab}</p> : <p role="alert" className="wl-clash">{slab}</p>)}
      {tab === "systems" && <>
      <p className="study-note">Choose how the pallets are stored. The truck and the aisle come with it.</p>
      {proposal ? (
        <Propose label="Propose a system" propose={() => ({ values: proposal.option.application, reason: proposal.reason, missing: missingFor(lite.operation) })}
          show={(a) => `${a.name} (${a.truckName})`} onUse={use} />
      ) : <p role="alert">None of these systems suits this building and these pallets.</p>}
      <div className="wl-options" role="radiogroup" aria-label="Storage system">
        {options.map((o) => (
          <button key={o.application.id} type="button" role="radio" aria-checked={chosen?.id === o.application.id} onClick={() => use(o.application)}>
            <strong>{o.application.name} <span>({o.application.truckName})</span></strong>
            <small>{fmt(o.aisle)} ft aisle · up to {fmt(o.most)} positions · <span data-bad={!!o.missing || !!o.blocked.length}>{o.blocked[0] ?? (o.missing ? `${fmt(o.missing)} missing` : `room for ${fmt(o.spare)} more`)}</span></small>
            {o.caution && <small className="wl-caution">{o.caution}</small>}
          </button>
        ))}
      </div>
      {!chosen && <p className="study-note">This study uses {study.system}, which Lite no longer offers. It stays as it is until you choose another system.</p>}
      </>}
      {tab === "aisle" && <>
      {lite.kind === "new" && (
        <section>
          <h3>Columns</h3>
          <Propose key={rowsKey(study)} label="Propose another column grid" propose={() => betterGrid(study)} show={(v) => `${fmt(v.spacingY)} × ${fmt(v.spacingX)} ft`}
            onUse={(grid) => change((s) => ({ ...s, study: { ...s.study, building: { ...s.study.building, ...grid } }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, grid: true } } }))} />
        </section>
      )}
      {lite.kind === "existing" && (
        <section>
          <h3>Rows around the columns</h3>
          <Propose key={rowsKey(study)} label="Propose another layout" propose={() => (study.rows ? betterRows(study) : "Give the pallets to store first.")} show={(rows) => `${rows.length} rows${rows[0].turned ? ", across the building" : ""}`} onUse={(rows) => designer.setRows(rows, study.rows)} />
        </section>
      )}
      <section>
        <h3>Aisle</h3>
        <StudyNumber label="Aisle width" unit="ft" value={truckOf(study).aisle} min={5} max={40} onChange={(aisle) => setStudy((s) => ({ ...s, aisle: aisle === truck.aisle ? undefined : aisle }))} />
        {!!narrow.length && (
          <div role="alert" className="wl-alert">
            {narrow.slice(0, 3).map((x) => <p key={x}>{x}</p>)}
            {narrow.length > 3 && <p>And {narrow.length - 3} more.</p>}
            <p>A {truck.name.toLowerCase()} truck needs {truck.aisle} ft.</p>
            <div className="study-design-actions">
              {!!designer.past.length && <Button variant="outline" onClick={designer.undo}>Undo</Button>}
              <Button variant="outline" onClick={() => setStudy((s) => withApplication(s, { system: s.system, truck: s.truck } as Application))}>Draw the rows again</Button>
            </div>
          </div>
        )}
      </section>
      </>}
      {tab === "rows" && <RowTools {...props} result={result} />}
      {needs && <p className="study-note">{needs.trucks} {needs.trucks > 1 ? "trucks" : "truck"} for the volumes given.</p>}
    </>
  );
}
