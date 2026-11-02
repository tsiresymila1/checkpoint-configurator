import { MathUtils, PerspectiveCamera, Vector3 } from "three";

export type StudyView = "Isometric" | "Top" | "Front" | "Side";
export function frameStudy(
  camera: PerspectiveCamera,
  width: number,
  length: number,
  height: number,
  aspect: number,
  view: StudyView,
) {
  const target = new Vector3(width / 2, height / 2, length / 2),
    direction = (
      view === "Top"
        ? new Vector3(0, 1, 0.001)
        : view === "Front"
          ? new Vector3(0, 0.08, 1)
          : view === "Side"
            ? new Vector3(1, 0.08, 0)
            : new Vector3(1, 0.85, 1)
    ).normalize();
  const right = new Vector3().crossVectors(camera.up, direction).normalize(),
    up = new Vector3().crossVectors(direction, right).normalize(),
    vertical = Math.tan(MathUtils.degToRad(camera.fov / 2)),
    horizontal = vertical * aspect,
    padding = Math.max(5, Math.max(width, length) * 0.02);
  let distance = 1;
  for (const x of [-padding, width + padding])
    for (const y of [-0.3, height])
      for (const z of [-padding, length + padding]) {
        const v = new Vector3(x, y, z).sub(target);
        distance = Math.max(
          distance,
          v.dot(direction) +
            Math.max(
              Math.abs(v.dot(right)) / horizontal,
              Math.abs(v.dot(up)) / vertical,
            ),
        );
      }
  camera.aspect = aspect;
  camera.position.copy(target).addScaledVector(direction, distance * 1.08);
  camera.near = 0.1;
  camera.far = Math.max(2000, distance * 10);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return target;
}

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
