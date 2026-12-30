import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import StudyNumber from "@/StudyNumber";
import type { Product } from "@/warehouse-study";
import { elevations } from "../domain/elevation";
import { setShare, shareOf } from "../domain/operation";
import type { Saved } from "../domain/types";
import SkuWizard from "./sku-wizard";
import ElevationView from "../elevation-view";
import OptionalNumber from "../optional-number";
import type { StepProps } from "./step";

const PALLETS = [["40", "48", "GMA / CHEP"], ["42", "42", "Telecom, paint"], ["48", "48", "Drums"], ["32", "48", "Euro"]] as const;
type Props = StepProps & { product: Product; part: "products" | "elevation"; setProducts: (edit: (s: Saved) => Product[]) => void };

/** One product: its pallet and how many, or the elevation it is stored in. */
export default function ProductCard({ saved, product: p, part, setProducts, ...props }: Props) {
  const { study } = saved,
    several = study.products.length > 1,
    options = study.system === "Single Selective" ? elevations(p, study.building.height).slice(0, 2) : [],
    size = `${p.palletWidth}x${p.palletLength}`;
  const edit = (values: Partial<Product>) => setProducts((s) => s.study.products.map((x) => (x.id === p.id ? { ...x, ...values } : x)));
  if (part === "elevation")
    return (
      <section className="study-item wl-product" aria-label={p.name}>
        {options.length ? (
          <div className="wl-elevations" role="group" aria-label={`Elevations of ${p.name}`}>
            {options.map((rack, i) => (
              <button key={rack.pallets} type="button" aria-pressed={p.rack?.pallets === rack.pallets} onClick={() => edit({ rack })}>
                <strong>Elevation {i + 1}: {rack.name.toLowerCase()}</strong>
                <ElevationView study={study} product={p} rack={rack} />
              </button>
            ))}
          </div>
        ) : study.system === "Single Selective" ? (
          <p role="alert">No elevation suits this pallet under a {study.building.height} ft roof. Lower the load or its weight.</p>
        ) : (
          <ElevationView study={study} product={p} />
        )}
        <p className="study-note">Preliminary sizes. An engineer confirms the frames and the beams.</p>
      </section>
    );
  return (
    <section className="study-item wl-product" aria-label={p.name}>
      <div className="wl-product-head">
        <Input aria-label="Product name" maxLength={40} value={p.name} onChange={(e) => edit({ name: e.target.value })} />
        {several && <Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`} onClick={() => setProducts((s) => s.study.products.filter((x) => x.id !== p.id))}><Trash2 size={15} /></Button>}
      </div>
      <div className="study-fields">
        <label className="study-field wl-wide">
          <span>Pallet</span>
          <Select aria-label="Pallet" value={PALLETS.some(([w, l]) => `${w}x${l}` === size) ? size : "other"}
            onValueChange={(v) => { const [w, l] = v.split("x").map(Number); if (w && l) edit({ width: w, palletWidth: w, length: l, palletLength: l }); }}
            options={[...PALLETS.map(([w, l, name]) => ({ value: `${w}x${l}`, label: `${w} × ${l} in, ${name}` })), { value: "other", label: "Another size" }]} />
        </label>
        <StudyNumber label="Pallet width" unit="in" value={p.palletWidth} min={10} max={120} onChange={(v) => edit({ palletWidth: v, width: v })} />
        <StudyNumber label="Pallet depth" unit="in" value={p.palletLength} min={10} max={120} onChange={(v) => edit({ palletLength: v, length: v })} />
        <StudyNumber label="Loaded height" unit="in" value={p.height} min={6} max={200} onChange={(height) => edit({ height })} />
        <OptionalNumber label="Loaded weight" unit="lb" value={p.weight} max={20000} onChange={(weight) => edit({ weight: weight || undefined })} />
        <StudyNumber label="Positions" value={p.demand} min={0} max={1000000} step={1} onChange={(demand) => edit({ demand })} />
        {several && <StudyNumber label="Share" unit="%" value={shareOf(study.products, p)} min={0} max={100} step={1} onChange={(v) => setProducts((s) => setShare(s.study.products, p.id, v))} />}
      </div>
      <SkuWizard {...props} saved={saved} product={p} />
      {!p.weight && <p className="study-note">Without a weight, the beams are sized for 2,000 lb and the truck is not checked.</p>}
    </section>
  );
}
