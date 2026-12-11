import { useEffect, useMemo, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { layout, levelPitch, rowConflicts, rowSpec, tunnelRect, type Study } from "./warehouse-study";
import { GUARD_DRAG, useRowDrag, type Design } from "./warehouse-drag";

const TEAL = "#258f89";
const RED = "#c0392b";
const YELLOW = "#f5c518";
const AMBER = "#e8890c";

/** A tunnel stands inside the rows it crosses: where the pointer also meets a tunnel, the row lets it through. */
const onTunnel = (e: { intersections: { object: { userData: { tunnel?: boolean } } }[] }) => e.intersections.some((i) => i.object.userData.tunnel);

/** The design layer of the 3D view: pick a row, drag it across the floor, drag its ends to span it, pick a bay by its
 *  yellow node, move a tunnel. Rows snap to their neighbours, an aisle away, and the walls. */
export default function DesignLayer({ study, design }: { study: Study; design: Design }) {
  const { gl, camera, controls, invalidate } = useThree();
  const [hover, setHover] = useState<string | null>(null);
  const dragged = useRef(false);
  const rows = study.rows ?? [];
  const conflicts = useMemo(() => rowConflicts(study), [study]);
  const result = useMemo(() => layout(study), [study]);
  const heights = useMemo(() => {
    const out = new Map<number, number>();
    for (const bay of result.bays) {
      const p = study.products.find((x) => x.id === bay.productId);
      if (p) out.set(bay.row, Math.max(out.get(bay.row) ?? 0, bay.levels * levelPitch(p, study.system)));
    }
    return out;
  }, [result, study]);
  const handle = Math.max(1.4, Math.max(study.building.width, study.building.length) / 110);
  const ground = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const toPoint = (event: PointerEvent) => {
    const rect = gl.domElement.getBoundingClientRect(),
      ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1),
      ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return p ? { x: p.x, z: p.z } : null;
  };
  const gesture = useRowDrag(study, design, toPoint, (on) => {
    if (controls) (controls as unknown as { enabled: boolean }).enabled = !on;
    gl.domElement.style.cursor = on ? "grabbing" : "";
    invalidate();
  });
  const cursor = (value: string) => { if (!gesture.dragging()) gl.domElement.style.cursor = value; };
  const lone = design.selectedIds.length === 1 ? rows.find((r) => r.id === design.selectedIds[0]) : undefined;
  const loneBays = lone ? result.bays.filter((b) => b.row === rows.indexOf(lone) + 1) : [];
  const topOf = (row: (typeof rows)[number]) => Math.max(4, Math.min(study.building.height, heights.get(rows.indexOf(row) + 1) ?? 8));
  const tunnelHeight = Math.max(8, ...[...heights.values()]);

  const placing = useRef(design.place);
  placing.current = design.place;
  const held = !!design.place;
  useEffect(() => {
    if (!held) return;
    const el = gl.domElement;
    let down: { x: number; y: number } | null = null;
    /** The rack under the pointer, else the floor. */
    const where = (event: PointerEvent) => {
      const r = el.getBoundingClientRect(),
        ray = new THREE.Raycaster(),
        hit = new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1), camera);
      let best: { x: number; z: number; far: number } | undefined;
      for (const row of dropped.current.rows) {
        const box = new THREE.Box3(new THREE.Vector3(row.x, 0, row.z0), new THREE.Vector3(row.x + rowSpec(study, row.productId).width, dropped.current.topOf(row), row.z1));
        if (!ray.ray.intersectBox(box, hit)) continue;
        const far = hit.distanceTo(ray.ray.origin);
        if (!best || far < best.far) best = { x: hit.x, z: hit.z, far };
      }
      return best ?? (ray.ray.intersectPlane(ground, hit) ? { x: hit.x, z: hit.z } : null);
    };
    const move = (e: PointerEvent) => { placing.current?.onMove(where(e)); invalidate(); };
    const press = (e: PointerEvent) => { down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
    // A press that travelled turned the camera: it places nothing.
    const release = (e: PointerEvent) => {
      const p = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5 && where(e);
      down = null;
      if (p) placing.current?.onPoint(p);
      invalidate();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointerup", release);
    el.style.cursor = "crosshair";
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", press);
      el.removeEventListener("pointerup", release);
      el.style.cursor = "";
    };
  }, [held, gl, camera, ground, study, invalidate]);

  // Protectors dragged from the panel: the row under the pointer receives them.
  const dropped = useRef({ rows, design, topOf });
  dropped.current = { rows, design, topOf };
  useEffect(() => {
    const el = gl.domElement;
    const under = (event: DragEvent) => {
      const r = el.getBoundingClientRect(),
        ray = new THREE.Raycaster(),
        hit = new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1), camera);
      let best: { id: string; far: number } | undefined;
      for (const row of dropped.current.rows) {
        const box = new THREE.Box3(new THREE.Vector3(row.x, 0, row.z0), new THREE.Vector3(row.x + rowSpec(study, row.productId).width, dropped.current.topOf(row), row.z1));
        if (!ray.ray.intersectBox(box, hit)) continue;
        const far = hit.distanceTo(ray.ray.origin);
        if (!best || far < best.far) best = { id: row.id, far };
      }
      return best?.id;
    };
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes(GUARD_DRAG)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(GUARD_DRAG)) return;
      e.preventDefault();
      const id = under(e);
      if (id) dropped.current.design.onGuard(id);
    };
    el.addEventListener("dragover", over);
    el.addEventListener("drop", drop);
    return () => { el.removeEventListener("dragover", over); el.removeEventListener("drop", drop); };
  }, [gl, camera, study]);

  return (
    <group name="design-layer">
      {rows.map((row) => {
        const w = rowSpec(study, row.productId).width,
          length = row.z1 - row.z0,
          h = topOf(row),
          selected = design.selectedIds.includes(row.id) && design.bay?.rowId !== row.id,
          bad = conflicts.has(row.id),
          cx = row.x + w / 2,
          cz = row.z0 + length / 2,
          color = bad ? RED : TEAL;
        return (
          <group key={row.id}>
            <mesh
              position={[cx, h / 2, cz]}
              onPointerDown={(e) => {
                if (design.place || onTunnel(e)) return;
                e.stopPropagation();
                dragged.current = selected;
                if (selected) gesture.row("move", row, e);
              }}
              onClick={(e) => { if (design.place || onTunnel(e)) return; e.stopPropagation(); if (!dragged.current && e.delta < 5) gesture.row("move", row, e); }}
              onContextMenu={(e) => { if (!design.place && !onTunnel(e)) gesture.menu(e, { rowId: row.id }); }}
              onPointerOver={(e) => { if (design.place || onTunnel(e)) return; e.stopPropagation(); setHover(row.id); cursor(selected ? "grab" : "pointer"); }}
              onPointerOut={() => { setHover(null); cursor(""); }}
            >
              <boxGeometry args={[w, h, length]} />
              <meshBasicMaterial color={color} transparent opacity={bad ? 0.35 : selected ? 0.22 : hover === row.id ? 0.14 : 0} depthWrite={false} />
            </mesh>
            {(selected || bad) && (
              <lineSegments position={[cx, h / 2, cz]}>
                <edgesGeometry args={[new THREE.BoxGeometry(w, h, length)]} />
                <lineBasicMaterial color={color} />
              </lineSegments>
            )}
            {selected && design.selectedIds.length === 1 &&
              (["start", "end"] as const).map((end) => (
                <mesh
                  key={end}
                  position={[cx, handle * 0.6, end === "start" ? row.z0 - handle * 0.9 : row.z1 + handle * 0.9]}
                  onPointerDown={(e) => { e.stopPropagation(); gesture.row(end, row, e); }}
                  onPointerOver={(e) => { e.stopPropagation(); cursor("ns-resize"); }}
                  onPointerOut={() => cursor("")}
                >
                  <boxGeometry args={[Math.max(w, handle * 2), handle * 1.2, handle * 1.2]} />
                  <meshBasicMaterial color={TEAL} />
                </mesh>
              ))}
          </group>
        );
      })}
      {/* The yellow nodes: one per bay of the selected row. Click one to select that bay. */}
      {lone &&
        loneBays.map((bay) => {
          const on = design.bay?.rowId === lone.id && Math.abs(design.bay.z0 - bay.z) < 0.01;
          return (
            <group key={bay.z}>
              {on && (
                <group position={[bay.x + bay.width / 2, topOf(lone) / 2, bay.z + bay.depth / 2]}>
                  <mesh raycast={() => null}>
                    <boxGeometry args={[bay.width, topOf(lone), bay.depth]} />
                    <meshBasicMaterial color={AMBER} transparent opacity={0.3} depthWrite={false} />
                  </mesh>
                  <lineSegments>
                    <edgesGeometry args={[new THREE.BoxGeometry(bay.width, topOf(lone), bay.depth)]} />
                    <lineBasicMaterial color={AMBER} />
                  </lineSegments>
                </group>
              )}
              <mesh
                position={[bay.x + bay.width / 2, topOf(lone) + 1.4, bay.z + bay.depth / 2]}
                onPointerDown={(e) => { e.stopPropagation(); gesture.bay({ rowId: lone.id, z0: bay.z, z1: bay.z + bay.depth }); }}
                onContextMenu={(e) => gesture.menu(e, { rowId: lone.id, bay: { rowId: lone.id, z0: bay.z, z1: bay.z + bay.depth } })}
                onPointerOver={(e) => { e.stopPropagation(); cursor("pointer"); }}
                onPointerOut={() => cursor("")}
              >
                <sphereGeometry args={[Math.min(1.3, bay.depth * 0.2) * (on ? 1.3 : 1), 14, 10]} />
                <meshBasicMaterial color={on ? AMBER : YELLOW} />
              </mesh>
            </group>
          );
        })}
      {design.place?.preview?.rect && (() => {
        const r = design.place.preview.rect, w = r.x1 - r.x0, l = r.z1 - r.z0, color = design.place.preview.ok ? TEAL : RED;
        return (
          <group position={[r.x0 + w / 2, 5, r.z0 + l / 2]}>
            <mesh raycast={() => null}>
              <boxGeometry args={[w, 10, l]} />
              <meshBasicMaterial color={color} transparent opacity={0.45} depthWrite={false} />
            </mesh>
            <lineSegments>
              <edgesGeometry args={[new THREE.BoxGeometry(w, 10, l)]} />
              <lineBasicMaterial color={color} />
            </lineSegments>
          </group>
        );
      })()}
      {design.block?.preview.map((row) => {
        const w = rowSpec(study, row.productId).width;
        return (
          <mesh key={row.id} position={[row.x + w / 2, 4, (row.z0 + row.z1) / 2]}>
            <boxGeometry args={[w, 8, row.z1 - row.z0]} />
            <meshBasicMaterial color={AMBER} transparent opacity={0.35} depthWrite={false} />
          </mesh>
        );
      })}
      {(study.tunnels ?? []).map((t) => {
        const r = tunnelRect(t),
          on = design.tunnelId === t.id,
          w = r.x1 - r.x0,
          l = r.z1 - r.z0,
          h = t.clear ? Math.min(t.clear, tunnelHeight) : tunnelHeight;
        return (
          <group key={t.id} position={[r.x0 + w / 2, h / 2, r.z0 + l / 2]}>
            <mesh
              userData={{ tunnel: true }}
              onPointerDown={(e) => { if (design.place) return; e.stopPropagation(); dragged.current = on; if (on) gesture.tunnel(t, e); }}
              onClick={(e) => { if (design.place) return; e.stopPropagation(); if (!dragged.current && e.delta < 5) gesture.tunnel(t, e); }}
              onContextMenu={(e) => gesture.menu(e, { tunnelId: t.id })}
              onPointerOver={(e) => { e.stopPropagation(); cursor("grab"); }}
              onPointerOut={() => cursor("")}
            >
              <boxGeometry args={[w, h, l]} />
              <meshBasicMaterial color={AMBER} transparent opacity={on ? 0.34 : 0.2} depthWrite={false} />
            </mesh>
            <lineSegments>
              <edgesGeometry args={[new THREE.BoxGeometry(w, h, l)]} />
              <lineBasicMaterial color={on ? "#a85a00" : AMBER} />
            </lineSegments>
          </group>
        );
      })}
    </group>
  );
}
