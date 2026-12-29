import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogBody } from "@/components/ui/dialog";
import type { Product } from "@/warehouse-study";
import { withElevation } from "../domain/elevation";
import ElevationView from "../elevation-view";
import type { StepProps } from "./step";

export default function SkuWizard({ saved, change, product }: StepProps & { product: Product }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(product);
  const [weight, setWeight] = useState("");
  const height = saved.study.building.height;
  const options = open ? withElevation(draft, height) : draft;
  const valid = draft.palletWidth >= 6 && draft.palletWidth <= 200 && draft.palletLength >= 6 && draft.palletLength <= 200 && draft.height >= 6 && draft.height <= 200 && (!weight || (+weight > 0 && +weight <= 20000));
  function start() {
    setDraft({ ...product });
    setWeight(product.weight ? String(product.weight) : "");
    setOpen(true);
  }
  function save() {
    if (!valid) return;
    change((s) => {
      const settings = { ...s.lite.skuSettings };
      delete settings[product.id];
      const updated = { ...draft, weight: weight ? Number(weight) : undefined };
      return { ...s, study: { ...s.study, products: s.study.products.map((p) => p.id === product.id ? withElevation(updated, height) : p) },
        lite: { ...s.lite, skuSettings: settings, confirmed: { ...s.lite.confirmed, products: true } } };
    });
    setOpen(false);
  }
  const field = (label: string, value: number, update: (n: number) => void) => (
    <label className="study-field"><span>{label} (in)</span>
      <input className="wl-sku-input" type="number" min={6} max={200} value={value || ""} onChange={(e) => update(Number(e.target.value))} />
    </label>
  );
  return <>
    <Button variant="outline" onClick={start}>Open SKU Wizard</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="wl-sku-dialog">
        <DialogHeader><DialogTitle>SKU Wizard · {product.name}</DialogTitle><DialogDescription>Pallet dimensions and load.</DialogDescription></DialogHeader>
        <DialogBody className="wl-sku-body">
          <div className="wl-sku-fields">
            {field("Pallet width", draft.palletWidth, (v) => setDraft({ ...draft, width: v, palletWidth: v }))}
            {field("Pallet depth", draft.palletLength, (v) => setDraft({ ...draft, length: v, palletLength: v }))}
            {field("Loaded height", draft.height, (v) => setDraft({ ...draft, height: v }))}
            <label className="study-field"><span>Loaded weight (lb, optional)</span><input className="wl-sku-input" type="number" min={1} max={20000} value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
          </div>
          {valid && options.rack ? <div className="wl-sku-preview"><strong>Proposed elevation</strong><ElevationView study={saved.study} product={options} /></div> : <p className="study-note">No elevation available for these dimensions.</p>}
        </DialogBody>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!valid} onClick={save}>Save to product</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}