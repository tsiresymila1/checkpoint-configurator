import StorageSkuLoads from "./StorageSkuLoads";
import type { LoadOrigin } from "./pallet-load";
import { PalletAssembly } from "./PalletScene";
import {
  skuLoadPreviews,
  type SkuProduct,
} from "./features/projects/sku-products";
import { layerBoxes } from "./pallet-engine";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { OrbitControls, Line, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import {
  buildingResult,
  layout,
  palletCells,
  rackBlocks,
  bayHeight, bayShelves, levelPitch,
  rowSpec,
  rowsKey,
  type Study,
} from "./warehouse-study";
import { storageRules } from "./warehouse-systems";
import { frameStudy, type StudyView } from "./warehouse-camera";
import {
  stagePreview,
  productColors,
  type StudyStage,
  type PreviewBox,
  type MheRoute,
} from "./warehouse-preview";
import DesignLayer from "./WarehouseDesign";
import { PlanInfo, SceneInfo } from "./WarehouseInfo";
import { usePlanZoom } from "./warehouse-zoom";
import PlanEditor, { MeasureLayer } from "./WarehousePlanEditor";
import { underlayLength, type Underlay } from "./warehouse-underlay";
import type { Design, Measure } from "./warehouse-drag";
import { ZoneFloor, ZonePlan } from "./WarehouseZones";
import { createMheMotion, advanceMheMotion } from "./warehouse-motion";

export { productColors };
export type View = StudyView;
function PreviewParts({ parts }: { parts: PreviewBox[] }) {
  return parts.map((box, i) => {
    const material = (
      <meshStandardMaterial
        color={box.color}
        roughness={box.metalness ? 0.4 : 0.8}
        metalness={box.metalness ?? 0}
        transparent={box.opacity !== undefined}
        opacity={box.opacity ?? 1}
        depthWrite={box.opacity === undefined}
      />
    );
    return box.shape === "rounded" ? (
      <RoundedBox
        key={i}
        name={box.name}
        position={box.position}
        rotation={box.rotation}
        args={box.size}
        radius={Math.min(...box.size) * 0.12}
        smoothness={2}
      >
        {material}
      </RoundedBox>
    ) : (
      <mesh
        key={i}
        name={box.name}
        position={box.position}
        rotation={box.rotation}
      >
        {box.shape === "wheel" ? (
          <cylinderGeometry
            args={[box.size[1] / 2, box.size[1] / 2, box.size[0], 20]}
          />
        ) : (
          <boxGeometry args={box.size} />
        )}
        {material}
      </mesh>
    );
  });
}
function MovingMhe({
  route,
  parts,
  motion,
}: {
  route: MheRoute;
  parts: PreviewBox[];
  motion: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const journey = useMemo(
    () => createMheMotion(route.start, route.end),
    [route],
  );
  const localParts = parts.map((part) => ({
    ...part,
    position: [
      part.position[0] - route.x,
      part.position[1],
      part.position[2] - route.originZ,
    ] as [number, number, number],
  }));
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (ref.current) {
      ref.current.position.set(route.x, 0, journey.position);
      ref.current.rotation.y = journey.direction > 0 ? Math.PI : 0;
    }
    invalidate();
  }, [route, journey, invalidate]);
  useEffect(() => {
    if (motion) invalidate();
  }, [motion, invalidate]);
  useFrame((_, delta) => {
    if (!motion || route.end <= route.start || !ref.current) return;
    const dt = Math.min(delta, 0.1);
    advanceMheMotion(journey, dt);
    ref.current.position.z = journey.position;
    const target = journey.direction > 0 ? Math.PI : 0;
    const angle = Math.atan2(
      Math.sin(target - ref.current.rotation.y),
      Math.cos(target - ref.current.rotation.y),
    );
    ref.current.rotation.y +=
      Math.sign(angle) * Math.min(Math.abs(angle), dt * 4);
    invalidate();
  });
  return (
    <group ref={ref} name={`mhe-truck-${route.id}`}>
      <PreviewParts parts={localParts} />
    </group>
  );
}
function Instances({
  positions,
  size,
  color,
  angle = 0,
  opacity = 1,
}: {
  positions: [number, number, number][];
  size: [number, number, number];
  color: string;
  angle?: number;
  opacity?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useMemo(
    () => new THREE.BoxGeometry(...size).rotateZ(angle),
    [size[0], size[1], size[2], angle],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    positions.forEach((p, i) => {
      m.makeTranslation(...p);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [positions, invalidate]);
  return positions.length ? (
    <instancedMesh
      key={positions.length}
      ref={ref}
      args={[undefined, undefined, positions.length]}
      geometry={geometry}
    >
      <meshStandardMaterial
        color={color}
        roughness={0.7}
        opacity={opacity}
        transparent={opacity < 1}
        depthWrite={opacity === 1}
      />
    </instancedMesh>
  ) : null;
}
function World({
  skuProducts,
  study,
  stage,
  motion,
  view,
  reset,
  showPallets,
  showClearances,
  showColumns,
  showAisles,
  showWalls,
}: {
  showWalls: boolean;
  showAisles: boolean;
  study: Study;
  skuProducts: SkuProduct[];
  stage: StudyStage;
  motion: boolean;
  view: View;
  reset: number;
  showPallets: boolean;
  showClearances: boolean;
  showColumns: boolean;
}) {
  const skuPreview = useMemo(
    () => skuLoadPreviews(study, skuProducts),
    [study, skuProducts],
  );
  const detailedIds = new Set(
    stage === "product" ? skuPreview.loads.map((p) => p.id) : [],
  );
  const preview = useMemo(() => stagePreview(study, stage), [study, stage]);
  const frame =
    stage === "product" && skuPreview.focus ? skuPreview.focus : preview;
  const b = study.building,
    g = useMemo(() => buildingResult(study.building), [study.building]),
    r = useMemo(() => layout(study), [study]),
    turnedBays = useMemo(() => layout(study, true).bays.filter((x) => x.turned), [study]);
  const { camera, size, invalidate } = useThree(),
    controls = useRef<any>(null);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const target = frameStudy(
      camera,
      frame.width,
      frame.length,
      frame.height,
      size.width / Math.max(1, size.height),
      view,
    );
    camera.position.x += frame.minX;
    camera.position.z += frame.minZ;
    target.x += frame.minX;
    target.z += frame.minZ;
    camera.lookAt(target);
    camera.updateMatrixWorld();
    controls.current?.target.copy(target);
    controls.current?.update();
    invalidate();
  }, [
    camera,
    size.width,
    size.height,
    frame.width,
    frame.length,
    frame.height,
    frame.minX,
    frame.minZ,
    view,
    reset,
    stage,
    invalidate,
  ]);
  const columns = useMemo(
    () =>
      g.columns.map(
        (c) => [c.x, b.height / 2, c.z] as [number, number, number],
      ),
    [g, b.height],
  );
  return (
    <>
      <hemisphereLight args={["#ffffff", "#c7bca9", 2]} />
      <directionalLight
        position={[b.width, b.height * 3, b.length]}
        intensity={2.3}
      />
      <mesh name="building-floor" position={[b.width / 2, -0.18, b.length / 2]}>
        <boxGeometry args={[b.width, 0.3, b.length]} />
        <meshStandardMaterial color="#c5cfd3" />
      </mesh>
      <>
        <Line
          points={[
            [0, 0.03, 0],
            [b.width, 0.03, 0],
            [b.width, 0.03, b.length],
            [0, 0.03, b.length],
            [0, 0.03, 0],
          ]}
          color="#647c89"
          lineWidth={1.5}
        />
        {showWalls && (
          <>
            <Line
              points={[
                [0, b.height, 0],
                [b.width, b.height, 0],
              ]}
              color="#8a9ca6"
              lineWidth={1}
            />
            <Line
              points={[
                [0, b.height, 0],
                [0, b.height, b.length],
              ]}
              color="#8a9ca6"
              lineWidth={1}
            />
            <mesh position={[b.width / 2, b.height / 2, 0]}>
              <boxGeometry args={[b.width, b.height, 0.1]} />
              <meshStandardMaterial
                color="#91a5af"
                transparent
                opacity={0.12}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, b.height / 2, b.length / 2]}>
              <boxGeometry args={[0.1, b.height, b.length]} />
              <meshStandardMaterial
                color="#91a5af"
                transparent
                opacity={0.12}
                depthWrite={false}
              />
            </mesh>
            <Line
              points={[
                [0, b.height, b.length],
                [b.width, b.height, b.length],
              ]}
              color="#8a9ca6"
              lineWidth={1}
            />
            <Line
              points={[
                [b.width, b.height, 0],
                [b.width, b.height, b.length],
              ]}
              color="#8a9ca6"
              lineWidth={1}
            />
            <mesh position={[b.width / 2, b.height / 2, b.length]}>
              <boxGeometry args={[b.width, b.height, 0.1]} />
              <meshStandardMaterial
                color="#91a5af"
                transparent
                opacity={0.12}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[b.width, b.height / 2, b.length / 2]}>
              <boxGeometry args={[0.1, b.height, b.length]} />
              <meshStandardMaterial
                color="#91a5af"
                transparent
                opacity={0.12}
                depthWrite={false}
              />
            </mesh>
          </>
        )}
        {showAisles && (stage === "storage" || stage === "mhe") &&
          r.accessAisles.map((aisle, i) => (
            <mesh
              key={`aisle-${i}`}
              position={[
                aisle.x + aisle.width / 2,
                0.005,
                aisle.z + aisle.depth / 2,
              ]}
            >
              <boxGeometry args={[aisle.width, 0.02, aisle.depth]} />
              <meshBasicMaterial
                color={aisle.side === "loading" ? "#c5ddda" : "#d4e1e7"}
              />
            </mesh>
          ))}
        {showClearances && (
          <>
            {[
              [b.width / 2, b.front / 2, b.width, b.front],
              [b.width / 2, b.length - b.back / 2, b.width, b.back],
              [b.left / 2, b.length / 2, b.left, b.length],
              [b.width - b.right / 2, b.length / 2, b.right, b.length],
            ].map(([x, z, w, d], i) =>
              w > 0 && d > 0 ? (
                <mesh key={i} position={[x, 0.015, z]}>
                  <boxGeometry args={[w, 0.025, d]} />
                  <meshBasicMaterial color="#c6d1d4" />
                </mesh>
              ) : null,
            )}
            <Instances
              positions={g.columns.map((c) => [c.x, 0.035, c.z])}
              size={[
                b.columnWidth + b.columnGap * 2,
                0.04,
                b.columnDepth + b.columnGap * 2,
              ]}
              color="#c49e85"
            />
          </>
        )}
        {showColumns && (
          <Instances
            positions={columns}
            size={[b.columnWidth, b.height, b.columnDepth]}
            color="#78878d"
            opacity={0.4}
          />
        )}
      </>
      {stage === "operation" && preview.minZ < 0 && (
        <mesh position={[b.width / 2, -0.22, preview.minZ / 2]}>
          <boxGeometry args={[b.width, 0.25, -preview.minZ]} />
          <meshStandardMaterial color="#b6c1c5" roughness={0.95} />
        </mesh>
      )}
      <group name={`${stage}-equipment`}>
        <PreviewParts
          key={stage}
          parts={preview.boxes.filter(
            (p) =>
              p.vehicle === undefined && !detailedIds.has(p.productId ?? ""),
          )}
        />
        {preview.routes.map((route) => (
          <MovingMhe
            key={route.id}
            route={route}
            parts={preview.boxes.filter((p) => p.vehicle === route.id)}
            motion={motion}
          />
        ))}
      </group>
      {stage === "product" &&
        skuPreview.loads.map((load) => (
          <group
            key={load.id}
            name={`sku-product-${load.id}`}
            position={load.position}
            rotation={[0, Math.PI / 2, 0]}
            scale={1000 / 304.8}
          >
            <PalletAssembly
              p={load.settings.p}
              pattern={load.pattern}
              packaging={load.settings.packaging}
              alignment={load.settings.alignment}
            />
          </group>
        ))}
      {preview.routes
        .filter((route) => route.end > route.start)
        .map((route) => (
          <Line
            key={`route-${route.id}`}
            points={[
              [route.x, 0.06, route.start],
              [route.x, 0.06, route.end],
            ]}
            color="#71969d"
            lineWidth={1}
            dashed
            dashSize={2}
            gapSize={2}
          />
        ))}
      {(stage === "storage" ? [false, true].flatMap((turned) => study.products.map((p, index) => ({ p, index, turned }))) : []).map(({ p, index, turned }) => {
        const sourceLoad = skuPreview.loads.find((load) => load.id === p.id);
        const origins: LoadOrigin[] = [];
        // The racks of turned rows are built in the frame of their row and turned into place as a whole.
        const parts = (turned ? turnedBays : r.bays.filter((x) => !x.turned)).filter((x) => x.productId === p.id || x.shelves?.some((l) => l.productId === p.id || l.cells?.includes(p.id))),
          pitch = levelPitch(p, study.system),
          rules = storageRules[study.system];
        // Rows can have their own number of levels: the posts are as tall as their bay.
        const top = Math.max(0, ...parts.map((x) => x.levels));
        const wires = new Map<string, { size: [number, number, number]; positions: [number, number, number][] }>();
        const wire = (size: [number, number, number], at: [number, number, number]) => {
          const key = size.join();
          if (!wires.has(key)) wires.set(key, { size, positions: [] });
          wires.get(key)!.positions.push(at);
        };
        const posts = new Map<number, [number, number, number][]>(),
          beams = new Map<number, [number, number, number][]>(),
          rails = new Map<number, [number, number, number][]>(),
          pallets: [number, number, number][] = [],
          loads: [number, number, number][] = [];
        const carts: [number, number, number][] = [],
          rollers: [number, number, number][] = [],
          vehicles: [number, number, number][] = [];
        for (const bay of parts) {
          // The frame is drawn with the product of the row; a level may hold another one.
          const frame = bay.productId === p.id,
            shelves = bayShelves(bay, study.products, study.system),
            h = bayHeight(bay, study.products, study.system);
          const blocks = rackBlocks(bay),
            cells = palletCells(bay);
          const supports = blocks.flatMap((block) =>
            Array.from(
              { length: Math.round(block.width / bay.cellDepth) + 1 },
              (_, i) => block.x + i * bay.cellDepth,
            ),
          );
          // A frame between two bays of the same tunnel would stand in the middle of the passage:
          // it starts above it. The frames at both sides of the opening reach the floor.
          const open = (edge: number) =>
            !!bay.passage &&
            parts.some((o) => o !== bay && o.passage && o.row === bay.row && Math.abs((edge === bay.z ? o.z + o.depth : o.z) - edge) < 0.5);
          for (const x of frame ? supports : [])
            for (const [edge, z] of [[bay.z, bay.z + 0.07], [bay.z + bay.depth, bay.z + bay.depth - 0.07]]) {
              const bottom = Math.max(open(edge) ? (shelves[bay.from ?? 0]?.y ?? 0) : 0, bay.feet?.[edge === bay.z ? 0 : 1] ?? 0),
                tall = h - bottom;
              if (tall > 0.01) posts.set(tall, [...(posts.get(tall) ?? []), [x, bottom + tall / 2, z]]);
            }
          let remaining = bay.shelves ? Infinity : shownFull(study, r.capacity) ? bay.positions : bay.allocated;
          for (let level = 0; level < bay.levels; level++) {
            // The levels under a tunnel (or the floor level left empty) have no beam and no load.
            const bare = level < (bay.from ?? 0),
              y = shelves[level].y,
              deck = shelves[level].deck,
              here = shelves[level].cells,
              holds = here ? here.includes(p.id) : shelves[level].productId === p.id;
            if (frame && !bare && level > 0 && (deck === "mesh" || deck === "solid"))
              for (const block of blocks) {
                const cx = block.x + block.width / 2;
                if (deck === "solid") wire([block.width, 0.08, bay.depth], [cx, y + 0.3, bay.z + bay.depth / 2]);
                else {
                  for (let dx = 0.25; dx < block.width; dx += 0.5) wire([0.04, 0.04, bay.depth], [block.x + dx, y + 0.31, bay.z + bay.depth / 2]);
                  for (let dz = 0.5; dz < bay.depth; dz += 1) wire([block.width, 0.04, 0.04], [cx, y + 0.31, bay.z + dz]);
                }
              }
            if (!bare && rules?.mechanism.startsWith("shuttle"))
              vehicles.push([
                bay.transferGap
                  ? bay.x +
                    (bay.cellDepth * bay.palletsDeep) / 2 +
                    bay.transferGap / 2
                  : bay.x + bay.width - bay.cellDepth / 2,
                y + 0.02,
                bay.z + bay.depth / 2,
              ]);
            const group = beams.get(bay.depth) ?? [];
            for (const x of rules?.mechanism === "drive" || bare || !frame ? [] : supports)
              group.push([
                x,
                y +
                  0.22 +
                  Math.max(0, bay.x + bay.width - bay.cellDepth / 2 - x) *
                    bay.incline,
                bay.z + bay.depth / 2,
              ]);
            beams.set(bay.depth, group);
            for (const block of bare || !frame || deck ? [] : blocks) {
              const rail = rails.get(block.width) ?? [];
              for (let lane = 0; lane < bay.palletsAcross; lane++)
                for (const edge of [0.12, bay.depth / bay.palletsAcross - 0.12])
                  rail.push([
                    block.x + block.width / 2,
                    y +
                      0.18 +
                      ((bay.palletsDeep - 1) * bay.cellDepth * bay.incline) / 2,
                    bay.z + (lane * bay.depth) / bay.palletsAcross + edge,
                  ]);
              rails.set(block.width, rail);
            }
            if (showPallets && !bare && holds)
              for (
                let cell = 0;
                cell < cells.length && remaining > 0;
                cell++, remaining--
              ) {
                const { x, z, rise } = cells[cell];
                if (here && here[cell] !== p.id) continue;
                origins.push({
                  position: [
                    x * 0.3048,
                    (y + 0.31 + rise) * 0.3048,
                    z * 0.3048,
                  ],
                  rotation: bay.crosswise ? Math.PI / 2 : 0,
                  tilt: -Math.atan(bay.incline),
                });
                pallets.push([x, y + 0.23 + rise, z]);
                loads.push([x, y + 0.45 + p.height / 24 + rise, z]);
              }
            if (showPallets && !bare && rules?.mechanism === "cart")
              for (const cell of cells)
                carts.push([cell.x, y + 0.12 + cell.rise, cell.z]);
            if (showPallets && !bare && rules?.mechanism === "roller")
              for (const cell of cells)
                for (let roller = 0; roller < 5; roller++) {
                  const dx = ((roller - 2) * bay.cellDepth) / 5;
                  rollers.push([
                    cell.x + dx,
                    y + 0.13 + cell.rise - dx * bay.incline,
                    cell.z,
                  ]);
                }
          }
        }
        if (turned && !parts.length) return null;
        const content = (
          <group key={p.id} name={`storage-${p.id}${turned ? "-turned" : ""}`}>
            {[...posts].map(([height, positions]) => (
              <Instances
                key={height}
                positions={positions}
                size={[0.13, height, 0.13]}
                color="#244f60"
              />
            ))}
            {[...wires].map(([key, { size, positions }]) => (
              <Instances key={`deck-${key}`} positions={positions} size={size} color="#8d99a0" />
            ))}
            {[...beams].map(([depth, positions]) => (
              <Instances
                key={depth}
                positions={positions}
                size={[0.12, 0.18, depth]}
                color="#d2954d"
              />
            ))}
            {[...rails].map(([width, positions]) => (
              <Instances
                key={`rail-${width}`}
                positions={positions}
                size={[width, 0.12, 0.12]}
                color="#73878d"
                angle={-Math.atan(rules?.incline ?? 0)}
              />
            ))}
            {rules?.crossTransfer &&
              parts.length > 0 &&
              Array.from(new Set(parts.map((b) => b.row))).map((row) => {
                const rowBays = parts.filter((b) => b.row === row),
                  first = rowBays[0],
                  last = rowBays[rowBays.length - 1],
                  start = first.z,
                  end = last.z + last.depth;
                return (
                  <Instances
                    key={`transfer-${row}`}
                    positions={Array.from(
                      { length: Math.max(...rowBays.map((x) => x.levels)) },
                      (_, level) =>
                        [-0.3, 0.3].map(
                          (offset) =>
                            [
                              first.x +
                                (first.cellDepth * first.palletsDeep) / 2 +
                                first.transferGap / 2 +
                                offset,
                              level * pitch + 0.03,
                              (start + end) / 2,
                            ] as [number, number, number],
                        ),
                    ).flat()}
                    size={[0.08, 0.08, end - start]}
                    color="#298c83"
                  />
                );
              })}
            <Instances
              positions={carts}
              size={[p.palletLength / 12 - 0.1, 0.12, p.palletWidth / 12 - 0.1]}
              color="#9ba8ac"
            />
            <Instances
              positions={rollers}
              size={[0.12, 0.14, p.palletWidth / 12 + 0.2]}
              color="#98a6ac"
            />
            <Instances
              positions={vehicles}
              size={[
                Math.min(p.palletLength / 12, 3),
                0.12,
                Math.min(p.palletWidth / 12, 2.7),
              ]}
              color="#298c83"
            />
            {rules?.mechanism.startsWith("shuttle") && parts.length > 0 && (
              <group
                position={[
                  parts[0].x + parts[0].width + 1.5,
                  0,
                  parts[0].z + parts[0].depth / 2,
                ]}
              >
                <mesh position={[0, (top * pitch) / 2, 0]}>
                  <boxGeometry
                    args={[
                      0.18,
                      top * pitch,
                      Math.min(p.palletWidth / 12 + 1, 4.5),
                    ]}
                  />
                  <meshStandardMaterial color="#4f6872" />
                </mesh>
                <mesh position={[0, 0.15, 0]}>
                  <boxGeometry
                    args={[
                      Math.min(p.palletLength / 12, 4),
                      0.3,
                      Math.min(p.palletWidth / 12, 3.5),
                    ]}
                  />
                  <meshStandardMaterial color="#298c83" />
                </mesh>
              </group>
            )}
            {showPallets &&
              (sourceLoad ? (
                <StorageSkuLoads
                  settings={sourceLoad.settings}
                  pattern={sourceLoad.pattern}
                  origins={origins}
                  budget={Math.floor(
                    20000 / Math.max(1, skuPreview.loads.length),
                  )}
                />
              ) : (
                <>
                  <Instances
                    positions={pallets}
                    size={
                      parts[0]?.crosswise
                        ? [p.palletWidth / 12, 0.3, p.palletLength / 12]
                        : [p.palletLength / 12, 0.3, p.palletWidth / 12]
                    }
                    color="#9d825c"
                  />
                  <Instances
                    positions={loads}
                    size={
                      parts[0]?.crosswise
                        ? [p.width / 12, p.height / 12, p.length / 12]
                        : [p.length / 12, p.height / 12, p.width / 12]
                    }
                    color={productColors[index % 4]}
                  />
                </>
              ))}
          </group>
        );
        // Turn the row's own frame (x across, z along) onto the floor: x and z swap, a turn of a quarter and a flip.
        return turned ? (
          <group key={`${p.id}-turned`} scale={[1, 1, -1]}>
            <group rotation={[0, Math.PI / 2, 0]}>{content}</group>
          </group>
        ) : content;
      })}
      {stage === "storage" &&
        study.rowsKey === rowsKey(study) &&
        (study.rows ?? []).filter((row) => row.guards).flatMap((row) => {
          const w = rowSpec(study, row.productId).width;
          return [row.z0 - 0.45, row.z1 + 0.45].map((z) => (
            <mesh key={`${row.id}-${z}`} position={row.turned ? [z, 0.8, row.x + w / 2] : [row.x + w / 2, 0.8, z]}>
              <boxGeometry args={row.turned ? [0.5, 1.6, w + 0.6] : [w + 0.6, 1.6, 0.5]} />
              <meshStandardMaterial color="#f2b705" />
            </mesh>
          ));
        })}
      <OrbitControls
        ref={controls}
        makeDefault
        maxPolarAngle={Math.PI / 2.01}
        minDistance={5}
        maxDistance={10000}
        enableDamping={false}
      />
    </>
  );
}
/** Racks placed by hand are shown full: a rack with a product on it never looks empty because the demand is
 *  already met elsewhere. Past this many positions only the demand is drawn, to keep the view fluid. */
