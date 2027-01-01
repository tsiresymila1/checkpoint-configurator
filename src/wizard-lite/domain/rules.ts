/** The figures behind every proposal, in one place: change one here and every step follows. `by` says who gave it;
 *  "published" comes from an engineering reference that Checkpoint has not confirmed for this use; "assumption" is still to be confirmed by Checkpoint and is shown as such on the screen and in the report. */
export type Rule<T> = { value: T; by: "Checkpoint" | "assumption" | "published"; source: string; /** When it was given or chosen. */ on: string; /** The rule in words, with its value. */ says: (value: T) => string };

const n = (v: number) => v.toLocaleString("en-CA");
const rule = <T,>(value: T, by: Rule<T>["by"], source: string, on: string, says: Rule<T>["says"]): Rule<T> => ({ value, by, source, on, says });
const checkpoint = <T,>(value: T, says: Rule<T>["says"]) => rule(value, "Checkpoint", "Given by Checkpoint at the project meeting", "2026-12", says);
const assumed = <T,>(value: T, says: Rule<T>["says"], source = "Working value of the tool") => rule(value, "assumption", source, "2026-12", says);

const published = <T,>(value: T, source: string, says: Rule<T>["says"]) => rule(value, "published", source, "2027-01", says);

type Share = { share: number; least: number; most: number };
const shareOf = (what: string) => (v: Share) => `${what}: ${v.share * 100} % of the building, from ${n(v.least)} to ${n(v.most)} sqft`;

export const rules = {
  /** The usual economical column spacing, and the most on the long side of a bay (ft). */
  gridSpacing: checkpoint(30, (v) => `Economical column spacing: ${v} ft`),
  gridMost: checkpoint(40, (v) => `Largest column spacing, on one side only: ${v} ft`),
  /** Closer columns than this cost too much steel to be worth proposing (ft). */
  gridLeast: assumed(25, (v) => `Smallest column spacing proposed: ${v} ft`),
  /** Kept free along the walls of a food warehouse (ft). */
  foodClearance: checkpoint(1.5, (v) => `Free along the walls of a food warehouse: ${v * 12} in`),
  /** Length for one of width, when only the area is known. */
  shape: assumed(1.5, (v) => `Building ${v} times as long as wide, when only its area is known`),
  /** Floor kept to prepare one truck (sqft), and the depth of the staging area (ft). */
  stagingPerDoor: assumed(600, (v) => `Staging for each dock door: ${v} sqft`),
  stagingDepth: assumed({ least: 20, usual: 40, most: 60 }, (v) => `Depth of the staging area: ${v.usual} ft, from ${v.least} to ${v.most} ft`),
  /** Width of the wall one dock door takes (ft). */
  doorWidth: assumed(12, (v) => `Wall taken by one dock door: ${v} ft`),
  /** Side of a steel column for a clear height up to so many feet (in). */
  columnSize: assumed([{ upTo: 24, inches: 10 }, { upTo: 32, inches: 12 }, { upTo: 40, inches: 14 }, { upTo: Infinity, inches: 16 }], (v) => `Steel columns: ${v.map((x) => `${x.inches} in ${x.upTo === Infinity ? "above" : `up to ${x.upTo} ft`}`).join(", ")}`),
  /** Shares of the building, with the least and the most (sqft). */
  office: assumed({ share: 0.05, least: 500, most: 5000 }, shareOf("Office")),
  mechanical: assumed({ share: 0.01, least: 200, most: 600 }, shareOf("Mechanical and electrical")),
  picking: assumed({ share: 0.1, least: 1000, most: 20000 }, shareOf("Picking")),
  packing: assumed({ share: 0.05, least: 600, most: 10000 }, shareOf("Packing")),
  /** Hours a day the pallets move, when nothing is said. */
  hours: assumed(8, (v) => `Hours of work a day, when not given: ${v}`),
  /** Fewer pallets than this for each product, and the pallet behind is often another product. */
  deepPallets: assumed(4, (v) => `Pallets of one product needed for double deep: ${v}`),
  /** Share of the positions moved in a day from which every pallet should be reached directly. */
  busyShare: assumed(0.1, (v) => `Double deep left out when ${v * 100} % of the positions move each day`),
  /** Share of the possible positions under which a building is called too large. */
  largeUnder: published(0.65, "Umbrex, Warehouse Utilization Rate: 75 to 90 % is usual, under 65 % is low", (v) => `Building too large when under ${v * 100} % of its positions are needed`),
  /** Pallets in and out a day from which a shuttle or an automated system deserves a study. */
  intensive: assumed(1000, (v) => `Automated system worth a study from ${n(v)} pallets a day`),
  /** The first look at the slab: see slab-method.ts. */
  slabStrength: assumed(3000, (v) => `Concrete of the slab, when not known: ${n(v)} psi`),
  /** Lower ends of the ranges given for each kind of ground (pci). */
  groundStiffness: published({ clay: 75, sand: 130, gravel: 180 }, "DoD, Floor Slabs for DoD Facilities (UFC), 2025", (v) => `Ground under the slab: clay or silt ${v.clay}, silty sand ${v.sand}, clean sand and gravel ${v.gravel} pci`),
  groundUnknown: assumed(50, (v) => `Ground under the slab, when not known: ${v} pci`),
  basePlate: assumed(4, (v) => `Base plates of the racks, when not known: ${v} × ${v} in`),
  postsApart: assumed(12, (v) => `Posts of two rows back to back: ${v} in apart`),
  /** Strength in bending, as a multiple of the square root of the strength, and the factor it is divided by. */
  slabSafety: published({ usual: { strength: 7.5, factor: 2 }, least: { strength: 9, factor: 1.4 } }, "DoD UFC Floor Slabs 2025, and ACI 360R-10 example A1.3", (v) => `Slab in bending: ${v.usual.strength} √f'c over ${v.usual.factor} looks favourable; beyond ${v.least.strength} √f'c over ${v.least.factor} it is unlikely to do`),
  rackWeight: assumed(0.05, (v) => `Weight of the racks themselves: ${v * 100} % of the pallets on them`),
  /** Pallet weight used to size the beams when it is not known (lb). */
  palletWeight: assumed(2000, (v) => `Pallet weight used for the beams, when not given: ${n(v)} lb`),
};

export type RuleLine = { says: string; by: Rule<unknown>["by"]; source: string; on: string };
const ORDER = ["assumption", "published", "Checkpoint"];
export const byWords = { assumption: "Assumption", published: "Published", Checkpoint: "Checkpoint" } as const;
/** Every rule in words, those to be confirmed first. */
export const ruleLines = (): RuleLine[] =>
  Object.values(rules as unknown as Record<string, Rule<unknown>>)
    .map(({ value, says, by, source, on }) => ({ says: says(value), by, source, on }))
    .sort((a, b) => ORDER.indexOf(a.by) - ORDER.indexOf(b.by));
