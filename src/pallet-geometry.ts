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
