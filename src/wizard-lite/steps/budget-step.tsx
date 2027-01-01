import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Estimate } from "../api";
import { cad, ownCosts, priceDate, quantities, regionWords, SECTIONS } from "../domain/estimate";
import type { OwnCost } from "../domain/types";
import { fmt, type StepProps } from "./step";

export default function BudgetStep({ saved, change, estimate, error }: StepProps & { estimate?: Estimate; error: string }) {
  const q = quantities(saved), own = ownCosts(saved),
    counted = { racking: `${fmt(q.positions)} positions`, trucks: `${q.trucks} ${q.trucks > 1 ? "trucks" : "truck"}`, building: `${fmt(q.sqft)} sqft`, slab: `${fmt(q.sqft)} sqft`, doors: `${q.doors} doors` };
  const setCosts = (edit: (costs: OwnCost[]) => OwnCost[]) => change((s) => ({ ...s, costs: edit(s.costs) }));
  const priced = estimate?.sections.some((s) => s.low !== null);
  return (
    <>
      <p className="study-note">A first range in Canadian dollars, before tax. Not a quote: steel prices change, and Checkpoint confirms them.</p>
      {error && <p role="alert">The budget is unavailable: {error}</p>}
      {!estimate && !error && <p role="status" className="study-note">Working out the range…</p>}
      {estimate && (
        <>
          <div className="wl-total" role="status">
            {priced || own ? <><span>{estimate.complete ? "Likely range" : "Priced so far"}</span><strong>{cad(estimate.low + own)} to {cad(estimate.high + own)}</strong></> : <><span>No price yet</span><strong>Checkpoint has not set the prices</strong></>}
            {priced && <span>{priceDate(estimate)}.{!estimate.complete && " Some lines have no price, so the project costs more than this."}</span>}
          </div>
          <p className="study-note">{regionWords(estimate) ? `${regionWords(estimate)}, from the postal code ${saved.lite.postalCode}.` : saved.lite.postalCode ? `General prices: no price of its own for ${saved.lite.postalCode}.` : "General prices. Give the postal code in Building to use those of the region."}</p>
          <table className="study-table wl-budget"><tbody>
            {estimate.sections.map((s) => <tr key={s.id}><td>{SECTIONS[s.id]}<small>{counted[s.id]}</small></td><td>{s.low === null ? "Not priced" : `${cad(s.low)} to ${cad(s.high!)}`}</td></tr>)}
          </tbody></table>
        </>
      )}
      {saved.lite.kind === "existing" && <p className="study-note">Existing building: its structure, slab and doors are not counted.</p>}
      <section>
        <h3>Your own costs</h3>
        {saved.costs.map((c) => (
          <div className="wl-cost" key={c.id}>
            <Input aria-label="Name of the cost" maxLength={80} value={c.label} onChange={(e) => setCosts((all) => all.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)))} />
            <Input aria-label={`Amount of ${c.label || "the cost"}`} type="number" min={0} max={1e9} value={c.amount || ""} placeholder="CAD" onChange={(e) => setCosts((all) => all.map((x) => (x.id === c.id ? { ...x, amount: Math.min(1e9, Math.max(0, Number(e.target.value) || 0)) } : x)))} />
            <Button variant="ghost" size="icon" aria-label={`Remove ${c.label || "the cost"}`} onClick={() => setCosts((all) => all.filter((x) => x.id !== c.id))}><Trash2 size={15} /></Button>
          </div>
        ))}
        <Button variant="outline" disabled={saved.costs.length >= 40} onClick={() => setCosts((all) => [...all, { id: crypto.randomUUID(), label: "", amount: 0 }])}><Plus size={14} /> Add a cost</Button>
        <p className="study-note">Land, a mezzanine, software: anything the lines above leave out.</p>
      </section>
      <p className="study-note">Not included: taxes, land, permits, engineering, fire protection, power and software.</p>
    </>
  );
}
