import {
  activity,
  fitLevels,
  fleet,
  layout,
  levelPitch,
  trucks,
  type Study,
} from "./warehouse-study.ts";

export type StudyStage =
  "building" | "product" | "operation" | "mhe" | "storage";
export type PreviewBox = {
  name: string;
  position: [number, number, number];
  size: [number, number, number];
  color: string;
  shape?: "wheel" | "rounded";
  rotation?: [number, number, number];
  opacity?: number;
  metalness?: number;
  vehicle?: number;
  productId?: string;
};
export type MheRoute = {
  id: number;
  x: number;
  start: number;
  end: number;
  originZ: number;
};
export const productColors = ["#bd996a", "#6f9f99", "#7e99b1", "#b29baf"];

// shortcut: illustrative vehicles and straight paths; manufacturer models are needed for swept-path validation.
export function stagePreview(study: Study, stage: StudyStage) {
  const boxes: PreviewBox[] = [],
    b = study.building;
  const routes: MheRoute[] = [];
  let productId: string | undefined;
  function box(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    detail: Partial<PreviewBox> = {},
  ) {
    boxes.push({
      name,
      ...(productId ? { productId } : {}),
      position: [x, y, z],
      size: [w, h, d],
      color,
      ...detail,
    });
  }
  function wheel(
    x: number,
    y: number,
    z: number,
    diameter: number,
    width: number,
  ) {
    box("Tyre", x, y, z, width, diameter, diameter, "#263137", {
      shape: "wheel",
      rotation: [0, 0, Math.PI / 2],
    });
    box(
      "Wheel hub",
      x,
      y,
      z,
      width + 0.06,
      diameter * 0.48,
      diameter * 0.48,
      "#a5afb2",
      { shape: "wheel", rotation: [0, 0, Math.PI / 2], metalness: 0.65 },
    );
  }
  if (stage === "product") {
    const widths = study.products.map(
      (p) => Math.max(p.width, p.palletWidth) / 12,
    );
    let x =
      b.width / 2 -
      (widths.reduce((a, w) => a + w, 0) + Math.max(0, widths.length - 1) * 8) /
        2;
    for (const [i, p] of study.products.entries()) {
      productId = p.id;
      const pw = p.palletWidth / 12,
        pl = p.palletLength / 12;
      const w = p.width / 12,
        d = p.length / 12,
        h = p.height / 12;
      const cx = x + widths[i] / 2,
        z = b.length / 2;
      // Automatic levels (0) show what the clear height and the truck's reach allow.
      const possible = Math.max(
          0,
          Math.floor((b.height - 2) / levelPitch(p, study.system)),
        ),
        lift = trucks.find((t) => t.id === study.truck)?.lift ?? Infinity,
        levels = fitLevels(p, possible, study.system, lift, 0);
      const stacks = Math.min(4, Math.max(1, Math.round(levels)));
      for (let stack = 0; stack < stacks; stack++) {
        const base = stack * (h + 0.5),
          prefix = `${p.name}: `;
        for (const side of [-1, 0, 1]) {
          box(
            prefix + "pallet runner",
            cx + side * pw * 0.38,
            base + 0.2,
            z,
            pw * 0.12,
            0.28,
            pl,
            "#99754d",
          );
          box(
            prefix + "bottom board",
            cx,
            base + 0.04,
            z + side * pl * 0.4,
            pw,
            0.08,
            pl * 0.16,
            "#aa875b",
          );
        }
        for (let slat = 0; slat < 7; slat++)
          box(
            prefix + "deck board",
            cx,
            base + 0.44,
            z - pl / 2 + ((slat + 0.5) * pl) / 7,
            pw,
            0.12,
            (pl / 7) * 0.8,
            "#ba9869",
          );
        const rows = Math.min(6, Math.max(1, Math.ceil(h / 1.5)));
        for (let row = 0; row < rows; row++)
          for (const side of [-1, 1])
            for (const end of [-1, 1]) {
              box(
                prefix + "carton",
                cx + (side * w) / 4,
                base + 0.5 + ((row + 0.5) * h) / rows,
                z + (end * d) / 4,
                Math.max(0.02, w / 2 - 0.035),
                Math.max(0.02, h / rows - 0.035),
                Math.max(0.02, d / 2 - 0.035),
                productColors[i % 4],
              );
            }
        box(
          prefix + "wrap",
          cx,
          base + 0.5 + h / 2,
          z,
          w + 0.015,
          h,
          d + 0.015,
          "#e9efed",
          { opacity: 0.1 },
        );
        for (const side of [-1, 1]) {
          box(
            prefix + "strap",
            cx + side * w * 0.3,
            base + 0.5 + h / 2,
            z + d / 2 + 0.018,
            0.055,
            h,
            0.02,
            "#52656c",
          );
          box(
            prefix + "top strap",
            cx + side * w * 0.3,
            base + 0.5 + h + 0.01,
            z,
            0.055,
            0.025,
            d,
            "#52656c",
          );
        }
        box(
          prefix + "label",
          cx,
          base + 0.5 + h * 0.55,
          z + d / 2 + 0.025,
          Math.min(0.9, w * 0.35),
          Math.min(0.6, h * 0.3),
          0.025,
          "#f4f3e9",
        );
      }
      x += widths[i] + 8;
    }
  }
  productId = undefined;
  if (stage === "operation") {
    const flow = activity(study);
    for (const [i, rate] of [flow.inbound, flow.outbound].entries()) {
      if (rate <= 0) continue;
      const x = b.width * 0.5 + (i === 0 ? -12 : 12),
        z = -29;
      const color = i === 0 ? "#467e83" : "#b79258";
      box(
        i === 0 ? "Receiving dock" : "Dispatch dock",
        x,
        6.5,
        0.1,
        10,
        13,
        0.3,
        "#586f77",
        { metalness: 0.4 },
      );
      for (let rib = 0; rib < 10; rib++)
        box(
          "Dock door seam",
          x,
          0.8 + rib * 1.2,
          0.3,
          9.5,
          0.035,
          0.04,
          "#91a1a5",
        );
      for (const side of [-1, 1])
        box("Dock bumper", x + side * 5.5, 2, -0.25, 0.7, 4, 0.7, "#263137");
      box("Trailer chassis", x, 3, z, 8, 0.7, 53, "#45565e", {
        metalness: 0.6,
      });
      box("Trailer", x, 8.8, z, 8.5, 10.5, 53, "#e0e5e3", {
        shape: "rounded",
        metalness: 0.2,
      });
      for (const side of [-1, 1]) {
        box("Trailer rail", x + side * 4.3, 4, z, 0.12, 0.35, 53, "#9ba8ab", {
          metalness: 0.7,
        });
        for (let rib = 0; rib < 25; rib++)
          box(
            "Trailer rib",
            x + side * 4.27,
            9,
            z - 25 + rib * 2.1,
            0.04,
            9,
            0.045,
            "#b7c1c2",
          );
        for (const axleZ of [z + 18, z + 23, z - 24, z - 28, z - 39])
          wheel(x + side * 4, 1.65, axleZ, 3.3, 1.25);
        box("Side mirror", x + side * 4.7, 8, z - 37, 0.6, 1.3, 0.6, "#45565e");
        box(
          "Cab side window",
          x + side * 4.04,
          8,
          z - 35.5,
          0.08,
          3.2,
          4.8,
          "#294957",
          { metalness: 0.25 },
        );
        box("Step", x + side * 4.2, 2.9, z - 36, 0.8, 0.45, 4, "#a7b0b1", {
          metalness: 0.7,
        });
        box(
          "Headlight",
          x + side * 2.8,
          4.4,
          z - 42.55,
          1.5,
          0.8,
          0.15,
          "#f4e9c5",
        );
      }
      box("Cab", x, 6.2, z - 34, 8, 9.2, 13, color, {
        shape: "rounded",
        metalness: 0.3,
      });
      box("Bonnet", x, 4.9, z - 40, 7.5, 4.3, 5, color, {
        shape: "rounded",
        metalness: 0.3,
      });
      box("Windshield", x, 8.1, z - 40.55, 6.7, 3, 0.1, "#294957", {
        metalness: 0.25,
      });
      box("Grille", x, 4.4, z - 42.6, 3.7, 2, 0.15, "#45565e", {
        metalness: 0.7,
      });
      box("Bumper", x, 2.8, z - 42.8, 8.3, 0.7, 0.4, "#a7b0b1", {
        metalness: 0.7,
      });
    }
  }
  if (stage === "mhe") {
    const truck = trucks.find((t) => t.id === study.truck) ?? trucks[1];
    const count = Math.min(6, fleet(activity(study).peak, truck).count);
    const aisles = layout(study).accessAisles;
    for (let i = 0; i < count; i++) {
      const aisle = aisles[i % Math.max(1, aisles.length)];
      const x = aisle
        ? aisle.x + aisle.width / 2
        : b.width * (0.2 + (i % 3) * 0.3);
      const z = aisle
        ? aisle.z +
          aisle.depth *
            (0.2 +
              Math.floor(i / Math.max(1, aisles.length)) * 0.15 +
              (i % 3) * 0.2)
        : b.length * (0.3 + Math.floor(i / 3) * 0.4);
      const start = boxes.length,
        mast = Math.min(b.height - 1, (truck.lift / 12) * 0.65);
      const reach = truck.id === "double" ? 7 : truck.id === "vna" ? 6 : 4;
      const color = ["#dfb44e", "#cda043", "#bd8b35", "#aa7b30"][
        trucks.indexOf(truck)
      ];
      const width = truck.id === "vna" ? 4.2 : 5;
      box(`${truck.name}: body`, 0, 2.4, 0, width, 3.2, 6.5, color, {
        shape: "rounded",
        metalness: 0.2,
      });
      box("Counterweight", 0, 2.9, 2.7, width, 3, 1.6, color, {
        shape: "rounded",
        metalness: 0.2,
      });
      box("Floor plate", 0, 1.6, -1, width, 0.25, 4.5, "#45565e", {
        metalness: 0.5,
      });
      box("Seat cushion", 0, 4.4, 0.6, 2.3, 0.55, 2.3, "#263137", {
        shape: "rounded",
      });
      box("Seat back", 0, 5.4, 1.5, 2.3, 2, 0.4, "#263137", {
        shape: "rounded",
      });
      box("Steering column", 0, 4.6, -1.4, 0.3, 2, 0.3, "#45565e");
      box("Steering wheel", 0, 5.6, -1.4, 1.4, 0.18, 1.4, "#263137", {
        shape: "rounded",
      });
      for (const side of [-1, 1]) {
        wheel((side * width) / 2, 1, -2.2, 2, 0.8);
        wheel((side * width) / 2, 0.85, 2, 1.7, 0.7);
        box(
          "Outer mast",
          side * 1.7,
          mast / 2,
          -3.6,
          0.35,
          mast,
          0.6,
          "#45565e",
          { metalness: 0.7 },
        );
        box(
          "Inner mast",
          side * 1.25,
          mast * 0.52,
          -3.72,
          0.2,
          mast * 0.92,
          0.28,
          "#a5afb2",
          { metalness: 0.8 },
        );
        box(
          "Fork",
          side * 1.4,
          0.55,
          -4 - reach / 2,
          0.5,
          0.22,
          reach,
          "#7a8b91",
          { metalness: 0.8 },
        );
        box("Fork heel", side * 1.4, 1.7, -4, 0.5, 2.5, 0.22, "#7a8b91", {
          metalness: 0.8,
        });
        for (const end of [-1, 1])
          box(
            "Cab guard",
            side * (width / 2 - 0.3),
            6.3,
            end * 2,
            0.18,
            4.5,
            0.18,
            "#45565e",
            { metalness: 0.6 },
          );
      }
      for (const y of [1, mast * 0.45, mast * 0.9])
        box("Mast crossbar", 0, y, -3.6, 3.5, 0.2, 0.5, "#45565e", {
          metalness: 0.7,
        });
      for (let slat = 0; slat < 5; slat++)
        box("Overhead guard", 0, 8.6, -2 + slat, width, 0.18, 0.22, "#45565e", {
          metalness: 0.6,
        });
      box("Carriage", 0, 1.8, -3.9, 4, 0.6, 0.3, "#45565e", { metalness: 0.7 });
      if (truck.id === "double")
        box("Telescopic reach", 0, 0.8, -5.2, 2.7, 0.3, 3, "#a5afb2", {
          metalness: 0.8,
        });
      if (truck.id === "vna")
        box("Turret carriage", 0, 2.2, -3.9, 3.2, 1, 1, color, {
          metalness: 0.4,
        });
      for (const part of boxes.slice(start)) {
        const [px, py, pz] = part.position;
        part.position = [x + px, py, z + pz];
        part.vehicle = i;
      }
      const occupants = aisle
        ? Math.ceil((count - (i % aisles.length)) / aisles.length)
        : 1;
      const section = aisle ? aisle.depth / occupants : 0;
      const margin = 10;
      const sectionStart = aisle
        ? aisle.z + Math.floor(i / aisles.length) * section
        : z;
      const routeStart = section > margin * 2 ? sectionStart + margin : z;
      const routeEnd =
        section > margin * 2 ? sectionStart + section - margin : routeStart;
      routes.push({
        id: i,
        x,
        start: routeStart,
        end: routeEnd,
        originZ: z,
      });
    }
  }
  // Include the complete building even when the active stage adds equipment outside it.
  const minX = Math.min(
    0,
    ...boxes.map((p) => p.position[0] - Math.max(p.size[0], p.size[2]) / 2),
  );
  const maxX = Math.max(
    b.width,
    ...boxes.map((p) => p.position[0] + Math.max(p.size[0], p.size[2]) / 2),
  );
  const minZ = Math.min(
    0,
    ...boxes.map((p) => p.position[2] - Math.max(p.size[0], p.size[2]) / 2),
  );
  const maxZ = Math.max(
    b.length,
    ...boxes.map((p) => p.position[2] + Math.max(p.size[0], p.size[2]) / 2),
  );
  const height = Math.max(
    b.height,
    ...boxes.map((p) => p.position[1] + p.size[1] / 2),
  );
  return {
    boxes,
    routes,
    width: maxX - minX,
    length: maxZ - minZ,
    height,
    minX,
    minZ,
  };
}
