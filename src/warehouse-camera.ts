import { MathUtils, PerspectiveCamera, Vector3 } from "three";

/** Fit the real, unscaled building and dimension annotations to a perspective view. */
export function frameWarehouse(
  camera: PerspectiveCamera,
  width: number,
  length: number,
  height: number,
  aspect: number,
) {
  const target = new Vector3(0, Math.max(height, 1) / 2 - 2, 0);
  const direction = new Vector3(1.1, 1.15, 1.35).normalize();
  const right = new Vector3().crossVectors(camera.up, direction).normalize();
  const up = new Vector3().crossVectors(direction, right).normalize();
  const vertical = Math.tan(MathUtils.degToRad(camera.fov / 2));
  const horizontal = vertical * aspect;
  let distance = 1;
  for (const x of [-width / 2 - 5, width / 2 + 5]) {
    for (const y of [-2.4, Math.max(height, 1) - 2]) {
      for (const z of [-length / 2 - 5, length / 2 + 5]) {
        const relative = new Vector3(x, y, z).sub(target);
        distance = Math.max(
          distance,
          relative.dot(direction) +
            Math.max(
              Math.abs(relative.dot(right)) / horizontal,
              Math.abs(relative.dot(up)) / vertical,
            ),
        );
      }
    }
  }
  camera.aspect = aspect;
  camera.position.copy(target).addScaledVector(direction, distance * 1.12);
  camera.near = 0.1;
  camera.far = Math.max(2000, distance * 10);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return target;
}
