/** What kind of 3D file this is: a glTF binary (.glb: parts with names, in metres, Y up) starts with "glTF"; anything
 *  else is read as an STL (one shape, usually in millimetres, Z up). */
export type ModelFormat = "glb" | "stl";

export function modelFormat(head: Uint8Array): ModelFormat {
  return head.length >= 4 && head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46 ? "glb" : "stl";
}

export const UNIT: Record<ModelFormat, "mm" | "m"> = { stl: "mm", glb: "m" };

/** A length in the unit of the file: "3,400 mm" or "3.40 m". */
export function formatLength(value: number, unit: "mm" | "m"): string {
  const digits = unit === "m" ? 2 : Math.abs(value) >= 100 ? 0 : 1;
  return `${value.toLocaleString("en-CA", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

/** Where the camera stands for a standard view, as a direction from the centre of the model. `zUp` is for CAD files. */
export const VIEWS = ["Front", "Back", "Left", "Right", "Top", "Isometric"] as const;
export type ViewName = (typeof VIEWS)[number];
export function viewDirection(view: ViewName, zUp: boolean): [number, number, number] {
  // Seen from the front: the camera is on the -Y side (CAD, Z up) or the +Z side (glTF, Y up).
  const table: Record<ViewName, [number, number, number]> = {
    Front: [0, -1, 0],
    Back: [0, 1, 0],
    Left: [-1, 0, 0],
    Right: [1, 0, 0],
    Top: [0, -0.001, 1],
    Isometric: [0.8, -1, 0.7],
  };
  const [x, y, z] = table[view];
  // glTF stands on Y with its front on +Z: CAD (x, y, z) becomes (x, z, -y).
  return zUp ? [x, y, z] : [x, z, 0 - y];
}
