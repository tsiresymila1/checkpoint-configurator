import { useRef, useState } from "react";
import PalletCalculator, { palletDefaults } from "@/PalletCalculator";
import { palletProductDefaults } from "@/features/projects/pallet-product";
import { skuSummary } from "@/features/projects/sku-products";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogBody } from "@/components/ui/dialog";
import type { Product } from "@/warehouse-study";
import type { StepProps } from "./step";

type Settings = typeof palletDefaults;
function fromProduct(p: Product): Settings {
  const base = structuredClone(palletDefaults);
  return { ...base, fullLoad: true, quantityMode: "manual", quantity: 1, overhang: true, allowance: 150,
    p: { ...base.p, width: p.width * 25.4, length: p.length * 25.4,
      palletWidth: p.palletWidth * 25.4, palletLength: p.palletLength * 25.4,
      height: Math.max(1, p.height * 25.4 - base.p.palletHeight),
      weight: Math.max(0.001, (p.weight ?? 1500) * 0.45359237 - base.p.palletWeight), layers: 1 } };
}

export default function SkuWizard({ saved, change, product }: StepProps & { product: Product }) {
  const [open, setOpen] = useState(false);
  const [valid, setValid] = useState(false);
  const latest = useRef<Settings | null>(null);
  const initial = useRef<Settings>(fromProduct(product));
  function start() {
    const stored = saved.lite.skuSettings?.[product.id];
    const values = stored && palletProductDefaults(stored);
    const summary = stored && skuSummary({ id: product.id, name: product.name, sku: product.name, settings: stored });
    const matches = values && summary && ["width", "length", "height", "palletWidth", "palletLength"].every((key) =>
      Math.abs(Number(values[key as keyof Product]) - Number(product[key as keyof Product])) < 0.02
    ) && Math.abs(Math.round(summary.weight / 0.45359237) - (product.weight ?? 0)) <= 1;
    initial.current = matches && stored ? stored : fromProduct(product);
    latest.current = null; setValid(false); setOpen(true);
  }
  function save() {
    const settings = latest.current;
    if (!settings) return;
    const values = palletProductDefaults(settings);
    const summary = skuSummary({ id: product.id, name: product.name, sku: product.name, settings });
    if (!values || !summary) return;
    change((s) => ({
      ...s,
      study: { ...s.study, products: s.study.products.map((p) => p.id === product.id ? { ...p, ...values, weight: Math.round(summary.weight / 0.45359237) } : p) },
      lite: { ...s.lite, skuSettings: { ...s.lite.skuSettings, [product.id]: settings }, confirmed: { ...s.lite.confirmed, products: true } },
    }));
    setOpen(false);
  }
  return <>
    <Button variant="outline" onClick={start}>Open SKU Wizard</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="modal" style={{ maxWidth: "min(1100px, 95vw)", maxHeight: "92vh" }}>
        <DialogHeader><DialogTitle>SKU Wizard · {product.name}</DialogTitle><DialogDescription>Configure the pallet load, then save it to this product.</DialogDescription></DialogHeader>
        <DialogBody style={{ overflowY: "auto" }}>
          {open && <PalletCalculator initialSettings={initial.current} persistLocally={false} productName={product.name}
            onSettingsChange={(v) => { latest.current = v; }} onValidityChange={setValid} />}
        </DialogBody>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!valid} onClick={save}>Save to product</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