const shownFull = (study: Study, capacity: number) => !!study.rows && study.rowsKey === rowsKey(study) && capacity <= 20000;

/** The imported plan, laid on the floor of the 3D view. */
export function PlanFloor({ underlay: u }: { underlay: Underlay }) {
  const invalidate = useThree((s) => s.invalidate);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let gone = false;
    const loaded = new THREE.TextureLoader().load(u.src, (t) => {
      if (gone) return;
      t.colorSpace = THREE.SRGBColorSpace;
      setTexture(t);
      invalidate();
    });
    return () => { gone = true; loaded.dispose(); setTexture(null); };
  }, [u.src, invalidate]);
  const length = underlayLength(u);
  return texture ? (
    <mesh position={[u.x + u.width / 2, 0.03, u.z + length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[u.width, length]} />
      <meshBasicMaterial map={texture} transparent opacity={u.opacity} depthWrite={false} />
    </mesh>
  ) : null;
}
export default function WarehouseStudyView({
  skuProducts = [],
  study,
  stage,
  motion,
  plan,
  view,
  reset,
  showPallets,
  showClearances,
  showColumns = true,
  showAisles = true,
  showWalls = true,
  showInfo = false,
  design,
  margin = 5,
  underlay,
  measure,
  tracing = false,
  planLayer,
}: {
  /** Shows the imported plan at every stage, not only with the racking. */
  tracing?: boolean;
  /** Drawn over the 2D plan, in feet: the editor of the zones. */
  planLayer?: (svg: RefObject<SVGSVGElement | null>) => ReactNode;
  measure?: Measure;
  underlay?: Underlay | null;
  design?: Design;
  study: Study;
  skuProducts?: SkuProduct[];
  stage: StudyStage;
  motion: boolean;
  plan: boolean;
  view: View;
  reset: number;
  showPallets: boolean;
  showClearances: boolean;
  showColumns?: boolean;
  showAisles?: boolean;
  showWalls?: boolean;
  showInfo?: boolean;
  /** Room kept around the building on the 2D plan (ft). */
  margin?: number;
}) {
  const skuPreview = useMemo(
    () => skuLoadPreviews(study, skuProducts),
    [study, skuProducts],
  );
  const detailedIds = new Set(
    stage === "product" ? skuPreview.loads.map((p) => p.id) : [],
  );
  const b = study.building,
    g = useMemo(() => buildingResult(b), [b]),
    r = useMemo(() => layout(study), [study]),
    ownBays = useMemo(() => layout(study, true).bays, [study]),
    preview = useMemo(() => stagePreview(study, stage), [study, stage]),
    planSvg = useRef<SVGSVGElement>(null),
    zoom = usePlanZoom({ x: preview.minX - margin, y: preview.minZ - margin, width: preview.width + 2 * margin, height: preview.length + 2 * margin }, planSvg, plan);
  if (!plan)
    return (
      <Canvas
        frameloop="demand"
        camera={{ fov: 38, near: 0.1, far: 10000 }}
        dpr={[1, 1.5]}
        onPointerMissed={() => { design?.onSelect([]); design?.onTunnel(null); design?.onBay(null); }}
      >
        <World
          {...{
            study,
            skuProducts,
            stage,
            motion,
            view,
            reset,
            showPallets: showPallets && r.allocated <= 20000,
            showClearances,
            showColumns,
            showAisles,
            showWalls,
          }}
        />
        <ZoneFloor zones={study.zones} />
        {underlay && (tracing || stage === "storage") && <PlanFloor underlay={underlay} />}
        {design && stage === "storage" && <DesignLayer study={study} design={design} />}
        {showInfo && stage === "storage" && <SceneInfo study={study} topOf={(levels) => levels * levelPitch(study.products[0], study.system)} />}
      </Canvas>
    );
  return (
    <div className="study-planbox">
    <div className="study-zoom" role="group" aria-label="Zoom of the plan">
      <button type="button" aria-label="Zoom in" title="Zoom in (mouse wheel)" onClick={zoom.zoomIn}>+</button>
      <button type="button" aria-label="Zoom out" title="Zoom out (mouse wheel)" onClick={zoom.zoomOut}>−</button>
      <button type="button" aria-label="Show the whole plan" title="Show the whole plan" disabled={zoom.zoom === 1} onClick={zoom.fit}>Fit</button>
    </div>
    <svg
      ref={planSvg}
      className="study-plan"
      viewBox={`${zoom.frame.x} ${zoom.frame.y} ${zoom.frame.width} ${zoom.frame.height}`}
      role="img"
      aria-label={`Warehouse ${stage} plan with building, columns and stage equipment in feet`}
    >
      {stage === "operation" && preview.minZ < 0 && (
        <rect
          x={0}
          y={preview.minZ}
          width={b.width}
          height={-preview.minZ}
          fill="#b6c1c5"
        />
      )}
      <rect
        width={b.width}
        height={b.length}
        fill="#dce2e3"
        stroke={showWalls ? "#647c89" : "none"}
        strokeWidth={0.5}
      />
      <rect
        x={b.left}
        y={b.front}
        width={Math.max(0, g.usableWidth)}
        height={Math.max(0, g.usableLength)}
        fill="#eef1f2"
      />
      {showAisles && (stage === "storage" || stage === "mhe") &&
        r.accessAisles.map((aisle, i) => {
          const name = `${aisle.side === "loading" ? "Loading aisle" : aisle.side === "unloading" ? "Unloading aisle" : "Forklift aisle"} · ${aisle.width} ft`,
            size = Math.min(aisle.width * 0.4, aisle.depth / (name.length * 0.65), Math.max(b.width, b.length) / 60),
            x = aisle.x + aisle.width / 2,
            y = aisle.z + aisle.depth / 2;
          return (
            <g key={`aisle-${i}`}>
              <rect x={aisle.x} y={aisle.z} width={aisle.width} height={aisle.depth} fill={aisle.side === "loading" ? "#c5ddda" : "#d4e1e7"}>
                <title>{name}</title>
              </rect>
              <text x={x} y={y} transform={`rotate(-90 ${x} ${y})`} textAnchor="middle" dominantBaseline="central" fontSize={size} fill="#3d5a66" pointerEvents="none">
                {name}
              </text>
            </g>
          );
        })}
      <ZonePlan study={study} />
      {showClearances &&
        g.columns.map((c, i) => (
          <rect
            key={i}
            x={c.x - b.columnWidth / 2 - b.columnGap}
            y={c.z - b.columnDepth / 2 - b.columnGap}
            width={b.columnWidth + 2 * b.columnGap}
            height={b.columnDepth + 2 * b.columnGap}
            fill="#c49e85"
          />
        ))}
      {underlay && (tracing || stage === "storage") && (
        <image href={underlay.src} x={underlay.x} y={underlay.z} width={underlay.width} height={underlayLength(underlay)} opacity={underlay.opacity} preserveAspectRatio="none" />
      )}
      {stage === "storage" &&
        study.rowsKey === rowsKey(study) &&
        (study.rows ?? []).filter((row) => row.guards).flatMap((row) => {
          const w = rowSpec(study, row.productId).width;
          return [row.z0 - 0.9, row.z1 + 0.2].map((y) => (
            <rect key={`${row.id}-${y}`} {...(row.turned ? { x: y, y: row.x - 0.3, width: 0.7, height: w + 0.6 } : { x: row.x - 0.3, y, width: w + 0.6, height: 0.7 })} fill="#f2b705" stroke="#7a5b00" strokeWidth={0.1}>
              <title>Row protector</title>
            </rect>
          ));
        })}
      {stage === "storage" &&
        ownBays.flatMap((bay, i) => [
          ...rackBlocks(bay).map((block, j) => (
            <rect
              key={`${i}-${j}`}
              {...(bay.turned ? { x: bay.z, y: block.x, width: bay.depth, height: block.width } : { x: block.x, y: bay.z, width: block.width, height: bay.depth })}
              fill={
                showPallets
                  ? productColors[
                      study.products.findIndex((p) => p.id === bay.productId) %
                        4
                    ]
                  : "#79959f"
              }
              stroke="#244f60"
              strokeWidth=".15"
            >
              <title>
                {study.products.find((p) => p.id === bay.productId)?.name}:{" "}
                {bay.allocated}/{bay.positions} positions · {bay.levels} levels
                {" · "}
                {bay.palletsDeep} deep · {storageRules[study.system]?.rotation}
              </title>
            </rect>
          )),
          ...(bay.transferGap
            ? [
                <rect
                  key={`transfer-${i}`}
                  {...(bay.turned
                    ? { x: bay.z, y: bay.x + (bay.cellDepth * bay.palletsDeep) / 2, width: bay.depth, height: bay.transferGap }
                    : { x: bay.x + (bay.cellDepth * bay.palletsDeep) / 2, y: bay.z, width: bay.transferGap, height: bay.depth })}
                  fill="#b9d9d3"
                >
                  <title>Shuttle transfer lane · no pallet positions</title>
                </rect>,
              ]
            : []),
        ])}
      {preview.routes.map((route) => (
        <line
          key={`route-${route.id}`}
          x1={route.x}
          x2={route.x}
          y1={route.start}
          y2={route.end}
          stroke="#71969d"
          strokeWidth={0.3}
          strokeDasharray="2 2"
        />
      ))}
      {preview.boxes
        .filter((box) => !detailedIds.has(box.productId ?? ""))
        .sort((a, b) => a.position[1] - b.position[1])
        .map((box, i) => (
          <rect
            key={`equipment-${i}`}
            x={box.position[0] - box.size[0] / 2}
            y={box.position[2] - box.size[2] / 2}
            width={box.size[0]}
            height={box.size[2]}
            fill={box.color}
            fillOpacity={box.opacity ?? 1}
            transform={`rotate(${(-(box.rotation?.[1] ?? 0) * 180) / Math.PI} ${box.position[0]} ${box.position[2]})`}
          >
            <title>{box.name}</title>
          </rect>
        ))}
      {stage === "product" &&
        skuPreview.loads.map((load) => (
          <g key={load.id}>
            <rect
              x={load.position[0] - load.settings.p.palletWidth / 609.6}
              y={load.position[2] - load.settings.p.palletLength / 609.6}
              width={load.settings.p.palletWidth / 304.8}
              height={load.settings.p.palletLength / 304.8}
              fill="#99754d"
            />
            {layerBoxes(
              load.pattern,
              load.settings.p,
              load.settings.p.layers - 1,
              load.settings.alignment,
            ).map((box, i) => (
              <rect
                key={i}
                x={
                  load.position[0] +
                  (box.y - load.settings.p.palletWidth / 2) / 304.8
                }
                y={
                  load.position[2] +
                  (load.settings.p.palletLength / 2 - box.x - box.length) /
                    304.8
                }
                width={box.width / 304.8}
                height={box.length / 304.8}
                fill={
                  load.settings.packaging === "tote"
                    ? "#597f87"
                    : load.settings.packaging === "bag"
                      ? "#d7bd8e"
                      : "#cba16f"
                }
                stroke="var(--background)"
                strokeWidth={0.02}
              >
                <title>
                  {load.settings.packaging} - {load.settings.p.layers} layers
                </title>
              </rect>
            ))}
          </g>
        ))}
      {showColumns &&
        g.columns.map((c, i) => (
          <rect
            key={i}
            x={c.x - b.columnWidth / 2}
            y={c.z - b.columnDepth / 2}
            width={b.columnWidth}
            height={b.columnDepth}
            fill="#53636a"
          />
        ))}
      {design && stage === "storage" && <PlanEditor study={study} design={design} svg={planSvg} />}
      {showInfo && stage === "storage" && <PlanInfo study={study} />}
      {planLayer?.(planSvg)}
      {measure && (tracing || stage === "storage") && <MeasureLayer measure={measure} size={Math.max(b.width, b.length)} svg={planSvg} />}
    </svg>
    </div>
  );
}
