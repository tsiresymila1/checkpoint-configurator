import { BoxGeometry, MeshStandardMaterial } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { packagingTexture } from "./packaging-textures";

export function warehouseAppearance() {
  const maps = [
    packagingTexture("carton"),
    packagingTexture("top"),
    packagingTexture("wood"),
  ];
  const side = new MeshStandardMaterial({ map: maps[0], roughness: 0.92 });
  const top = new MeshStandardMaterial({ map: maps[1], roughness: 0.88 });
  const wood = new MeshStandardMaterial({ map: maps[2], roughness: 0.95 });
  const carton = [side, side, top, side, side, side];
  const pieces: BoxGeometry[] = [];
  const plank = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const g = new BoxGeometry(w, h, d);
    g.translate(x, y, z);
    pieces.push(g);
  };
  for (let i = 0; i < 5; i++)
    plank(0, 0.05, (i - 2) * 0.235, 1.02, 0.025, 0.19);
  for (const x of [-0.4, 0, 0.4]) {
    plank(x, -0.05, 0, 0.16, 0.025, 1.18);
    for (const z of [-0.45, 0, 0.45]) plank(x, 0, z, 0.16, 0.075, 0.18);
  }
  const pallet = mergeGeometries(pieces, false);
  pieces.forEach((g) => g.dispose());
  return {
    carton,
    wood,
    pallet,
    dispose() {
      side.dispose();
      top.dispose();
      wood.dispose();
      pallet.dispose();
      maps.forEach((m) => m.dispose());
    },
  };
}
