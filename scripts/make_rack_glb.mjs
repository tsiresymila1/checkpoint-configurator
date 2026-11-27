// Builds public/examples/pallet-rack.glb: a selective pallet rack (3 bays, 4 levels) as a glTF with NAMED parts, so the
// viewer can show its assembly tree (frames, beams, pallets...). Metres, Y up, as glTF wants.
// Run: node scripts/make_rack_glb.mjs public/examples/pallet-rack.glb
import fs from "node:fs";

const MM = 0.001;
const bays = 3, bay = 2700, depth = 1100, height = 6000, post = 100, levels = [250, 1750, 3250, 4750], beamH = 140;

const materials = [
  { name: "Upright steel", color: [0.16, 0.36, 0.62, 1], metal: 0.5, rough: 0.5 },
  { name: "Beam orange", color: [0.93, 0.45, 0.1, 1], metal: 0.4, rough: 0.5 },
  { name: "Pallet wood", color: [0.72, 0.55, 0.33, 1], metal: 0, rough: 0.9 },
  { name: "Carton", color: [0.62, 0.45, 0.28, 1], metal: 0, rough: 0.85 },
];

// A mesh is a list of boxes [x0,y0,z0,x1,y1,z1] in mm with Z up (CAD); written Y up in metres.
const nodes = [], meshes = [];
function addPart(name, material, boxes, parent) {
  meshes.push({ material, boxes });
  const node = { name, mesh: meshes.length - 1 };
  nodes.push(node);
  parent.children.push(nodes.length - 1);
}
const group = (name, parent) => {
  const node = { name, children: [] };
  nodes.push(node);
  if (parent) parent.children.push(nodes.length - 1);
  return node;
};

const root = group("Selective pallet rack", null);
const frames = group("Upright frames", root), beams = group("Beams", root), pallets = group("Pallets and loads", root);
for (let i = 0; i <= bays; i++) {
  const boxes = [];
  for (const y of [0, depth - post]) boxes.push([i * bay - post / 2, y, 0, i * bay + post / 2, y + post, height]);
  for (let z = 400; z < height - 400; z += 1000) boxes.push([i * bay - 20, post, z, i * bay + 20, depth - post, z + 40]);
  addPart(`Frame ${i + 1}`, 0, boxes, frames);
}
levels.forEach((z, l) => {
  const boxes = [];
  for (let b = 0; b < bays; b++) for (const y of [40, depth - 100]) boxes.push([b * bay + post / 2, y, z, (b + 1) * bay - post / 2, y + 60, z + beamH]);
  addPart(`Beam level ${l + 1}`, 1, boxes, beams);
  const level = group(`Level ${l + 1}`, pallets);
  for (let b = 0; b < bays; b++) for (let p = 0; p < 2; p++) {
    const x0 = b * bay + 150 + p * 1250;
    addPart(`Pallet ${b + 1}.${p + 1}`, 2, [[x0, 100, z + beamH, x0 + 1200, 1100, z + beamH + 150]], level);
    addPart(`Load ${b + 1}.${p + 1}`, 3, [[x0 + 30, 130, z + beamH + 150, x0 + 1170, 1070, z + beamH + 1250]], level);
  }
});

// Geometry: flat-shaded boxes.
const FACES = [
  [[0, 0, -1], [0, 1, 2, 3]], [[0, 0, 1], [4, 5, 6, 7]], [[0, -1, 0], [0, 1, 5, 4]],
  [[0, 1, 0], [2, 3, 7, 6]], [[1, 0, 0], [1, 2, 6, 5]], [[-1, 0, 0], [3, 0, 4, 7]],
];
const chunks = [];
const accessors = [], views = [];
let offset = 0;
function push(buffer, target) {
  const pad = (4 - (buffer.length % 4)) % 4;
  chunks.push(buffer, Buffer.alloc(pad));
  views.push({ buffer: 0, byteOffset: offset, byteLength: buffer.length, target });
  offset += buffer.length + pad;
  return views.length - 1;
}
const gltfMeshes = meshes.map((m) => {
  const pos = [], nor = [], idx = [];
  for (const [x0, y0, z0, x1, y1, z1] of m.boxes) {
    const v = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
    for (const [n, quad] of FACES) {
      const base = pos.length / 3;
      for (const k of quad) { const [x, y, z] = v[k]; pos.push(x * MM, z * MM, -y * MM); nor.push(n[0], n[2], -n[1]); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const p = Float32Array.from(pos), n = Float32Array.from(nor), i = Uint16Array.from(idx);
  const min = [0, 1, 2].map((a) => Math.min(...pos.filter((_, k) => k % 3 === a))), max = [0, 1, 2].map((a) => Math.max(...pos.filter((_, k) => k % 3 === a)));
  const pv = push(Buffer.from(p.buffer), 34962), nv = push(Buffer.from(n.buffer), 34962), iv = push(Buffer.from(i.buffer), 34963);
  accessors.push({ bufferView: pv, componentType: 5126, count: p.length / 3, type: "VEC3", min, max });
  accessors.push({ bufferView: nv, componentType: 5126, count: n.length / 3, type: "VEC3" });
  accessors.push({ bufferView: iv, componentType: 5123, count: i.length, type: "SCALAR" });
  const a = accessors.length - 3;
  return { primitives: [{ attributes: { POSITION: a, NORMAL: a + 1 }, indices: a + 2, material: m.material }] };
});

const gltf = {
  asset: { version: "2.0", generator: "CPG Studio example" },
  scene: 0, scenes: [{ nodes: [0] }], nodes, meshes: gltfMeshes,
  materials: materials.map((m) => ({ name: m.name, pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metal, roughnessFactor: m.rough } })),
  accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
const json = Buffer.from(JSON.stringify(gltf));
const jsonPad = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const bin = Buffer.concat(chunks);
const head = Buffer.alloc(12);
head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jsonPad.length + 8 + bin.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.write(type, 4, "latin1"); return b; };
fs.writeFileSync(process.argv[2], Buffer.concat([head, ch(jsonPad.length, "JSON"), jsonPad, ch(bin.length, "BIN\0"), bin]));
console.log(nodes.length, "nodes,", meshes.length, "meshes,", 12 + 8 + jsonPad.length + 8 + bin.length, "bytes");
