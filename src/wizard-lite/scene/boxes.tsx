import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/** Where one copy stands: its centre, its size, and its turn around the vertical. */
export type Item = { at: [number, number, number]; size: [number, number, number]; turn?: number; color?: string };
export const box = (x: number, y: number, z: number, w: number, h: number, d: number, color?: string): Item => ({ at: [x, y, z], size: [w, h, d], color });

const CUBE = new THREE.BoxGeometry(1, 1, 1);
/** A sheet standing across x, one unit wide and high. */
export const SHEET = new THREE.PlaneGeometry(1, 1);
/** The same lying on the floor. */
export const FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Thousands of copies of one shape, drawn at once. */
export default function Boxes({ items, geometry = CUBE, cast = false, receive = false, children }: {
  items: Item[];
  geometry?: THREE.BufferGeometry;
  cast?: boolean;
  receive?: boolean;
  /** The material. */
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.InstancedMesh>(null),
    invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const target = ref.current;
    if (!target) return;
    const o = new THREE.Object3D(),
      tint = new THREE.Color();
    items.forEach((item, i) => {
      o.position.set(...item.at);
      o.scale.set(...item.size);
      o.rotation.set(0, item.turn ?? 0, 0);
      o.updateMatrix();
      target.setMatrixAt(i, o.matrix);
      if (item.color) target.setColorAt(i, tint.set(item.color));
    });
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    target.computeBoundingSphere();
    invalidate();
  }, [items, invalidate]);
  // Nothing here is picked by the pointer: thousands of copies would slow every move.
  return items.length ? (
    <instancedMesh key={items.length} ref={ref} args={[geometry, undefined, items.length]} castShadow={cast} receiveShadow={receive} raycast={() => null}>
      {children}
    </instancedMesh>
  ) : null;
}

/** Boxes of one plain colour each, sharing one material. */
export function Painted({ items, roughness = 0.75, metalness = 0, cast = true }: { items: Item[]; roughness?: number; metalness?: number; cast?: boolean }) {
  return (
    <Boxes items={items} cast={cast} receive>
      <meshStandardMaterial roughness={roughness} metalness={metalness} />
    </Boxes>
  );
}

/** What is only worth drawing from one side: a wall seen from inside, a ceiling seen from below. */
export function Facing({ shown, children }: { shown: (camera: THREE.Vector3) => boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => { if (ref.current) ref.current.visible = shown(camera.position); });
  return <group ref={ref}>{children}</group>;
}
