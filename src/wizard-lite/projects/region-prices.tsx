import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Region } from "../api";

/** First letters of the postal codes of Canada. No price comes with them. */
const CANADA: [string, string[]][] = [
  ["Quebec", ["G", "H", "J"]], ["Ontario", ["K", "L", "M", "N", "P"]], ["Atlantic provinces", ["A", "B", "C", "E"]],
  ["Manitoba and Saskatchewan", ["R", "S"]], ["Alberta", ["T"]], ["British Columbia", ["V"]], ["Territories", ["X", "Y"]],
];
const empty = (name = "", postal: string[] = []): Region => ({ name, postal, building: 0, slab: 0, dock_door: 0, freight: null, source: "", on: "" });
const read = (text: string) => [...new Set(text.toUpperCase().split(/[\s,;]+/).filter(Boolean))];

/** The prices that change from a region to another: each has its source and its date, which the agents can read. */
export default function RegionPrices({ regions, onChange }: { regions: Region[]; onChange: (regions: Region[]) => void }) {
  const set = (i: number, values: Partial<Region>) => onChange(regions.map((r, k) => (k === i ? { ...r, ...values } : r)));
  const missing = CANADA.filter(([, postal]) => !regions.some((r) => r.postal.some((p) => postal.includes(p))));
  const price = (i: number, label: string, key: "building" | "slab" | "dock_door") => (
    <label>{label}<Input type="number" min={0} max={10_000_000} step="any" value={regions[i][key] || ""} placeholder="General price" onChange={(e) => set(i, { [key]: Math.max(0, Number(e.target.value) || 0) })} /></label>
  );
  return (
    <section className="wl-regions">
      <div className="wl-title">
        <div><h2>Prices by region</h2><p>The postal code of the building chooses the region. A line left empty uses the general price. Agents read the name, the source and the date, never a price.</p></div>
        <div className="flex flex-wrap gap-2">
          {!!missing.length && <Button type="button" variant="outline" onClick={() => onChange([...regions, ...missing.map(([name, postal]) => empty(name, postal))])}>{regions.length ? "Add the other provinces" : "Start with the provinces"}</Button>}
          <Button type="button" variant="outline" disabled={regions.length >= 40} onClick={() => onChange([...regions, empty()])}><Plus size={14} /> Add a region</Button>
        </div>
      </div>
      <div className="wl-prices">
        {regions.map((r, i) => (
          <fieldset key={i}>
            <legend>{r.name || "New region"}</legend>
            <label>Name<Input required maxLength={200} value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></label>
            <Postal value={r.postal} onChange={(postal) => set(i, { postal })} />
            {price(i, "Building, per sqft", "building")}
            {price(i, "Floor slab, per sqft", "slab")}
            {price(i, "Dock door, each", "dock_door")}
            <label>Freight, % of the racking<Input type="number" min={0} max={300} step="any" value={r.freight ?? ""} placeholder="General share" onChange={(e) => set(i, { freight: e.target.value === "" ? null : Math.min(300, Math.max(0, Number(e.target.value) || 0)) })} /></label>
            <label>Source<Input maxLength={200} value={r.source} placeholder="Who gave these prices" onChange={(e) => set(i, { source: e.target.value })} /></label>
            <label>Date of the prices<Input type="date" value={r.on} onChange={(e) => set(i, { on: e.target.value })} /></label>
            <Button type="button" variant="ghost" aria-label={`Remove ${r.name || "this region"}`} onClick={() => onChange(regions.filter((_, k) => k !== i))}><Trash2 size={14} /> Remove</Button>
          </fieldset>
        ))}
      </div>
    </section>
  );
}

/** The starts of the postal codes, typed freely and read when the field is left. */
function Postal({ value, onChange }: { value: string[]; onChange: (postal: string[]) => void }) {
  const [text, setText] = useState(value.join(", ")), bad = read(text).filter((p) => !/^[A-Z](\d[A-Z]?)?$/.test(p));
  return (
    <label>Postal codes starting with
      <Input required value={text} placeholder="H, J4, G1K" aria-invalid={!!bad.length} onChange={(e) => { setText(e.target.value); onChange(read(e.target.value)); }} onBlur={() => setText(read(text).join(", "))} />
      {!!bad.length && <small role="alert">Use a letter, or a letter and what follows: H, J4 or G1K. Not {bad.join(", ")}.</small>}
    </label>
  );
}
