/** The figures behind every proposal, in one place. `by` says who gave them; "assumption" is still to be confirmed by
 *  Checkpoint and is shown as such on the screen. */
type Rule<T> = { value: T; by: "Checkpoint" | "assumption" };

export const rules = {
  /** The usual economical column spacing, and the most on the long side of a bay (ft). */
  gridSpacing: { value: 30, by: "Checkpoint" },
  gridMost: { value: 40, by: "Checkpoint" },
  /** Kept free along the walls of a food warehouse (ft). */
  foodClearance: { value: 1.5, by: "Checkpoint" },
  /** Length for one of width, when only the area is known. */
  shape: { value: 1.5, by: "assumption" },
  /** Floor kept to prepare one truck (sqft), and the depth of the staging area (ft). */
  stagingPerDoor: { value: 600, by: "assumption" },
  stagingDepth: { value: { least: 20, usual: 40, most: 60 }, by: "assumption" },
  /** Width of the wall one dock door takes (ft). */
  doorWidth: { value: 12, by: "assumption" },
  /** Side of a steel column for a clear height up to so many feet (in). */
  columnSize: { value: [{ upTo: 24, inches: 10 }, { upTo: 32, inches: 12 }, { upTo: 40, inches: 14 }, { upTo: Infinity, inches: 16 }], by: "assumption" },
  /** Shares of the building, with the least and the most (sqft). */
  office: { value: { share: 0.05, least: 500, most: 5000 }, by: "assumption" },
  mechanical: { value: { share: 0.01, least: 200, most: 600 }, by: "assumption" },
  picking: { value: { share: 0.1, least: 1000, most: 20000 }, by: "assumption" },
  packing: { value: { share: 0.05, least: 600, most: 10000 }, by: "assumption" },
  /** Hours a day the pallets move, when nothing is said. */
  hours: { value: 8, by: "assumption" },
  /** Fewer pallets than this for each product, and the pallet behind is often another product. */
  deepPallets: { value: 4, by: "assumption" },
  /** Share of the positions moved in a day from which every pallet should be reached directly. */
  busyShare: { value: 0.1, by: "assumption" },
  /** Pallets in and out a day from which a shuttle or an automated system deserves a study. */
  intensive: { value: 1000, by: "assumption" },
  /** Pallet weight used to size the beams when it is not known (lb). */
  palletWeight: { value: 2000, by: "assumption" },
} satisfies Record<string, Rule<unknown>>;
