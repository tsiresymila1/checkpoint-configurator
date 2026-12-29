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
  const { saved, change } = props,
    { study, lite } = saved,
    total = study.products.reduce((n, p) => n + p.demand, 0),
    target = lite.operation.targetPositions;
  const setProducts = (edit: (s: Saved) => Saved["study"]["products"], values: Partial<Saved["lite"]["operation"]> = {}) =>
    change((s) => ({ ...s, study: { ...s.study, products: edit(s) }, lite: { ...s.lite, operation: { ...s.lite.operation, ...values }, confirmed: { ...s.lite.confirmed, products: true } } }));
  return (
    <>
      <DescribeNeed {...props} />
      <ImportSkus {...props} />
      {target !== undefined && target !== total && (
        <div className="study-design-card" role="status">
          <p className="study-note">The products add up to {fmt(total)} positions; {fmt(target)} were asked in Operation.</p>
          <div className="study-design-actions">
            <Button onClick={() => setProducts((s) => shareTarget(s.study.products, target))}>Use {fmt(target)}</Button>
            <Button variant="outline" onClick={() => setProducts((s) => s.study.products, { targetPositions: total })}>Keep {fmt(total)}</Button>
          </div>
        </div>
      )}
      {study.products.map((p) => <ProductCard key={p.id} {...props} product={p} setProducts={setProducts} />)}
      {study.products.length < 3 && (
        <Button variant="outline" onClick={() => setProducts((s) => [...s.study.products, withElevation({ ...product(), name: `Product ${"ABC"[s.study.products.length]}`, height: 60, demand: 0 }, s.study.building.height)])}>
          <Plus size={14} /> Add a product
        </Button>
      )}
    </>
  );
}
