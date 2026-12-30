import { applications, withApplication } from "./applications.ts";
import { ask } from "./ask.ts";
import { fresh } from "./saved.ts";
import type { Saved } from "./types.ts";
import { proposeZones } from "./zones.ts";

const NEED = "new building, 420 x 240 ft, 32 ft clear, 12 dock doors, 3pl, 700 skus, 350 pallets in a day, 380 pallets out a day, 40 x 48 pallets, 60 in high, 2,000 lb, 3,600 positions";
export const exampleTitles = { customer: "Fictional customer", location: "Laval, Quebec" };

/** A made-up project with every step filled in, to show the tool or to learn it. It is read from a sentence, as an agent would type it. */
export function example(): Saved {
  const start = ask(NEED, fresh())!.apply(fresh()),
    operation = { ...start.lite.operation, picking: true, packing: true },
    study = withApplication({ ...start.study, zones: proposeZones(start.study.building, operation).values }, applications.find((a) => a.id === "selective-reach")!);
  return { ...start, name: "Example project", study, lite: { ...start.lite, postalCode: "H7L 1A1", operation, slab: { thickness: 8 }, confirmed: { building: true, grid: true, zones: true, products: true } } };
}
