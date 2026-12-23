import { useEffect, useMemo, useRef, useState } from "react";
import { useThree, type ThreeElements, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { bayHeight, bayShelves, layout, levelPitch, nearestCell, palletCells, rowBox, rowConflicts, rowSpec, tunnelRect, type Study } from "./warehouse-study";
import { GUARD_DRAG, useRowDrag, type Design } from "./warehouse-drag";

const TEAL = "#258f89";
const RED = "#c0392b";
const YELLOW = "#f5c518";
const AMBER = "#e8890c";

/** A tunnel stands inside the rows it crosses, and the nodes of the picked bay may sit behind the invisible volume
 *  of a row in front: where the pointer also meets one of them, the row lets it through. */
type Hits = { intersections: { object: { userData: { tunnel?: boolean; control?: boolean } } }[] };
const onControl = (e: Hits) => e.intersections.some((i) => i.object.userData.control);
const onTunnel = (e: Hits) => e.intersections.some((i) => i.object.userData.tunnel || i.object.userData.control);

const textures = new Map<string, THREE.CanvasTexture>();
function dotTexture(color: string, ring: string) {
  const key = color + ring;
  let made = textures.get(key);
  if (!made) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d")!;
    g.beginPath();
    g.arc(32, 32, 26, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = ring;
    g.stroke();
    made = new THREE.CanvasTexture(canvas);
    textures.set(key, made);
  }
  return made;
}
/** Up and down: the handle of a beam. */
function arrowsTexture() {
  let made = textures.get("arrows");
  if (!made) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#1432d8";
    g.strokeStyle = "#ffffff";
    g.lineWidth = 4;
    g.lineJoin = "round";
    for (const [tip, base] of [[3, 27], [61, 37]]) {
      g.beginPath();
      g.moveTo(32, tip);
      g.lineTo(50, base);
      g.lineTo(14, base);
      g.closePath();
      g.stroke();
      g.fill();
    }
    made = new THREE.CanvasTexture(canvas);
    textures.set("arrows", made);
  }
  return made;
}
/** A small round handle: it keeps its size on the screen, and the pointer finds it before the racks. */
function Dot({ position, color = YELLOW, ring = "#7a5b00", pixels = 14, map, through = false, ...events }: { position: [number, number, number]; color?: string; ring?: string; pixels?: number; map?: THREE.Texture; through?: boolean } & Pick<ThreeElements["sprite"], "onClick" | "onPointerDown" | "onPointerOver" | "onPointerOut" | "onContextMenu">) {
  const { size, camera } = useThree();
  const scale = (pixels / size.height) * 2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 38) * Math.PI) / 360);
  return (
    <sprite position={position} scale={[scale, scale, 1]} userData={{ control: true }} renderOrder={through ? 10 : 0} {...events}>
      <spriteMaterial map={map ?? dotTexture(color, ring)} sizeAttenuation={false} transparent depthTest={!through} />
    </sprite>
  );
}

/** What stands in the frame of a turned row (x across the row, z along it): its x and z swap on the floor, which is a quarter turn and a flip. */
function Frame({ turned, children }: { turned?: boolean; children: React.ReactNode }) {
  return turned ? (
    <group scale={[1, 1, -1]}>
      <group rotation={[0, Math.PI / 2, 0]}>{children}</group>
    </group>
  ) : (
    <>{children}</>
  );
}
/** A point of the floor in the frame of a turned row, and back. */
const swapped = (v: THREE.Vector3, turned?: boolean) => (turned ? new THREE.Vector3(v.z, v.y, v.x) : v);

/** The design layer of the 3D view: pick a row, drag it across the floor, drag its ends to span it, pick a bay by its
 *  yellow node, move a tunnel. Rows snap to their neighbours, an aisle away, and the walls. */
