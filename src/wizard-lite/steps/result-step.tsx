import { useState } from "react";
import { CircleCheck, CircleHelp, CircleX, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Estimate } from "../api";
import { applicationOf, proposeApplication, type Option } from "../domain/applications";
import { cad, ownCosts, priceDate } from "../domain/estimate";
import { byWords, ruleLines } from "../domain/rules";
import { rowsEdited } from "../domain/rows";
import { verdict } from "../domain/verdict";
import { areas } from "../domain/zones";
import { useMay } from "../features";
import ElevationView from "../elevation-view";
import { liteReport } from "../report";
import { fmt, type StepProps } from "./step";
import SubTabs from "./sub-tabs";

const icons = { ok: CircleCheck, problem: CircleX, unchecked: CircleHelp };
const words = { ok: "OK", problem: "Problem", unchecked: "Not checked" };

/** Does the building suit the need, why, how the other ways of storing compare, and what to try next. */
export default function ResultStep({ saved, options, estimate, titles }: StepProps & { options: Option[]; estimate?: Estimate; titles: { customer: string; location: string } }) {
  const [tab, setTab] = useState<"verdict" | "systems" | "areas" | "elevation" | "rules" | "next">("verdict");
  const may = useMay();
  const { study, lite } = saved,
    v = verdict(study, lite, options),
    advised = proposeApplication(options)?.option.application.id,
    chosen = applicationOf(study)?.id;
  return (
    <>
      <SubTabs label="Result details" value={tab} onChange={setTab} tabs={[["verdict", "Verdict"], ...(may("systems_compared") ? [["systems", "Systems compared"] as const] : []), ["areas", "Areas"], ["elevation", "Elevation"], ["rules", "Rules"], ["next", "With Checkpoint"]]} />
      {tab === "verdict" && <>
      <div className="wl-verdict" data-kind={v.kind} role="status">
        <strong>{v.title}</strong>
        <span>{fmt(v.possible)} positions possible, {fmt(v.asked)} asked</span>
        {!!estimate?.low && <span>{cad(estimate.low + ownCosts(saved))} to {cad(estimate.high + ownCosts(saved))}{estimate.complete ? "" : ", some lines not priced"}{priceDate(estimate) && `. ${priceDate(estimate)}`}</span>}
      </div>
      {may("pdf_report") && <Button className="wl-pdf" onClick={() => liteReport(saved, titles, options, estimate).save(`${saved.name || "Warehouse"} - study.pdf`)}><Download size={15} /> PDF report</Button>}
      <ul className="wl-checks">
        {v.checks.map((c) => {
          const Icon = icons[c.state];
          return <li key={c.label} data-state={c.state}><Icon size={16} aria-label={words[c.state]} /><div><strong>{c.label}</strong><span>{c.detail}</span></div></li>;
        })}
      </ul>
      <section>
        <h3>What to do next</h3>
        <ul className="wl-next">{v.next.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      </>}
      {tab === "systems" && <section>
        <h3>Ways of storing compared</h3>
        <table className="study-table wl-compare">
          <thead><tr><th>System</th><th>Aisle</th><th>Positions</th></tr></thead>
          <tbody>
            {options.map((o) => (
              <tr key={o.application.id} aria-selected={o.application.id === chosen}>
                <td>{o.application.name}<small>{o.application.truckName}{o.application.id === chosen ? ", chosen" : ""}{o.application.id === advised ? ", proposed" : ""}</small></td>
                <td>{fmt(o.aisle)} ft</td>
                <td>{fmt(o.most)}<small data-bad={!!o.missing || !!o.blocked.length}>{o.blocked[0] ?? (o.missing ? `${fmt(o.missing)} missing` : `${fmt(o.spare)} to spare`)}</small>{o.caution && <small className="wl-caution">{o.caution}</small>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>}
      {tab === "areas" && <section>
        <h3>Areas</h3>
        <table className="study-table wl-areas"><tbody>
          {areas(study.building, study.zones).map((a) => <tr key={a.id}><td>{a.name}</td><td>{fmt(Math.round(a.sqft))} sqft</td><td>{a.percent.toFixed(1)} %</td></tr>)}
        </tbody></table>
      </section>}
      {tab === "elevation" && <section>
        <h3>Elevation</h3>
        {study.products.map((p) => (
          <div key={p.id}>
            <strong>{p.name}</strong>
            {p.rack && study.system === "Single Selective" && <p className="study-note">Beams of {fmt(p.rack.beam)} in, frames {fmt(p.rack.post)} in wide.</p>}
            <ElevationView study={study} product={p} />
          </div>
        ))}
      </section>}
      {tab === "verdict" && rowsEdited(study) && <p className="study-note">The rows of this layout were changed by hand.</p>}
      {tab === "rules" && <section>
        <h3>Rules behind the proposals</h3>
        <ul className="wl-rules">{ruleLines().map((r) => <li key={r.says} data-by={r.by} title={`${r.source}, ${r.on}`}>{r.says}<span>{byWords[r.by]}</span></li>)}</ul>
      </section>}
      {tab === "next" && <section className="wl-consult">
        <h3>What Checkpoint takes on from here</h3>
        <ul className="wl-next">
          {lite.kind === "new" && <li>The building itself, with Checkpoint Construction: structure, slab, docks and permits.</li>}
          <li>The racking drawings, the engineering and the load capacity plates.</li>
          <li>Fire protection, power and the local code.</li>
          <li>The trucks, the delivery and the installation.</li>
        </ul>
        {may("send") && <p className="study-note">Choose Send to Checkpoint at the top of the page to start.</p>}
      </section>}
      <p className="study-note">Concept study, not an engineered design.</p>
    </>
  );
}
