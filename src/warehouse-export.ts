/** The warehouse of a study as a 3D model other software can open (Twinmotion, Blender, Revit link...): a glTF binary in
 *  metres, Y up, X across the building width and Z along its length, one named part per kind of thing in each row. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bayShelves, layout, rowName, type Study } from "./warehouse-study.ts";
import { productColors } from "./warehouse-preview.ts";

const M = 0.3048, // a foot, in metres
  IN = 0.0254;

const box = (x0: number, y0: number, z0: number, sx: number, sy: number, sz: number) => {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(x0 + sx / 2, y0 + sy / 2, z0 + sz / 2);
  return g;
};
const material = (name: string, color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ name, color, roughness: 0.7, metalness: 0.1, ...extra });

export function warehouseModel(study: Study) {
  // The racks are built in the frame of their row; the bays of a turned row are laid on the floor with x and z swapped.
  const result = layout(study, true),
    b = study.building,
    root = new THREE.Group();
  root.name = "Warehouse";
  const posts = material("Rack uprights", "#1f6f8b", { metalness: 0.4 }),
    beams = material("Rack beams", "#d9812b", { metalness: 0.4 }),
    concrete = material("Floor", "#c9ccce"),
    column = material("Building columns", "#8d9399"),
    loads = study.products.map((p, i) => material(`Loads · ${p.name}`, productColors[i % productColors.length]));

  const floor = new THREE.Mesh(box(0, -0.2, 0, b.width * M, 0.2, b.length * M), concrete);
  floor.name = "Floor";
  root.add(floor);

  const columnGeometry: THREE.BufferGeometry[] = [];
  const spacingX = b.length / Math.max(1, Math.floor(b.length / (b.spacingX || 20))),
    spacingY = b.width / Math.max(1, Math.floor(b.width / (b.spacingY || 20)));
  for (let x = 0; x <= b.width + 1e-6; x += spacingY)
    for (let z = 0; z <= b.length + 1e-6; z += spacingX)
      columnGeometry.push(box((x - b.columnWidth / 24) * M, 0, (z - b.columnDepth / 24) * M, (b.columnWidth / 12) * M, b.height * M, (b.columnDepth / 12) * M));
  if (columnGeometry.length) {
    const m = new THREE.Mesh(mergeGeometries(columnGeometry)!, column);
    m.name = "Building columns";
    root.add(m);
  }

  const rows = new Map<number, typeof result.bays>();
  for (const bay of result.bays) rows.set(bay.row, [...(rows.get(bay.row) ?? []), bay]);
  for (const [n, bays] of rows) {
    const group = new THREE.Group();
    group.name = rowName(study.rows ?? [], n - 1);
    const parts = { posts: [] as THREE.BufferGeometry[], beams: [] as THREE.BufferGeometry[], loads: new Map<string, THREE.BufferGeometry[]>() };
    for (const bay of bays) {
      const product = study.products.find((p) => p.id === bay.productId) ?? study.products[0],
        shelves = bayShelves(bay, study.products, study.system),
        top = (shelves.at(-1)?.y ?? 0) + (product.height + 12) / 12,
        postW = 3 * IN / M, // feet
        x = bay.x,
        z = bay.z,
        put = bay.turned ? (x0: number, y0: number, z0: number, sx: number, sy: number, sz: number) => box(z0, y0, x0, sz, sy, sx) : box;
      for (const zz of [z, z + bay.depth - postW])
        for (const xx of [x, x + bay.width - postW])
          parts.posts.push(put(xx * M, bay.passage ?? 0, zz * M, postW * M, top * M - (bay.passage ?? 0) * M, postW * M));
      const from = bay.from ?? 0;
      shelves.forEach((s, level) => {
        if (level >= 1 || s.y > 0)
          parts.beams.push(put(x * M, s.y * M, z * M, bay.width * M, 4 * IN, bay.depth * M));
        if (level < from) return;
        const p = study.products.find((q) => q.id === s.productId) ?? product,
          across = Math.max(1, bay.palletsAcross),
          each = bay.depth / across,
          list = parts.loads.get(p.id) ?? [];
        for (let i = 0; i < across; i++) {
          const w = Math.min(each - 0.2, Math.max(p.width, p.palletWidth) / 12),
            d = Math.min(bay.width - 0.2, Math.max(p.length, p.palletLength) / 12);
          list.push(put((x + (bay.width - d) / 2) * M, (s.y + 0.4) * M, (z + i * each + (each - w) / 2) * M, d * M, (p.height / 12) * M, w * M));
        }
        parts.loads.set(p.id, list);
      });
    }
    const add = (name: string, list: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (!list.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(list)!, mat);
      mesh.name = `${group.name} · ${name}`;
      group.add(mesh);
    };
    add("uprights", parts.posts, posts);
    add("beams", parts.beams, beams);
    for (const [id, list] of parts.loads) add("loads", list, loads[Math.max(0, study.products.findIndex((p) => p.id === id))]);
    root.add(group);
  }
  return root;
}

/** The glTF binary of a study. */
export async function warehouseGlb(study: Study): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const scene = new THREE.Scene();
  scene.add(warehouseModel(study));
  return new Promise((resolve, reject) =>
    new GLTFExporter().parse(scene, (r) => (r instanceof ArrayBuffer ? resolve(r) : reject(new Error("Binary export expected."))), reject, { binary: true }),
  );
}
