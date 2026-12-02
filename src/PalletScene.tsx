import {
  chepWoodPalletParts,
  chepPlasticPalletParts,
  palletBoards,
  palletStyleOf,
  packageParts,
  oneLoad,
  type LoadOrigin,
  type LoadPart,
} from "./pallet-load";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Bounds, Center, Html, Line, OrbitControls } from "@react-three/drei";
import {
  BoxGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Matrix4,
  Quaternion,
  Euler,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import { packagingTexture as texture } from "./packaging-textures";
import { createBagGeometry, createToteGeometry } from "./pallet-geometry";
import { type PalletInput, type Pattern } from "./pallet-engine";

export type Packaging = "box" | "tote" | "bag";

export function LoadBatch({
  geometry,
  materials,
  parts,
  origins,
}: {
  geometry: BufferGeometry;
  materials: Material | Material[];
  parts: LoadPart[];
  origins: LoadOrigin[];
}) {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const dummy = new Object3D(),
      origin = new Matrix4(),
      combined = new Matrix4(),
      q = new Quaternion(),
      tilt = new Quaternion(),
      position = new Vector3();
    let index = 0;
    for (const load of origins) {
      q.setFromEuler(new Euler(0, load.rotation, 0));
      tilt.setFromAxisAngle(new Vector3(0, 0, 1), load.tilt ?? 0);
      q.premultiply(tilt);
      origin.compose(position.set(...load.position), q, new Vector3(1, 1, 1));
      for (const part of parts) {
        dummy.position.set(...part.position);
        dummy.scale.set(...part.size);
        dummy.updateMatrix();
        combined.multiplyMatrices(origin, dummy.matrix);
        mesh.current.setMatrixAt(index++, combined);
      }
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    invalidate();
  }, [parts, origins, geometry, materials, invalidate]);
  useEffect(() => {
    const instance = mesh.current;
    return () => {
      instance?.dispose();
    };
  }, [geometry, materials, parts.length * origins.length]);
  return parts.length && origins.length ? (
    <instancedMesh
      ref={mesh}
      key={parts.length * origins.length}
      args={[geometry, materials, parts.length * origins.length]}
      dispose={null}
    />
  ) : null;
}
export function WoodenPallet({
  p,
  origins = oneLoad,
  palletType,
}: {
  p: PalletInput;
  origins?: LoadOrigin[];
  /** The type chosen in the SKU Wizard: a CHEP pallet is drawn with its blue stringers and blocks. */
  palletType?: string;
}) {
  const resources = useMemo(() => {
    const map = texture("wood");
    return {
      map,
      geometry: new BoxGeometry(1, 1, 1),
      material: new MeshStandardMaterial({ map, roughness: 0.9 }),
      blue: new MeshStandardMaterial({ color: palletType === "chep-plastic" ? "#3f9fe3" : "#1c6fe0", roughness: palletType === "chep-plastic" ? 0.4 : 0.55 }),
      dark: new MeshStandardMaterial({ color: "#0b3f80", roughness: 0.7 }),
    };
  }, [palletType]);
  const parts = useMemo(() => {
    const all =
      palletType === "chep"
        ? chepWoodPalletParts(p)
        : palletType === "chep-plastic"
          ? chepPlasticPalletParts(p)
          : palletBoards(p, palletStyleOf(palletType));
    // A load without a pallet: nothing to draw.
    if (palletType === "none") return { wood: [], blue: [], dark: [] };
    return {
      wood: all.filter((x) => x.tone === "wood"),
      blue: all.filter((x) => x.tone === "blue"),
      dark: all.filter((x) => x.tone === "dark"),
    };
  }, [p, palletType]);
  useEffect(
    () => () => {
      resources.map.dispose();
      resources.geometry.dispose();
      resources.material.dispose();
      resources.blue.dispose();
      resources.dark.dispose();
    },
    [resources],
  );
  return (
    <>
      <LoadBatch geometry={resources.geometry} materials={resources.material} parts={parts.wood} origins={origins} />
      <LoadBatch geometry={resources.geometry} materials={resources.blue} parts={parts.blue} origins={origins} />
      <LoadBatch geometry={resources.geometry} materials={resources.dark} parts={parts.dark} origins={origins} />
    </>
  );
}
export function Packages({
  p,
  pattern,
  layers,
  packaging,
  alignment,
  single,
  origins = oneLoad,
}: {
  p: PalletInput;
  pattern?: Pattern;
  layers: number;
  packaging: Packaging;
  alignment: string;
  single: boolean;
  origins?: LoadOrigin[];
}) {
  const resources = useMemo(() => {
    const maps =
      packaging === "tote"
        ? []
        : packaging === "box"
          ? [texture("carton"), texture("top")]
          : [texture("bag")];
    const materials = maps.map(
      (map) => new MeshStandardMaterial({ map, roughness: 0.9 }),
    );
    if (packaging === "tote")
      materials.push(
        new MeshStandardMaterial({ color: "#597f87", roughness: 0.55 }),
      );
    return {
      geometry:
        packaging === "bag"
          ? createBagGeometry()
          : packaging === "tote"
            ? createToteGeometry()
            : new BoxGeometry(1, 1, 1),
      materials:
        packaging === "box"
          ? [
              materials[0],
              materials[0],
              materials[1],
              materials[0],
              materials[0],
              materials[0],
            ]
          : materials[0],
      unique: materials,
      maps,
    };
  }, [packaging]);
  useEffect(
    () => () => {
      resources.geometry.dispose();
      resources.unique.forEach((m) => m.dispose());
      resources.maps.forEach((m) => m.dispose());
    },
    [resources],
  );
  const parts = useMemo(
    () => packageParts(p, pattern, layers, alignment, single),
    [p, pattern, layers, alignment, single],
  );
  return (
    <LoadBatch
      geometry={resources.geometry}
      materials={resources.materials}
      parts={parts}
      origins={origins}
    />
  );
}

