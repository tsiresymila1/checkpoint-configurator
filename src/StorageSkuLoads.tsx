import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BoxGeometry, MeshStandardMaterial, PerspectiveCamera } from "three";
import { LoadBatch, Packages, WoodenPallet } from "./PalletScene";
import {
  packageParts,
  detailedLoadIndices,
  type LoadOrigin,
  type LoadPart,
} from "./pallet-load";
import type { SkuSettings } from "./features/projects/sku-products";
import type { Pattern } from "./pallet-engine";
export default function StorageSkuLoads({
  settings,
  pattern,
  origins,
  budget,
}: {
  settings: SkuSettings;
  pattern: Pattern;
  origins: LoadOrigin[];
  budget: number;
}) {
  const { camera, size, invalidate } = useThree();
  const [indices, setIndices] = useState<number[]>([]),
    last = useRef("");
  const units = pattern.boxes.length * settings.p.layers;
  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const next = detailedLoadIndices(
      origins,
      [
        camera.position.x * 0.3048,
        camera.position.y * 0.3048,
        camera.position.z * 0.3048,
      ],
      (settings.p.palletHeight + settings.p.layers * settings.p.height) / 1000,
      size.height,
      camera.fov,
      budget,
      units,
    );
    const signature = next.join(",");
    if (signature !== last.current) {
      last.current = signature;
      setIndices(next);
      invalidate();
    }
  });
  const near = useMemo(() => {
    const chosen = new Set(indices);
    return origins.filter((_, i) => chosen.has(i));
  }, [origins, indices]);
  const far = useMemo(() => {
    const chosen = new Set(indices);
    return origins.filter((_, i) => !chosen.has(i));
  }, [origins, indices]);
  const envelope = useMemo(() => {
    const parts = packageParts(
      settings.p,
      pattern,
      settings.p.layers,
      settings.alignment,
    );
    const min = [0, 1, 2].map((axis) =>
      Math.min(...parts.map((p) => p.position[axis] - p.size[axis] / 2)),
    );
    const max = [0, 1, 2].map((axis) =>
      Math.max(...parts.map((p) => p.position[axis] + p.size[axis] / 2)),
    );
    return [
      {
        position: min.map((v, i) => (v + max[i]) / 2),
        size: min.map((v, i) => max[i] - v),
      },
    ] as LoadPart[];
  }, [settings, pattern]);
  const base = useMemo<LoadPart[]>(
    () => [
      {
        position: [0, settings.p.palletHeight / 2000, 0],
        size: [
          settings.p.palletLength / 1000,
          settings.p.palletHeight / 1000,
          settings.p.palletWidth / 1000,
        ],
      },
    ],
    [settings],
  );
  const resources = useMemo(
    () => ({
      geometry: new BoxGeometry(1, 1, 1),
      wood: new MeshStandardMaterial({ color: "#9d825c", roughness: 0.9 }),
      load: new MeshStandardMaterial({
        color:
          settings.packaging === "tote"
            ? "#597f87"
            : settings.packaging === "bag"
              ? "#d7bd8e"
              : "#cba16f",
        roughness: 0.8,
      }),
    }),
    [settings.packaging],
  );
  useEffect(
    () => () => {
      resources.geometry.dispose();
      resources.wood.dispose();
      resources.load.dispose();
    },
    [resources],
  );
  return (
    <group name={`stored-sku-${settings.packaging}`} scale={1000 / 304.8}>
      <LoadBatch
        geometry={resources.geometry}
        materials={resources.wood}
        parts={base}
        origins={far}
      />
      <LoadBatch
        geometry={resources.geometry}
        materials={resources.load}
        parts={envelope}
        origins={far}
      />
      <WoodenPallet p={settings.p} origins={near} palletType={settings.palletType} />
      <Packages
        p={settings.p}
        pattern={pattern}
        layers={settings.p.layers}
        alignment={settings.alignment}
        packaging={settings.packaging}
        single={false}
        origins={near}
      />
    </group>
  );
}
