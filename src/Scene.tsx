import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Line, OrbitControls, Html } from "@react-three/drei";
import * as THREE from "three";
import type { Layout } from "./types";
import { frameWarehouse } from "./warehouse-camera";

class SceneBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="scene-fallback">
        3D is unavailable on this device. Select 2D plan to continue.
      </div>
    ) : (
      this.props.children
    );
  }
}

function Box({
  position,
  size,
  color,
}: {
  position: [number, number, number];
  size: [number, number, number];
  color: string;
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.75} />
    </mesh>
  );
}
function Racks({
  layout,
  width,
  length,
}: {
  layout: Layout;
  width: number;
  length: number;
}) {
  const pallets = useRef<THREE.InstancedMesh>(null);
  const positions = useMemo(() => {
    const points: [number, number, number][] = [];
    const levels = Math.round(layout.rack_height / 1.6);
    for (const row of layout.placements)
      for (let bay = 0; bay < layout.bays; bay++)
        for (let level = 0; level < levels; level++)
          for (let side = 0; side < 2; side++) {
            if (points.length < 5000)
              points.push([
                row.x - width / 2 + (side ? 0.6 : 1.65),
                level * 1.6 + 0.65,
                row.z - length / 2 + bay * 2.7 + 1.35,
              ]);
          }
    return points;
  }, [layout, width, length]);
  useEffect(() => {
    if (!pallets.current) return;
    const matrix = new THREE.Matrix4();
    positions.forEach((p, i) => {
      matrix.makeTranslation(...p);
      pallets.current!.setMatrixAt(i, matrix);
    });
    pallets.current.instanceMatrix.needsUpdate = true;
    pallets.current.computeBoundingSphere();
  }, [positions]);
  return (
    <group>
      <instancedMesh
        key={positions.length}
        ref={pallets}
        args={[undefined, undefined, Math.max(1, positions.length)]}
        count={positions.length}
        castShadow
      >
        <boxGeometry args={[0.88, 1.05, 2.25]} />
        <meshStandardMaterial color="#b9c8c7" roughness={0.95} />
      </instancedMesh>
      {layout.placements.map((row, i) => {
        const x = row.x - width / 2,
          z = row.z - length / 2;
        return (
          <group key={i}>
            {Array.from(
              { length: Math.round(layout.rack_height / 1.6) },
              (_, l) => (
                <group key={l}>
                  {[0.04, 2.16].map((s) => (
                    <Box
                      key={s}
                      position={[x + s, l * 1.6 + 0.08, z + row.length / 2]}
                      size={[0.12, 0.15, row.length]}
                      color="#347d87"
                    />
                  ))}
                </group>
              ),
            )}
            {Array.from({ length: layout.bays + 1 }, (_, b) => (
              <group key={b}>
                {[0.04, 2.16].map((s) => (
                  <Box
                    key={s}
                    position={[x + s, layout.rack_height / 2, z + b * 2.7]}
                    size={[0.11, layout.rack_height, 0.11]}
                    color="#47777c"
                  />
                ))}
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}
function World({
  width,
  length,
  layout,
  reset,
}: {
  width: number;
  length: number;
  layout: Layout | null;
  reset: number;
}) {
  const controls = useRef<any>(null);
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      const target = frameWarehouse(
        camera,
        width,
        length,
        layout?.rack_height ?? 1,
        size.width / Math.max(1, size.height),
      );
      controls.current?.target.copy(target);
      controls.current?.update();
      controls.current?.saveState();
      invalidate();
    }
  }, [
    camera,
    size.width,
    size.height,
    width,
    length,
    layout?.rack_height,
    reset,
    invalidate,
  ]);
  return (
    <>
      <color attach="background" args={["#f1f4f5"]} />
      <ambientLight intensity={2} />
      <directionalLight position={[25, 55, 25]} intensity={2.1} />
      <group position={[0, -2, 0]}>
        <Box
          position={[0, -0.2, 0]}
          size={[width, 0.4, length]}
          color="#dde4e6"
        />
        <Box
          position={[-width / 2, 0.5, 0]}
          size={[0.18, 1, length]}
          color="#a6b8be"
        />
        <Box
          position={[0, 0.5, -length / 2]}
          size={[width, 1, 0.18]}
          color="#b7c5ca"
        />
        {layout && <Racks layout={layout} width={width} length={length} />}
        <Line
          points={[
            [-width / 2, 0, length / 2 + 3],
            [width / 2, 0, length / 2 + 3],
          ]}
          color="#869ba5"
          lineWidth={1}
        />
        <Line
          points={[
            [width / 2 + 3, 0, -length / 2],
            [width / 2 + 3, 0, length / 2],
          ]}
          color="#869ba5"
          lineWidth={1}
        />
        <Html position={[0, 0, length / 2 + 3]} center>
          <span className="dimension">{width} m</span>
        </Html>
        <Html position={[width / 2 + 3, 0, 0]} center>
          <span className="dimension">{length} m</span>
        </Html>
      </group>
      <OrbitControls
        ref={controls}
        makeDefault
        minDistance={3}
        maxDistance={Math.max(500, Math.max(width, length) * 8)}
        maxPolarAngle={Math.PI / 2.05}
      />
    </>
  );
}
export default function Scene({
  width,
  length,
  layout,
  reset,
  mode,
}: {
  width: number;
  length: number;
  layout: Layout | null;
  reset: number;
  mode: "3d" | "2d";
}) {
  if (mode === "2d")
    return (
      <div className="plan-wrap">
        <svg
          viewBox={`-7 -5 ${width + 14} ${length + 10}`}
          role="img"
          aria-label="Top view of the proposed warehouse layout"
        >
          <defs>
            <pattern
              id="floorgrid"
              width="2"
              height="2"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 2 0 L 0 0 0 2"
                fill="none"
                stroke="#d1dce0"
                strokeWidth=".035"
              />
            </pattern>
          </defs>
          <rect
            width={width}
            height={length}
            fill="url(#floorgrid)"
            stroke="#8097a4"
            strokeWidth=".2"
          />
          {layout?.placements.map((r, i) => (
            <g key={i}>
              <rect
                x={r.x}
                y={r.z}
                width={r.width}
                height={r.length}
                fill="#b9d3d5"
                stroke="#347d87"
                strokeWidth=".15"
              />
              {Array.from({ length: layout.bays }, (_, b) => (
                <path
                  key={b}
                  d={`M${r.x},${r.z + b * 2.7} h${r.width}`}
                  stroke="#347d87"
                  strokeWidth=".08"
                />
              ))}
            </g>
          ))}
          <text
            x={width / 2}
            y={-2}
            textAnchor="middle"
            fontSize="1.4"
            fill="#58717f"
          >
            {width} m
          </text>
          <text
            x={-3}
            y={length / 2}
            textAnchor="middle"
            fontSize="1.4"
            fill="#58717f"
            transform={`rotate(-90 -3 ${length / 2})`}
          >
            {length} m
          </text>
          <text
            x={width / 2}
            y={length + 3}
            textAnchor="middle"
            fontSize="1.1"
            fill="#58717f"
          >
            END ACCESS
          </text>
        </svg>
      </div>
    );
  return (
    <SceneBoundary>
      <Canvas
        frameloop="demand"
        camera={{ position: [65, 65, 78], fov: 38, near: 0.1, far: 2000 }}
        dpr={[1, 1.5]}
      >
        <Suspense fallback={null}>
          <World width={width} length={length} layout={layout} reset={reset} />
        </Suspense>
      </Canvas>
    </SceneBoundary>
  );
}