function Dimensions({
  length,
  width,
  height,
  unit,
  portal,
}: {
  portal: RefObject<HTMLDivElement>;
  length: number;
  width: number;
  height: number;
  unit: "mm" | "inch";
}) {
  const l = length / 1000,
    w = width / 1000,
    h = height / 1000,
    g = Math.max(l, w) * 0.12;
  const format = (n: number) =>
    `${(unit === "inch" ? n / 25.4 : n).toLocaleString("en", { maximumFractionDigits: 1 })} ${unit}`;
  const label = (at: [number, number, number], text: string) => (
    <Html
      position={at}
      portal={portal}
      zIndexRange={[2, 0]}
      center
      style={{ pointerEvents: "none", whiteSpace: "nowrap" }}
    >
      <span className="pallet-dimension-label">{text}</span>
    </Html>
  );
  return (
    <group>
      <Line
        points={[
          [-l / 2, 0, w / 2 + g],
          [l / 2, 0, w / 2 + g],
        ]}
        color="#34a99f"
        lineWidth={1.5}
      />
      {label([0, 0, w / 2 + g], format(length))}
      <Line
        points={[
          [l / 2 + g, 0, -w / 2],
          [l / 2 + g, 0, w / 2],
        ]}
        color="#34a99f"
        lineWidth={1.5}
      />
      {label([l / 2 + g, 0, 0], format(width))}
      <Line
        points={[
          [l / 2 + g, 0, -w / 2],
          [l / 2 + g, h, -w / 2],
        ]}
        color="#34a99f"
        lineWidth={1.5}
      />
      {label([l / 2 + g, h / 2, -w / 2], format(height))}
    </group>
  );
}
export function PalletAssembly({
  p,
  pattern,
  packaging,
  alignment,
  single = false,
  layers = p.layers,
  showUnits = true,
  palletType,
}: {
  p: PalletInput;
  pattern?: Pattern;
  packaging: Packaging;
  alignment: string;
  single?: boolean;
  layers?: number;
  showUnits?: boolean;
  palletType?: string;
}) {
  return (
    <>
      <group name="sku-pallet">{!single && <WoodenPallet p={p} palletType={palletType} />}</group>
      {showUnits && (
        <group
          name={`sku-${packaging}-${layers}-layers-${pattern?.boxes.length ?? 1}-per-layer`}
        >
          <Packages
            p={p}
            pattern={pattern}
            single={single}
            layers={layers}
            packaging={packaging}
            alignment={alignment}
          />
        </group>
      )}
    </>
  );
}
export default function PalletScene({
  p,
  pattern,
  step,
  packaging,
  alignment,
  reset,
  unit,
  palletType,
}: {
  p: PalletInput;
  pattern?: Pattern;
  step: number;
  packaging: Packaging;
  alignment: string;
  reset: number;
  unit: "mm" | "inch";
  palletType?: string;
}) {
  const dimensionPortal = useRef<HTMLDivElement>(null!);
  const single = step === 0,
    layers = step < 3 ? 1 : p.layers;
  return (
    <div className="pallet-scene">
      <div ref={dimensionPortal} className="pallet-dimension-overlay" />
      <Canvas
        key={reset}
        camera={{ position: [2.8, 2.4, 3.2], fov: 35 }}
        dpr={[1, 1.5]}
        frameloop="demand"
      >
        <ambientLight intensity={1.2} />
        <directionalLight position={[2, 6, 4]} intensity={2} />
        <Bounds
          key={[
            step,
            p.length,
            p.width,
            p.height,
            p.palletLength,
            p.palletWidth,
            p.palletHeight,
            p.layers,
            packaging,
          ].join("-")}
          fit
          clip
          observe
          margin={1.8}
          maxDuration={0}
        >
          <Center
            key={`${step}-${p.length}-${p.width}-${p.height}-${p.palletLength}-${p.palletWidth}-${p.layers}-${packaging}`}
          >
            <PalletAssembly
              p={p}
              pattern={pattern}
              single={single}
              layers={layers}
              packaging={packaging}
              alignment={alignment}
              showUnits={step !== 1}
              palletType={palletType}
            />
            <Dimensions
              portal={dimensionPortal}
              length={single ? p.length : p.palletLength}
              width={single ? p.width : p.palletWidth}
              height={
                single
                  ? p.height
                  : step === 1
                    ? p.palletHeight
                    : p.palletHeight + layers * p.height
              }
              unit={unit}
            />
          </Center>
        </Bounds>
        <OrbitControls
          makeDefault
          minPolarAngle={0.1}
          maxPolarAngle={Math.PI / 2}
          enableDamping={false}
        />
      </Canvas>
    </div>
  );
}
