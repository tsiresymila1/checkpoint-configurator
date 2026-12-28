import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Building } from "@/warehouse-study";
import { EYES, free, type Stand } from "./place";

const KEYS: Record<string, [number, number]> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const PACE = 16;
const typing = (e: Event) => (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable], [role=dialog]");

/** A person in the building: drag to look, arrows or WASD to walk, a click on the floor to go there. */
export default function Walk({ stand, building, blocks }: { stand: Stand; building: Building; blocks: Parameters<typeof free>[3] }) {
  const { camera, gl, invalidate } = useThree(),
    look = useRef({ yaw: 0, pitch: 0 }),
    held = useRef(new Set<string>()),
    goal = useRef<{ x: number; z: number } | null>(null),
    where = useRef({ building, blocks });
  where.current = { building, blocks };
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    camera.fov = 62;
    camera.near = 0.2;
    camera.far = 6000;
    camera.updateProjectionMatrix();
    camera.rotation.order = "YXZ";
    camera.position.set(stand.x, EYES, stand.z);
    look.current = { yaw: stand.yaw, pitch: stand.pitch };
    camera.rotation.set(stand.pitch, stand.yaw, 0);
    goal.current = null;
    invalidate();
  }, [camera, stand, invalidate]);
  useEffect(() => {
    const el = gl.domElement;
    let last: { x: number; y: number; far: number } | null = null;
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY, far: 0 }; el.setPointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!last) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY, far: last.far + Math.abs(dx) + Math.abs(dy) };
      look.current.yaw += dx * 0.004;
      look.current.pitch = Math.max(-1.2, Math.min(1.3, look.current.pitch + dy * 0.004));
      invalidate();
    };
    const up = (e: PointerEvent) => {
      const still = last && last.far < 5;
      last = null;
      if (!still) return;
      const r = el.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (p) goal.current = { x: p.x, z: p.z };
      invalidate();
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); step(0, -Math.sign(e.deltaY) * 4); invalidate(); };
    const press = (e: KeyboardEvent) => {
      if (!KEYS[e.code] || typing(e) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      held.current.add(e.code);
      goal.current = null;
      invalidate();
    };
    const release = (e: KeyboardEvent) => { held.current.delete(e.code); };
    const drop = () => held.current.clear();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    addEventListener("keydown", press);
    addEventListener("keyup", release);
    addEventListener("blur", drop);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("wheel", wheel);
      removeEventListener("keydown", press);
      removeEventListener("keyup", release);
      removeEventListener("blur", drop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl, invalidate]);

  /** One step, sliding along what stands in the way. Says whether it moved. */
  const step = (side: number, ahead: number) => {
    const { yaw } = look.current,
      dx = Math.cos(yaw) * side - Math.sin(yaw) * ahead,
      dz = -Math.sin(yaw) * side - Math.cos(yaw) * ahead,
      ok = (x: number, z: number) => free(x, z, where.current.building, where.current.blocks),
      p = camera.position;
    if (ok(p.x + dx, p.z + dz)) p.set(p.x + dx, EYES, p.z + dz);
    else if (Math.abs(dx) > 1e-4 && ok(p.x + dx, p.z)) p.x += dx;
    else if (Math.abs(dz) > 1e-4 && ok(p.x, p.z + dz)) p.z += dz;
    else return false;
    return true;
  };
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    let side = 0, ahead = 0;
    for (const key of held.current) { side += KEYS[key][0]; ahead += KEYS[key][1]; }
    if (side || ahead) step(side * PACE * dt, ahead * PACE * dt);
    else if (goal.current) {
      const dx = goal.current.x - camera.position.x, dz = goal.current.z - camera.position.z, far = Math.hypot(dx, dz), pace = Math.min(far, PACE * 2.2 * dt),
        { yaw } = look.current, x = (dx / far) * pace, z = (dz / far) * pace;
      if (far < 0.5 || !step(Math.cos(yaw) * x - Math.sin(yaw) * z, -Math.sin(yaw) * x - Math.cos(yaw) * z)) goal.current = null;
    }
    camera.rotation.set(look.current.pitch, look.current.yaw, 0);
    if (side || ahead || goal.current) invalidate();
  });
  return null;
}
