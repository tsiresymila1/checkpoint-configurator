export type SystemRules = {
  palletsDeep: number;
  rotation: "Direct" | "LIFO" | "FIFO" | "Managed";
  accessSides: 1 | 2;
  trucks: string[];
  mechanism: "beam" | "cart" | "drive" | "roller" | "shuttle2" | "shuttle4";
  singleChannel: boolean;
  crossTransfer: boolean;
  incline?: number;
  assumptions: string[];
};

// Concept choices, not manufacturer specifications. Each installed system needs engineering review.
export const storageRules: Record<string, SystemRules> = {
  "4 Way Shuttle": {
    palletsDeep: 8,
    rotation: "Managed",
    accessSides: 1,
    trucks: ["counter", "single"],
    mechanism: "shuttle4",
    singleChannel: true,
    crossTransfer: true,
    assumptions: [
      "Eight storage positions per depth lane in two groups of four; the middle transfer lane stores no pallets.",
      "Transfer lane width is max(4 ft, pallet depth pitch), repeated through the row at every level.",
      "Concept lift and two-axis rail network only; scheduling, FIFO guarantees and traffic routing are not simulated.",
      "Forklifts feed the interface at ground level. Truck fleet and rates exclude shuttle cars, lifts, conveyors and control software.",
    ],
  },
  "2 Way Shuttle": {
    palletsDeep: 8,
    rotation: "LIFO",
    accessSides: 1,
    trucks: ["counter", "single"],
    mechanism: "shuttle2",
    singleChannel: true,
    crossTransfer: false,
    assumptions: [
      "Eight pallets per one-axis shuttle channel, one SKU per channel, front-only LIFO access.",
      "Ground-level interface with a conceptual lift at each product block; forklift lift reach is not used for upper rack levels.",
      "Shuttles, lifts and interfaces are schematic. Fleet and truck costs cover feeding forklifts only; shuttle throughput, quantities and automation costs require separate sizing.",
    ],
  },
  "Pallet Flow": {
    palletsDeep: 4,
    rotation: "FIFO",
    accessSides: 2,
    trucks: ["counter", "single"],
    mechanism: "roller",
    singleChannel: true,
    crossTransfer: false,
    incline: 0.02,
    assumptions: [
      "Four pallets per lane with separate loading and unloading aisles; one SKU per lane.",
      "Illustrative 2% roller incline; the rise is added to each level pitch.",
      "Both aisles are reserved in the building footprint; roller braking and pallet compatibility are not engineered.",
    ],
  },
  "Drive In": {
    palletsDeep: 5,
    rotation: "LIFO",
    accessSides: 1,
    trucks: ["counter"],
    mechanism: "drive",
    singleChannel: true,
    crossTransfer: false,
    assumptions: [
      "Five pallets per channel with one SKU per channel and front-only access.",
      "Counter Balance is the only allowed truck in this conservative concept.",
      "Truck entry is represented by open channel fronts and side support rails. Vehicle envelope, overhead guard and guide clearance require an engineering check.",
    ],
  },
  "Push Back": {
    palletsDeep: 3,
    rotation: "LIFO",
    accessSides: 1,
    trucks: ["counter", "single"],
    mechanism: "cart",
    singleChannel: true,
    crossTransfer: false,
    incline: 0.02,
    assumptions: [
      "Three pallets per depth lane, one SKU per lane and access from one side.",
      "Illustrative 2% track incline; the rise is added to each level pitch.",
      "Carts and gravity return are represented schematically; braking, loads and actual cycle times are not calculated.",
    ],
  },
  "Single Selective": {
    palletsDeep: 1,
    rotation: "Direct",
    accessSides: 1,
    trucks: ["counter", "single", "double", "vna"],
    mechanism: "beam",
    singleChannel: false,
    crossTransfer: false,
    assumptions: [
      "Back-to-back rack faces with shared service aisles. Rows are assigned to the product with the largest unmet demand.",
      "Each pallet shows its width to the aisle. Beams are standard lengths holding the pallets with 4 in clearances; frames are 42 in deep for a 48 in pallet; bays of a row share their frames.",
      "Rows back to back keep 6 in between their loads; the aisle is measured between loads.",
      "Column exclusions apply to bays. Service aisles are shifted away from column lines; engineering access and end connections still require review.",
    ],
  },
  "Double Deep": {
    palletsDeep: 2,
    rotation: "LIFO",
    accessSides: 1,
    trucks: ["double"],
    mechanism: "beam",
    singleChannel: false,
    crossTransfer: false,
    assumptions: [
      "Two physical pallet positions in depth; Double Reach only in this concept.",
      "Same SKU in each depth lane; rear pallets require the front position to be cleared.",
    ],
  },
};
