import { CircleCheck, CircleHelp, CircleX, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildWarehousePdf } from "@/warehouse-report";
import type { Option } from "../domain/applications";
import { rowsEdited } from "../domain/rows";
import { verdict } from "../domain/verdict";
import { areas } from "../domain/zones";
import ElevationView from "../elevation-view";
import { fmt, type StepProps } from "./step";

const icons = { ok: CircleCheck, problem: CircleX, unchecked: CircleHelp };
const words = { ok: "OK", problem: "Problem", unchecked: "Not checked" };

/** Does the building suit the need, why, and what to try next. */
export default function ResultStep({ saved, options }: StepProps & { options: Option[] }) {
  const { study, lite } = saved,
    v = verdict(study, lite, options);
  return (
    <>
      <div className="wl-verdict" data-kind={v.kind} role="status">
        <strong>{v.title}</strong>
        <span>{fmt(v.possible)} positions possible, {fmt(v.asked)} asked</span>
      </div>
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
      <section>
        <h3>Areas</h3>
        <table className="study-table wl-areas"><tbody>
          {areas(study.building, study.zones).map((a) => <tr key={a.id}><td>{a.name}</td><td>{fmt(Math.round(a.sqft))} sqft</td><td>{a.percent.toFixed(1)} %</td></tr>)}
        </tbody></table>
      </section>
      <section>
        <h3>Elevation</h3>
        {study.products.map((p) => <div key={p.id}><strong>{p.name}</strong><ElevationView study={study} product={p} /></div>)}
      </section>
      {rowsEdited(study) && <p className="study-note">The rows of this layout were changed by hand.</p>}
      <Button onClick={() => buildWarehousePdf(study, saved.name).save("warehouse-study.pdf")}><Download size={15} /> PDF report</Button>
      <p className="study-note">Concept study, not an engineered design. The report does not show the budget or this result yet.</p>
    </>
  );
}
