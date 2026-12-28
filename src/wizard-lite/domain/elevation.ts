import { briefFromProject, designVariants } from "../../features/system-configurator/agents/pipeline.ts";
import { rackOf } from "../../warehouse-link.ts";
import { layout, levelPitch, rackShelves, trucks, type Product, type Rack, type Study } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";

const NAMES = { 1: "One pallet wide", 2: "Two pallets wide", 3: "Three pallets wide" } as const;

/** The elevations that pass the checks for this pallet under this roof, the usual two pallets wide first. */
export function elevations(p: Product, clearHeight: number): Rack[] {
  const load = {
    id: p.id, name: p.name, h: p.height, wt: p.weight || rules.palletWeight.value,
    l: Math.max(p.length, p.palletLength), w: Math.max(p.width, p.palletWidth),
  };
  return designVariants(briefFromProject([load], clearHeight * 12)).map((v) => rackOf({ id: `lite-${v.pallets}`, name: NAMES[v.pallets], config: v.proposal.config }, [load]));
}

/** The product with an elevation that suits it as it is now: the width chosen before, or the first that passes. */
export function withElevation(p: Product, clearHeight: number, pallets = p.rack?.pallets): Product {
  const options = elevations(p, clearHeight),
    rack = options.find((r) => r.pallets === pallets) ?? options[0];
  const { rack: _, ...bare } = p;
  return rack ? { ...bare, rack } : bare;
}

/** What is drawn for a product: the height of each level (ft) and the pallets on it, as in the layout. */
export function elevationOf(study: Study, p: Product, rack = p.rack) {
  const lift = trucks.find((t) => t.id === study.truck)!.lift;
  if (study.system === "Single Selective" && rack) {
    const shelves = rackShelves({ ...p, rack }, study.building.height, lift);
    return { levels: shelves.map((s) => s.y).slice(0, p.levels || undefined), pallets: rack.pallets, width: (rack.beam + rack.post) / 12, floor: rack.floor };
  }
  const bay = layout(study).bays.find((b) => b.productId === p.id),
    pallets = bay?.palletsAcross ?? 2,
    pitch = levelPitch(p, study.system);
  return { levels: Array.from({ length: bay?.levels ?? 0 }, (_, i) => i * pitch), pallets, width: bay ? (bay.turned ? bay.width : bay.depth) : (pallets * (Math.max(p.width, p.palletWidth) + 6)) / 12, floor: true };
}
