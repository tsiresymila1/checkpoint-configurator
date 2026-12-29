import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { product } from "@/warehouse-study";
import { withElevation } from "../domain/elevation";
import { shareTarget } from "../domain/operation";
import type { Saved } from "../domain/types";
import DescribeNeed from "./describe-need";
import ImportSkus from './import-skus';
import ProductCard from "./product-card";
import { fmt, type StepProps } from "./step";

export default function ProductStep(props: StepProps) {
  const [active, setActive] = useState<string | null>(null);
  const [tab, setTab] = useState<"describe" | "import" | "products">("describe");
  const { saved, change } = props,
    { study, lite } = saved,
    total = study.products.reduce((n, p) => n + p.demand, 0),
    target = lite.operation.targetPositions;
  const setProducts = (edit: (s: Saved) => Saved["study"]["products"], values: Partial<Saved["lite"]["operation"]> = {}) =>
    change((s) => ({ ...s, study: { ...s.study, products: edit(s) }, lite: { ...s.lite, operation: { ...s.lite.operation, ...values }, confirmed: { ...s.lite.confirmed, products: true } } }));
  return (
    <>
      <nav className="wl-subtabs" role="tablist" aria-label="Pallet details">
        <button type="button" role="tab" aria-selected={tab === "describe"} onClick={() => setTab("describe")}>Describe</button>
        <button type="button" role="tab" aria-selected={tab === "import"} onClick={() => setTab("import")}>Import CSV</button>
        <button type="button" role="tab" aria-selected={tab === "products"} onClick={() => setTab("products")}>Products ({study.products.length})</button>
      </nav>
      {target !== undefined && target !== total && (
        <div className="study-design-card" role="status">
          <p className="study-note">The products add up to {fmt(total)} positions; {fmt(target)} were asked in Operation.</p>
          <div className="study-design-actions">
            <Button onClick={() => setProducts((s) => shareTarget(s.study.products, target))}>Use {fmt(target)}</Button>
            <Button variant="outline" onClick={() => setProducts((s) => s.study.products, { targetPositions: total })}>Keep {fmt(total)}</Button>
          </div>
        </div>
      )}
      {tab === "describe" && <DescribeNeed {...props} />}
      {tab === "import" && <ImportSkus {...props} />}
      {tab === "products" && <>
      <div className="wl-product-tabs" role="group" aria-label="Products">
        {study.products.map((p) => <button key={p.id} type="button" aria-pressed={(study.products.find((x) => x.id === active) ?? study.products[0])?.id === p.id} onClick={() => setActive(p.id)}>{p.name || "Product"}</button>)}
      </div>
      {study.products.filter((p) => p.id === (study.products.find((x) => x.id === active) ?? study.products[0])?.id).map((p) => <ProductCard key={p.id} {...props} product={p} setProducts={setProducts} />)}
      {study.products.length < 30 && (
        <Button variant="outline" onClick={() => { const next = withElevation({ ...product(), name: `Product ${study.products.length + 1}`, height: 60, demand: 0 }, study.building.height); setActive(next.id); setProducts((s) => [...s.study.products, next]); }}>
          <Plus size={14} /> Add a product
        </Button>
      )}
      </>}
    </>
  );
}
