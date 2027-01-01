import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { newBudget } from "@/warehouse-budget";
import { trucks } from "@/warehouse-study";
import { lite, type Rates } from "../api";
import RegionPrices from "./region-prices";

const SYSTEMS = ["Single Selective", "Double Deep"];
const LINES = [["building", "Building, per sqft"], ["slab", "Floor slab, per sqft"], ["dock_door", "Dock door, each"]] as const;
const SHARES = [["installation", "Installation, % of the racking"], ["freight", "Freight, % of the racking"], ["contingency", "Contingency, %"], ["below", "Range below, %"], ["above", "Range above, %"]] as const;

/** For the administrators: the prices behind the ranges. They never leave the server for a customer or an agent. */
export default function PricesPage() {
  const admin = useAuth().user!.role === "admin",
    [rates, setRates] = useState<Rates>(),
    [note, setNote] = useState(""),
    [error, setError] = useState("");
  useEffect(() => { if (admin) lite.rates().then(setRates, (e: Error) => setError(e.message)); }, [admin]);
  if (!admin) return <Navigate to="/wizard-lite" replace />;
  const change = (values: Partial<Rates>) => { setNote(""); setRates((r) => ({ ...r!, ...values })); };
  const field = (label: string, value: number, set: (v: number) => void, max = 10_000_000) => (
    <label key={label}>{label}<Input type="number" min={0} max={max} step="any" value={value || ""} placeholder="Not priced" onChange={(e) => set(Math.max(0, Number(e.target.value) || 0))} /></label>
  );
  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    try { setRates(await lite.saveRates(rates!)); setNote("Saved. The next estimates use these prices."); } catch (e) { setError((e as Error).message); }
  }
  /** The reference prices of WH Wizard, to start from: they are only used once saved. */
  const fill = () => {
    const b = newBudget();
    change({ racking: Object.fromEntries(SYSTEMS.map((s) => [s, b.positionRates[s]])), trucks: b.truckRates, installation: b.installation, freight: b.freight, contingency: b.contingency });
    setNote("Reference prices of WH Wizard filled in. Check them, then save.");
  };
  return (
    <form onSubmit={save}>
      <div className="wl-title">
        <div><h1>Prices</h1><p>In CAD, before tax. Agents and customers only read a range; a line left empty is shown as not priced.</p></div>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!rates} onClick={fill}>Fill with the WH Wizard prices</Button><Button disabled={!rates}>Save prices</Button></div>
      </div>
      {error && <p className="message error" role="alert">{error}</p>}
      {note && <p className="wl-notice" role="status">{note}</p>}
      {rates && (
        <div className="wl-prices">
          <fieldset><legend>Racking, per pallet position</legend>{SYSTEMS.map((s) => field(s, rates.racking[s] ?? 0, (v) => change({ racking: { ...rates.racking, [s]: v } })))}</fieldset>
          <fieldset><legend>Lift trucks, each</legend>{trucks.filter((t) => ["counter", "single", "double", "vna"].includes(t.id)).map((t) => field(t.name, rates.trucks[t.id] ?? 0, (v) => change({ trucks: { ...rates.trucks, [t.id]: v } })))}</fieldset>
          <fieldset><legend>New building, in general</legend>{LINES.map(([key, label]) => field(label, rates[key], (v) => change({ [key]: v })))}</fieldset>
          <fieldset><legend>Added to the prices</legend>{SHARES.map(([key, label]) => field(label, rates[key], (v) => change({ [key]: v }), key === "below" ? 90 : 300))}</fieldset>
        </div>
      )}
      {rates && <RegionPrices regions={rates.regions} onChange={(regions) => change({ regions })} />}
    </form>
  );
}
