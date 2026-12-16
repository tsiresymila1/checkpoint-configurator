/** The 3D model as a DXF file (R12, one 3DFACE per triangle), which AutoCAD, SketchUp and Trimble Connect open and can
 *  save as DWG. Inches, Z up, one layer per kind of part. What is only drawn on screen (ghost row, hole textures,
 *  dimensions) is left out. */
import * as THREE from "three";

const LAYERS: Record<string, [name: string, color: number]> = {
  frame: ["RACK-FRAMES", 5],
  beam: ["RACK-BEAMS", 30],
  deck: ["RACK-DECKS", 8],
  load: ["PALLETS-LOADS", 42],
  guard: ["PROTECTORS", 2],
  other: ["RACK-ACCESSORIES", 9],
};

export function toDXF(root: THREE.Object3D): string {
  const out: (string | number)[] = [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 1, 0, "ENDSEC", 0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, 6];
  for (const [name, color] of Object.values(LAYERS)) out.push(0, "LAYER", 2, name, 70, 0, 62, color, 6, "CONTINUOUS");
  out.push(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  root.updateMatrixWorld(true);
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const instance = new THREE.Matrix4(),
    matrix = new THREE.Matrix4();
  root.traverse((object) => {
    const mesh = object as THREE.InstancedMesh;
    if (!mesh.isMesh || mesh.userData.noPick) return;
    const [layer] = LAYERS[mesh.userData.part?.type] ?? LAYERS.other;
    const position = mesh.geometry.getAttribute("position"),
      index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let n = 0; n < (mesh.isInstancedMesh ? mesh.count : 1); n++) {
      matrix.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(n, instance);
        matrix.multiply(instance);
      }
      for (let i = 0; i + 2 < count; i += 3) {
        out.push(0, "3DFACE", 8, layer);
        corner.forEach((v, k) => v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix));
        // A triangle: the fourth corner repeats the third. The view is Y up, a drawing is Z up.
        [corner[0], corner[1], corner[2], corner[2]].forEach((v, k) => out.push(10 + k, +v.x.toFixed(3), 20 + k, +(-v.z).toFixed(3), 30 + k, +v.y.toFixed(3)));
      }
    }
  });
  out.push(0, "ENDSEC", 0, "EOF");
  return out.join("\n") + "\n";
}
