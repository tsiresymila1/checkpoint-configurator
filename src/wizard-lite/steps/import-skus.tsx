import { useState } from "react";
import { Button } from "@/components/ui/button";
import { importSkus, type ImportResult } from "../domain/sku-import";
import type { StepProps } from "./step";

export default function ImportSkus({ saved, change }: StepProps) {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  async function read(file?: File) {
    setResult(null); setError("");
    if (!file) return;
    if (file.size > 100000) { setError("The CSV must be under 100 KB."); return; }
    try { setResult(importSkus(await file.text(), saved.study.building.height)); }
    catch { setError("The file could not be read."); }
  }
  return (
    <section className="study-design-card">
      <h3>Import products from CSV</h3>
      <p className="study-note">Columns: name, width_in, depth_in, height_in, positions, optional weight_lb. Up to 30 products.</p>
      <input aria-label="Import SKU CSV" type="file" accept=".csv,text/csv" onChange={(e) => void read(e.target.files?.[0])} />
      {error && <p role="alert">{error}</p>}
      {result && <>
        {result.errors.map((e) => <p role="alert" key={e}>{e}</p>)}
        <ul>{result.products.map((p) => <li key={p.id}>{p.name}: {p.width} × {p.length} × {p.height} in, {p.demand} positions</li>)}</ul>
        <p className="study-note">Applying replaces the current products. Review the preview first.</p>
        <Button disabled={!!result.errors.length || !result.products.length} onClick={() => {
          change((s) => ({ ...s, study: { ...s.study, products: result.products }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, products: true } } }));
          setResult(null);
        }}>Use imported products</Button>
      </>}
    </section>
  );
}
