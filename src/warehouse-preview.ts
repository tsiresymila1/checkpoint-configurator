import { activity, fleet, trucks, type Study } from "./warehouse-study.ts";

export type StudyStage =
  "building" | "product" | "operation" | "mhe" | "storage";
export type PreviewBox = {
  name: string;
  position: [number, number, number];
  size: [number, number, number];
  color: string;
};
export const productColors = ["#bd996a", "#6f9f99", "#7e99b1", "#b29baf"];

// shortcut: static equipment previews; use validated models and routing for a traffic simulation.
export function stagePreview(study: Study, stage: StudyStage) {
  const boxes: PreviewBox[] = [];
  function box(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) {
    boxes.push({ name, position: [x, y, z], size: [w, h, d], color });
  }
  if (stage === "product") {
    let x = 0;
    for (const [i, p] of study.products.entries()) {
      const w = Math.max(p.width, p.palletWidth) / 12;
      box(
        `${p.name}: pallet`,
        x + w / 2,
        0.25,
        0,
        p.palletWidth / 12,
        0.5,
        p.palletLength / 12,
        "#9d825c",
      );
      box(
        `${p.name}: load`,
        x + w / 2,
        0.5 + p.height / 24,
        0,
        p.width / 12,
        p.height / 12,
        p.length / 12,
        productColors[i % 4],
      );
      x += w + 5;
    }
  }
  if (stage === "operation") {
    const flow = activity(study);
    for (const [i, rate] of [flow.inbound, flow.outbound].entries()) {
      if (rate <= 0) continue;
      const x = i * 22,
        color = i === 0 ? "#6f9f99" : "#bd996a";
      box(
        i === 0 ? "Receiving dock" : "Dispatch dock",
        x,
        2,
        -18,
        16,
        4,
        10,
        "#79959f",
      );
      box("Trailer", x, 6, 0, 8, 9, 26, "#dce2e3");
      box("Cab", x, 4, 17, 8, 7, 7, color);
      box("Windshield", x, 6, 20.55, 6.5, 2, 0.2, "#244f60");
      for (const z of [-8, 8, 17])
        for (const side of [-1, 1])
          box("Wheel", x + side * 4, 1.5, z, 1, 3, 3, "#35434a");
    }
  }
  if (stage === "mhe") {
    const truck = trucks.find((t) => t.id === study.truck) ?? trucks[1];
    const count = Math.min(6, fleet(activity(study).peak, truck).count);
    for (let i = 0; i < count; i++) {
      const x = (i % 3) * 18,
        z = Math.floor(i / 3) * 25;
      const mast = (truck.lift / 12) * 0.5;
      const reach = truck.id === "double" ? 7 : truck.id === "vna" ? 6 : 4;
      const color = ["#e7b659", "#cf9a42", "#ba8539", "#a97335"][
        trucks.indexOf(truck)
      ];
      box(`${truck.name}: body`, x, 2.5, z, 6, 4, 8, color);
      box("Operator seat", x, 5, z, 3, 2, 3, "#35434a");
      for (const side of [-1, 1]) {
        box("Mast", x + side * 2, mast / 2, z - 4.5, 0.5, mast, 0.5, "#53636a");
        box(
          "Fork",
          x + side * 1.5,
          0.8,
          z - 4 - reach / 2,
          0.6,
          0.35,
          reach,
          "#53636a",
        );
        for (const end of [-1, 1]) {
          box("Wheel", x + side * 3, 1, z + end * 2.5, 1, 2, 2, "#35434a");
          box(
            "Cab guard",
            x + side * 2.5,
            6,
            z + end * 2.5,
            0.25,
            5,
            0.25,
            "#53636a",
          );
        }
      }
      box("Overhead guard", x, 8.5, z, 5.5, 0.4, 6, color);
      box("Carriage", x, 2, z - 4.5, 5, 2, 0.5, "#53636a");
    }
  }
  const minX = Math.min(0, ...boxes.map((b) => b.position[0] - b.size[0] / 2));
  const maxX = Math.max(0, ...boxes.map((b) => b.position[0] + b.size[0] / 2));
  const minZ = Math.min(0, ...boxes.map((b) => b.position[2] - b.size[2] / 2));
  const maxZ = Math.max(0, ...boxes.map((b) => b.position[2] + b.size[2] / 2));
  const width = Math.max(20, maxX - minX + 10),
    length = Math.max(20, maxZ - minZ + 10);
  const height = Math.max(
    10,
    ...boxes.map((b) => b.position[1] + b.size[1] / 2),
  );
  for (const b of boxes) {
    b.position[0] += width / 2 - (minX + maxX) / 2;
    b.position[2] += length / 2 - (minZ + maxZ) / 2;
  }
  return { boxes, width, length, height };
}