export default function DesignLayer({ study, design }: { study: Study; design: Design }) {
  const { gl, camera, controls, invalidate } = useThree();
  const [hover, setHover] = useState<string | null>(null);
  const dragged = useRef(false);
  const rows = study.rows ?? [];
  const conflicts = useMemo(() => rowConflicts(study), [study]);
  const result = useMemo(() => layout(study), [study]),
    own = useMemo(() => layout(study, true), [study]);
  /** A bay of the floor, in the frame of its row: the rules that edit a row name bays by where they start along it. */
  const canon = (bay: (typeof result.bays)[number]) => own.bays[result.bays.indexOf(bay)] ?? bay;
  const startOf = (bay: (typeof result.bays)[number]) => (bay.turned ? bay.x : bay.z);
  const longOf = (bay: (typeof result.bays)[number]) => (bay.turned ? bay.width : bay.depth);
  const heights = useMemo(() => {
    const out = new Map<number, number>();
    for (const bay of result.bays) {
      const p = study.products.find((x) => x.id === bay.productId);
      if (p) out.set(bay.row, Math.max(out.get(bay.row) ?? 0, bayHeight(bay, study.products, study.system)));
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

  const racks = useRef(result.bays);
  racks.current = result.bays;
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
      let best: { x: number; y: number; z: number; far: number } | undefined;
      // The bays themselves, not the volume of their row: the gaps between them let the pointer through.
      for (const bay of racks.current) {
        const box = new THREE.Box3(new THREE.Vector3(bay.x, 0, bay.z), new THREE.Vector3(bay.x + bay.width, bayHeight(bay, study.products, study.system), bay.z + bay.depth));
        if (!ray.ray.intersectBox(box, hit)) continue;
        const far = hit.distanceTo(ray.ray.origin);
        if (!best || far < best.far) best = { x: hit.x, y: hit.y, z: hit.z, far };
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

  /** What a click on a rack picks: its bay, and the level and pallet (or the beam) under the pointer. */
  const pickAt = (floorBay: (typeof result.bays)[number], rowId: string, floorPoint: THREE.Vector3, ctrl = false) => {
    const bay = canon(floorBay), point = swapped(floorPoint, bay.turned);
    const shelves = bayShelves(bay, study.products, study.system);
    // Ctrl-click adds to the picks what is under the pointer, or takes it off.
    if (ctrl) {
      const level = shelves.reduce((found, x, i) => (x.y <= point.y + 0.3 ? i : found), 0),
        beam = level > 0 && Math.abs(point.y - shelves[level].y - 0.2) < 0.6;
      return design.onMulti({ rowId, z0: bay.z, level, cell: beam ? null : nearestCell(bay, point.x, point.z) });
    }
    design.onMulti(null);
    design.onTunnel(null);
    design.onSelect([rowId]);
    design.onBay({ rowId, z0: bay.z, z1: bay.z + bay.depth });
    {
      // Looking down on the top of the rack picks the top level.
      const level = shelves.reduce((found, x, i) => (x.y <= point.y + 0.3 ? i : found), 0),
        cell = nearestCell(bay, point.x, point.z);
      if (level > 0 && Math.abs(point.y - shelves[level].y - 0.2) < 0.6) design.onShelf(level);
      else design.onCell(level, cell);
    }
  };
  const wholeRow = (rowId: string) => {
    design.onBay(null);
    design.onSelect([rowId]);
  };

  // The beam being dragged up or down: shown where it would go, applied on release.
  const [lift, setLift] = useState<{ level: number; y: number } | null>(null);
  const startLift = (level: number, from: THREE.Vector3) => {
    const normal = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(),
      wall = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, from),
      el = gl.domElement,
      orbit = controls as unknown as { enabled: boolean } | null;
    let y = from.y;
    if (orbit) orbit.enabled = false;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect(),
        ray = new THREE.Raycaster(),
        hit = new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      if (!ray.ray.intersectPlane(wall, hit)) return;
      // Beams go on the posts every 3 inches.
      y = Math.max(0, Math.round(hit.y * 4) / 4);
      setLift({ level, y });
      invalidate();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (orbit) orbit.enabled = true;
      setLift(null);
      if (Math.abs(y - from.y) > 0.1) dropped.current.design.onShelfHeight(level, y);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // The foot of a frame dragged up: its posts start above the height where it is let go.
  const [footLift, setFootLift] = useState<{ side: 0 | 1; y: number } | null>(null);
  const startFoot = (side: 0 | 1, from: THREE.Vector3) => {
    const normal = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(),
      wall = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, from),
      el = gl.domElement,
      orbit = controls as unknown as { enabled: boolean } | null;
    let y = from.y;
    if (orbit) orbit.enabled = false;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect(),
        ray = new THREE.Raycaster(),
        hit = new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      if (!ray.ray.intersectPlane(wall, hit)) return;
      y = Math.max(0, Math.round(hit.y * 4) / 4);
      setFootLift({ side, y });
      invalidate();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (orbit) orbit.enabled = true;
      setFootLift(null);
      dropped.current.design.onFoot(side);
      if (Math.abs(y - from.y) > 0.1) dropped.current.design.onFootHeight(side, Math.max(0, y - 1.1));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const pickedFloor = design.bay && lone?.id === design.bay.rowId ? loneBays.find((b) => Math.abs(startOf(b) - design.bay!.z0) < 0.01) : undefined,
    // What is drawn on the picked bay is built in the frame of its row, and turned into place with the row.
    picked = pickedFloor && canon(pickedFloor);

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
        const o = rowBox(row, rowSpec(study, row.productId).width),
          box = new THREE.Box3(new THREE.Vector3(o.x0, 0, o.z0), new THREE.Vector3(o.x1, dropped.current.topOf(row), o.z1));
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

  // The first click of a double click puts a node under the pointer: the second still picks the whole row.
  const node = (e: ThreeEvent<MouseEvent>, pick: () => void) => {
    e.stopPropagation();
    if (e.nativeEvent.detail > 1 && design.bay) wholeRow(design.bay.rowId);
    else pick();
  };

  return (
    <group name="design-layer">
      {/* What the dragged rows are lined up with, as on the 2D plan. */}
      {gesture.dragging() && (design.guides ?? []).map((g, i) => (
        <lineSegments key={i} name="snap-guide" raycast={() => null} renderOrder={5}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[new Float32Array([g.x0, 0.12, g.z0, g.x1, 0.12, g.z1]), 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#d6249f" depthTest={false} />
        </lineSegments>
      ))}
      {rows.map((row, index) => {
        const o = rowBox(row, rowSpec(study, row.productId).width),
          w = o.x1 - o.x0,
          length = o.z1 - o.z0,
          h = topOf(row),
          selected = design.selectedIds.includes(row.id) && design.bay?.rowId !== row.id,
          bad = conflicts.has(row.id),
          cx = o.x0 + w / 2,
          cz = o.z0 + length / 2,
          color = bad ? RED : TEAL,
          mine = result.bays.filter((b) => b.row === index + 1);
        // The pointer meets the bays themselves, so a gap between two of them shows what is behind. A row that
        // holds no bay is caught by its place on the floor.
        const targets = mine.length
          ? mine.map((b) => ({ key: `${row.id}-${b.z}`, bay: b, x: b.x + b.width / 2, y: bayHeight(b, study.products, study.system) / 2, z: b.z + b.depth / 2, size: [b.width, bayHeight(b, study.products, study.system), b.depth] as [number, number, number] }))
          : [{ key: row.id, bay: undefined, x: cx, y: 0.2, z: cz, size: [w, 0.4, length] as [number, number, number] }];
        return (
          <group key={row.id}>
            {targets.map((target) => (
              <mesh
                key={target.key}
                position={[target.x, target.y, target.z]}
                onPointerDown={(e) => {
                  if (design.place || onTunnel(e)) return;
                  e.stopPropagation();
                  dragged.current = selected;
                  if (selected) gesture.row("move", row, e);
                }}
                onClick={(e) => {
                  if (design.place || onTunnel(e)) return;
                  e.stopPropagation();
                  // A press that travelled moved the row or turned the camera.
                  if (e.delta >= 5) return;
                  if (target.bay && !e.shiftKey && e.nativeEvent.detail > 1) wholeRow(row.id);
                  else if (target.bay && !e.shiftKey) pickAt(target.bay, row.id, e.point, e.nativeEvent.ctrlKey || e.nativeEvent.metaKey);
                  else if (!dragged.current) gesture.row("move", row, e);
                }}
                onContextMenu={(e) => { if (!design.place && !onTunnel(e)) gesture.menu(e, { rowId: row.id }); }}
                onPointerOver={(e) => { if (design.place || onTunnel(e)) return; e.stopPropagation(); setHover(target.key); cursor(selected ? "grab" : "pointer"); }}
                onPointerOut={() => { setHover(null); cursor(""); }}
              >
                <boxGeometry args={target.size} />
                <meshBasicMaterial color={TEAL} transparent opacity={hover === target.key && !design.place ? 0.2 : 0} depthWrite={false} />
              </mesh>
            ))}
            {(selected || bad) && (
              <>
                <mesh position={[cx, h / 2, cz]} raycast={() => null}>
                  <boxGeometry args={[w, h, length]} />
                  <meshBasicMaterial color={color} transparent opacity={bad ? 0.35 : 0.22} depthWrite={false} />
                </mesh>
                <lineSegments position={[cx, h / 2, cz]} raycast={() => null}>
                  <edgesGeometry args={[new THREE.BoxGeometry(w, h, length)]} />
                  <lineBasicMaterial color={color} />
                </lineSegments>
              </>
            )}
            {selected && design.selectedIds.length === 1 &&
              (["start", "end"] as const).map((end) => (
                <mesh
                  key={end}
                  userData={{ control: true }}
                  position={row.turned ? [end === "start" ? o.x0 - handle * 0.9 : o.x1 + handle * 0.9, handle * 0.6, cz] : [cx, handle * 0.6, end === "start" ? o.z0 - handle * 0.9 : o.z1 + handle * 0.9]}
                  onPointerDown={(e) => { e.stopPropagation(); gesture.row(end, row, e); }}
                  onClick={(e) => e.stopPropagation()}
                  onPointerOver={(e) => { e.stopPropagation(); cursor(row.turned ? "ew-resize" : "ns-resize"); }}
                  onPointerOut={() => cursor("")}
                >
                  <boxGeometry args={row.turned ? [handle * 1.2, handle * 1.2, Math.max(length, handle * 2)] : [Math.max(w, handle * 2), handle * 1.2, handle * 1.2]} />
                  <meshBasicMaterial color={TEAL} />
                </mesh>
              ))}
          </group>
        );
      })}
      {/* The yellow nodes: one per bay of the selected row. Click one to select that bay. */}
      {lone &&
        // With a bay picked its own nodes take over: the one above would hide them.
        (picked ? [] : loneBays).map((bay) => {
          const on = design.bay?.rowId === lone.id && Math.abs(design.bay.z0 - startOf(bay)) < 0.01;
          return (
            <group key={startOf(bay)}>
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
              <Dot
                position={[bay.x + bay.width / 2, topOf(lone) + 0.8, bay.z + bay.depth / 2]}
                color={on ? AMBER : YELLOW}
                pixels={on ? 18 : 14}
                // The nodes cover a row seen from far: a drag from one moves the row, a click picks its bay.
                onPointerDown={(e) => { e.stopPropagation(); gesture.row("move", lone, e); }}
                onClick={(e) => { e.stopPropagation(); if (e.delta < 5 && !e.shiftKey) gesture.bay({ rowId: lone.id, z0: startOf(bay), z1: startOf(bay) + longOf(bay) }); }}
                onContextMenu={(e) => gesture.menu(e, { rowId: lone.id, bay: { rowId: lone.id, z0: startOf(bay), z1: startOf(bay) + longOf(bay) } })}
                onPointerOver={(e) => { e.stopPropagation(); cursor("pointer"); }}
                onPointerOut={() => cursor("")}
              />
            </group>
          );
        })}
      {picked && !design.place && <Frame turned={picked.turned}>{
        bayShelves(picked, study.products, study.system).map((shelf, level) => {
          const product = study.products.find((p) => p.id === shelf.productId) ?? study.products[0],
            on = design.shelf === level,
            z = picked.z + picked.depth / 2;
          const above = bayShelves(picked, study.products, study.system)[level + 1]?.y ?? bayHeight(picked, study.products, study.system);
          return [picked.x - 0.15, picked.x + picked.width + 0.15].map((x, face) => (
            <group key={`${level}-${face}`}>
              {/* One node per pallet, on the first pass only; the beam below stands for the level itself. */}
              {face === 0 &&
                palletCells(picked).map((spot, i) => {
                  const mine = on && design.cell === i,
                    id = shelf.cells?.[i] ?? shelf.productId,
                    own = study.products.find((p) => p.id === id);
                  return (
                    <Dot key={i} through={on || picked.palletsDeep === 1} position={[spot.x, shelf.y + 0.45 + (own?.height ?? product.height) / 24 + spot.rise, spot.z]} color={mine ? AMBER : own ? YELLOW : "#ffffff"} pixels={mine ? 19 : 13}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => node(e, () => design.onCell(level, i))}
                      onPointerOver={(e) => { e.stopPropagation(); cursor("pointer"); }} onPointerOut={() => cursor("")} />
                  );
                })}
              {level > 0 && (
                <Dot position={[x, shelf.y + 0.2, z]} color={on && design.cell === null ? AMBER : "#ffffff"} ring="#c96f00" pixels={on && design.cell === null ? 19 : 14}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => node(e, () => design.onShelf(level))}
                  onPointerOver={(e) => { e.stopPropagation(); cursor("pointer"); }} onPointerOut={() => cursor("")} />
              )}
              {on && face === 0 && design.cell !== null && palletCells(picked)[design.cell] && (() => {
                const spot = palletCells(picked)[design.cell!],
                  own = study.products.find((p) => p.id === (shelf.cells?.[design.cell!] ?? shelf.productId)) ?? product;
                return (
                  <mesh position={[spot.x, shelf.y + 0.45 + own.height / 24 + spot.rise, spot.z]} raycast={() => null}>
                    <boxGeometry args={[picked.cellDepth + 0.1, own.height / 12 + 0.1, picked.depth / picked.palletsAcross + 0.1]} />
                    <meshBasicMaterial color="#3a7bff" transparent opacity={0.45} depthWrite={false} />
                  </mesh>
                );
              })()}
              {on && face === 0 && (
                <mesh position={[picked.x + picked.width / 2, (shelf.y + above) / 2, z]} raycast={() => null}>
                  <boxGeometry args={[picked.width + 0.3, above - shelf.y, picked.depth]} />
                  <meshBasicMaterial color={AMBER} transparent opacity={0.28} depthWrite={false} />
                </mesh>
              )}
              {level > 0 &&
                [picked.z, picked.z + picked.depth].map((end) => (
                  <Dot key={end} position={[x, shelf.y + 0.2, end]} pixels={22} map={arrowsTexture()}
                    onPointerDown={(e) => { e.stopPropagation(); startLift(level, swapped(new THREE.Vector3(x, shelf.y, end), picked.turned)); }}
                    onClick={(e) => e.stopPropagation()}
                    onPointerOver={(e) => { e.stopPropagation(); cursor("ns-resize"); }} onPointerOut={() => cursor("")} />
                ))}
            </group>
          ));
        })}</Frame>}
      {picked && !design.place && design.multi.length < 2 && <Frame turned={picked.turned}>{
        ([0, 1] as const).map((side) => (
          <Dot key={`foot-${side}`} through position={[picked.x + picked.width / 2, 1.1 + (footLift?.side === side ? Math.max(0, footLift.y - 1.1) : (picked.feet?.[side] ?? 0)), side === 0 ? picked.z : picked.z + picked.depth]} ring="#1432d8" color={design.foot === side ? AMBER : "#7aa2ff"} pixels={design.foot === side ? 24 : 20}
            onPointerDown={(e) => { e.stopPropagation(); startFoot(side, swapped(new THREE.Vector3(picked.x + picked.width / 2, 1.1 + (picked.feet?.[side] ?? 0), side === 0 ? picked.z : picked.z + picked.depth), picked.turned)); }}
            onClick={(e) => node(e, () => design.onFoot(side))}
            onPointerOver={(e) => { e.stopPropagation(); cursor("ns-resize"); }} onPointerOut={() => cursor("")} />
        ))}</Frame>}
      {design.multi.length > 1 && design.multi.map((pick, n) => {
        const index = rows.findIndex((r) => r.id === pick.rowId),
          bay = own.bays.find((b) => b.row === index + 1 && Math.abs(b.z - pick.z0) < 0.01);
        if (!bay) return null;
        const shelves = bayShelves(bay, study.products, study.system),
          top = bayHeight(bay, study.products, study.system);
        let box: { at: [number, number, number]; size: [number, number, number] };
        if (pick.level !== null && pick.cell !== null && palletCells(bay)[pick.cell]) {
          const spot = palletCells(bay)[pick.cell],
            own = study.products.find((p) => p.id === (shelves[pick.level!]?.cells?.[pick.cell!] ?? shelves[pick.level!]?.productId)) ?? study.products[0];
          box = { at: [spot.x, (shelves[pick.level]?.y ?? 0) + 0.45 + own.height / 24 + spot.rise, spot.z], size: [bay.cellDepth + 0.1, own.height / 12 + 0.1, bay.depth / bay.palletsAcross + 0.1] };
        } else if (pick.level !== null && shelves[pick.level]) {
          const from = shelves[pick.level].y, to = shelves[pick.level + 1]?.y ?? top;
          box = { at: [bay.x + bay.width / 2, (from + to) / 2, bay.z + bay.depth / 2], size: [bay.width + 0.3, to - from, bay.depth] };
        } else box = { at: [bay.x + bay.width / 2, top / 2, bay.z + bay.depth / 2], size: [bay.width + 0.3, top, bay.depth] };
        return (
          <Frame key={n} turned={bay.turned}>
            <mesh position={box.at} raycast={() => null}>
              <boxGeometry args={box.size} />
              <meshBasicMaterial color="#3a7bff" transparent opacity={0.4} depthWrite={false} />
            </mesh>
          </Frame>
        );
      })}
      {picked && design.shelf === null && !design.place && design.multi.length < 2 && (
        <Frame turned={picked.turned}>
          <mesh position={[picked.x + picked.width / 2, bayHeight(picked, study.products, study.system) / 2, picked.z + picked.depth / 2]} raycast={() => null}>
            <boxGeometry args={[picked.width + 0.3, bayHeight(picked, study.products, study.system), picked.depth]} />
            <meshBasicMaterial color={AMBER} transparent opacity={0.28} depthWrite={false} />
          </mesh>
        </Frame>
      )}
      {lift && picked && (
        <Frame turned={picked.turned}>
          <mesh position={[picked.x + picked.width / 2, lift.y, picked.z + picked.depth / 2]} raycast={() => null}>
            <boxGeometry args={[picked.width + 0.4, 0.2, picked.depth]} />
            <meshBasicMaterial color={AMBER} transparent opacity={0.8} />
          </mesh>
        </Frame>
      )}
      {design.place?.preview?.rect && (() => {
        const r = design.place.preview.rect, w = r.x1 - r.x0, l = r.z1 - r.z0, color = design.place.preview.ok ? TEAL : RED,
          h = r.y1 !== undefined ? r.y1 - (r.y0 ?? 0) : 10;
        return (
          <group position={[r.x0 + w / 2, (r.y0 ?? 0) + h / 2, r.z0 + l / 2]}>
            <mesh raycast={() => null}>
              <boxGeometry args={[w + 0.2, h, l]} />
              <meshBasicMaterial color={color} transparent opacity={0.45} depthWrite={false} />
            </mesh>
            <lineSegments>
              <edgesGeometry args={[new THREE.BoxGeometry(w + 0.2, h, l)]} />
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
          // The volume is drawn only while pointed at or picked: the opening in the rack shows the tunnel.
          lit = on || hover === t.id,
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
              onPointerOver={(e) => { e.stopPropagation(); setHover(t.id); cursor(on ? "grab" : "pointer"); }}
              onPointerOut={() => { setHover(null); cursor(""); }}
            >
              <boxGeometry args={[w, h, l]} />
              <meshBasicMaterial color={AMBER} transparent opacity={on ? 0.3 : lit ? 0.18 : 0} depthWrite={false} />
            </mesh>
            {lit && (
              <lineSegments>
                <edgesGeometry args={[new THREE.BoxGeometry(w, h, l)]} />
                <lineBasicMaterial color={on ? "#a85a00" : AMBER} />
              </lineSegments>
            )}
          </group>
        );
      })}
    </group>
  );
}
