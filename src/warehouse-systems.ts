export type SystemRules = {
  palletsDeep: number;
  rotation: "Direct" | "LIFO" | "FIFO" | "Managed";
  accessSides: 1 | 2;
  trucks: string[];
  mechanism: "beam" | "cart" | "drive" | "roller" | "shuttle2" | "shuttle4";
  singleChannel: boolean;
  crossTransfer: boolean;
  assumptions: string[];
};

// Concept choices, not manufacturer specifications. Each installed system needs engineering review.
export const storageRules: Record<string, SystemRules> = {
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
