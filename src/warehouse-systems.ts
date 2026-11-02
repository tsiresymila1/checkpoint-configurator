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
    assumptions: ["Single-face rows with an adjacent access aisle."],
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
