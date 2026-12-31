import { useEffect, useMemo, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { PlanFloor } from "@/WarehouseStudyView";
import DesignLayer from "@/WarehouseDesign";
import { frameStudy } from "@/warehouse-camera";
import type { Design } from "@/warehouse-drag";
import { buildingResult, layout, type Study, type Zone } from "@/warehouse-study";
import type { Underlay } from "@/warehouse-underlay";
import { doorsOf } from "../domain/doors";
import { OUTSIDE, type PlanDrawing } from "../domain/plan";
import { atDocks, inAisle, obstacles } from "./place";
import Racks from "./racks";
import Shell from "./shell";
import Signs from "./signs";
import Movers from "./truck";
import { placeMovers } from "./traffic";
import Walk from "./walk";
import Zones, { Board } from "./zones";

export type SceneView = "Inside" | "Aisle" | "Overview" | "Top";
export type SceneProps = { study: Study; /** What was read on a plan, with the places of its doors. */ drawing?: PlanDrawing; doors: number; racks: boolean; clash?: { x: number; z: number }[]; view: SceneView; reset: number; zone?: string | null; onZone?: (id: string) => void; onMoveZone?: (zone: Zone) => void; design?: Design; underlay?: Underlay | null };

/** Daylight from the ceiling: one light casts the shadows, the room itself gives the rest. */
function Light({ study }: { study: Study }) {
  const { gl, scene, invalidate } = useThree(), { width: w, length: l, height: h } = study.building,
    sun = useRef<THREE.DirectionalLight>(null), reach = Math.hypot(w, l) / 2 + 10;
  useEffect(() => {
    const maker = new THREE.PMREMGenerator(gl), room = new RoomEnvironment(), made = maker.fromScene(room, 0.04);
    scene.environment = made.texture;
    scene.environmentIntensity = 0.3;
    invalidate();
    room.dispose();
    return () => { scene.environment = null; made.dispose(); maker.dispose(); };
  }, [gl, scene, invalidate]);
  // Nothing moves on its own here: the shadows are worked out again only when the study changes.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, study, invalidate]);
  useEffect(() => { const s = sun.current; if (s) { s.target.position.set(w / 2, 0, l / 2); s.target.updateMatrixWorld(); s.shadow.camera.updateProjectionMatrix(); } }, [w, l, reach]);
  return (
    <>
      <hemisphereLight args={["#ffffff", "#a9a59b", 0.75]} />
      <directionalLight ref={sun} position={[w / 2 + h * 1.2, h * 5, l / 2 + h * 0.8]} intensity={1.55} castShadow shadow-mapSize={[4096, 4096]} shadow-bias={-0.0006} shadow-normalBias={0.12}
        shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-near={1} shadow-camera-far={h * 12} />
    </>
  );
}

/** The whole building from above, turned with the mouse. */
function Orbit({ study, view, reset }: { study: Study; view: SceneView; reset: number }) {
  const { camera, size, invalidate } = useThree(), controls = useRef<any>(null), { width, length, height } = study.building;
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    camera.fov = 38;
    camera.rotation.order = "XYZ";
    const aspect = size.width / Math.max(1, size.height),
      target = frameStudy(camera, width, length, height, aspect, view === "Top" ? "Top" : "Isometric");
    // Seen from the docks: the areas are in front, the racking behind them.
    if (view === "Overview") {
      let far = camera.position.distanceTo(target) * 0.86;
      target.z -= length * 0.04;
      const from = new THREE.Vector3(width > length ? -0.55 : -0.95, 0.72, -1).normalize(), corner = new THREE.Vector3(),
        corners = [0, width].flatMap((x) => [0, length].flatMap((z) => [[x, 0, z], [x, height, z]])) as [number, number, number][];
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      // Farther until the four corners are in the picture: a long building goes out of it on one side.
      for (let i = 0; i < 30; i++, far *= 1.05) {
        camera.position.copy(target).addScaledVector(from, far);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        if (corners.every((c) => { corner.set(...c).project(camera); return Math.abs(corner.x) < 0.96 && Math.abs(corner.y) < 0.96; })) break;
      }
    }
    // A close near plane would make the floor and what is painted on it flicker from this far.
    camera.near = Math.max(1, camera.position.distanceTo(target) / 150);
    camera.updateProjectionMatrix();
    controls.current?.target.copy(target);
    controls.current?.update();
    invalidate();
  }, [camera, size.width, size.height, width, length, height, view, reset, invalidate]);
  return <OrbitControls ref={controls} makeDefault enableDamping={false} maxPolarAngle={Math.PI / 2 - 0.02} minDistance={8} />;
}

function World({ study, doors, racks, clash, view, reset, zone, onZone, onMoveZone, design, underlay, drawing }: SceneProps) {
  const b = study.building, inside = view === "Inside" || view === "Aisle",
    grid = useMemo(() => buildingResult(b), [b]),
    result = useMemo(() => layout(study), [study]),
    zones = study.zones ?? [],
    places = useMemo(() => doorsOf(b, study.zones, doors, drawing), [b, doors, study.zones, drawing]),
    bays = racks ? result.bays : [],
    aisles = racks ? result.accessAisles : [],
    blocks = useMemo(() => obstacles(study, bays), [study, racks]),
    // A new standing place only when the view is asked again: the person is not moved by each change of the study.
    stand = useMemo(() => (view === "Aisle" ? inAisle(study, aisles, blocks) : atDocks(study, blocks)), [view, reset, b.width, b.length, racks]),
    movers = useMemo(() => placeMovers(study, aisles, blocks, atDocks(study, blocks)), [study, racks, blocks]);
  const storage = zones.length ? Math.max(...zones.map((z) => (z.z < b.length / 2 ? z.z + z.length : 0))) : 0;
  return (
    <>
      <color attach="background" args={["#dbe6ec"]} />
      <fog attach="fog" args={["#dbe6ec", Math.max(b.width, b.length) * 2.5, Math.max(b.width, b.length) * 8]} />
      <Light study={study} />
      <Shell building={b} grid={grid} doors={places} clash={clash} />
      <Zones zones={zones.filter((z) => z.name !== OUTSIDE)} building={b} selected={zone} inside={inside} onSelect={inside ? undefined : onZone} onMove={inside ? undefined : onMoveZone} />
      {racks ? <><Racks study={study} /><Signs study={study} aisles={aisles} /></> : <Board at={[b.width / 2, 10, (storage + b.length) / 2]} text="Storage" note="Racking comes next" ground="#1f6f6a" inside={inside} />}
      <Movers {...movers} />
      {underlay && !racks && <PlanFloor underlay={underlay} />}
      {inside ? <Walk stand={stand} building={b} blocks={blocks} /> : <Orbit study={study} view={view} reset={reset} />}
      {design && racks && !inside && <DesignLayer study={study} design={design} />}
    </>
  );
}

/** The warehouse of the study in 3D, from inside or from above. */
export default function Scene(props: SceneProps) {
  return (
    <Canvas shadows={{ type: THREE.PCFSoftShadowMap }} frameloop="demand" dpr={[1, 1.75]} camera={{ fov: 38, near: 0.2, far: 10000 }} gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.2 }}
      onPointerMissed={() => { props.design?.onSelect([]); props.design?.onTunnel(null); }}>
      <World {...props} />
    </Canvas>
  );
}
