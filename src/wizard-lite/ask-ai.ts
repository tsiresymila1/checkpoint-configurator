import { lite, type Figures, type Rewritten } from "./api";
import type { Saved } from "./domain/types";

const figures = ({ study: { building: b, products }, lite: { kind, operation: o } }: Saved): Figures => ({
  building: kind, length_ft: b.length, width_ft: b.width, clear_height_ft: b.height,
  dock_doors: o.dockDoors, pallets_in_a_day: o.inbound, pallets_out_a_day: o.outbound, skus: o.skus, positions: products.reduce((n, p) => n + p.demand, 0),
  pallet_width_in: products[0].palletWidth, pallet_length_in: products[0].palletLength, pallet_height_in: products[0].height, pallet_weight_lb: products[0].weight,
});
/** The request rewritten in the phrases the rules read. What they would change is still shown before it is applied. */
export const figuresOf = (saved: Saved) => Object.values(figures(saved)).filter((v): v is number => typeof v === "number");
export const readWithAi = (text: string, saved: Saved): Promise<Rewritten> => lite.ask(text, figures(saved));
