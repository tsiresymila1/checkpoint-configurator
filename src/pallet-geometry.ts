import { BoxGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// A filled sack has flattened faces and pinched ends, contained in its measured envelope.
export function createBagGeometry() {
  const geometry = new RoundedBoxGeometry(1, 1, 1, 4, 0.14);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i);
    const pinch = 1 - 0.3 * Math.pow(Math.abs(x) * 2, 8);
    positions.setXYZ(i, x, y * pinch, z);
  }
  geometry.computeBoundingBox();
  geometry.scale(1, 0.5 / geometry.boundingBox!.max.y, 1);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// Open crate with a solid base, four walls and a reinforced rim, within one unit envelope.
export function createToteGeometry() {
  const pieces = [
    [0, -0.47, 0, 1, 0.06, 1],
    [-0.475, 0, 0, 0.05, 1, 1],
    [0.475, 0, 0, 0.05, 1, 1],
    [0, 0, -0.475, 0.9, 1, 0.05],
    [0, 0, 0.475, 0.9, 1, 0.05],
    [-0.46, 0.46, 0, 0.08, 0.08, 1],
    [0.46, 0.46, 0, 0.08, 0.08, 1],
    [0, 0.46, -0.46, 0.84, 0.08, 0.08],
    [0, 0.46, 0.46, 0.84, 0.08, 0.08],
  ].map(([x, y, z, w, h, d]) => new BoxGeometry(w, h, d).translate(x, y, z));
  const geometry = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return geometry;
}
