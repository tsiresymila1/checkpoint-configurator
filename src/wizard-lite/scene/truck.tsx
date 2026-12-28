import { useMemo } from "react";
import { box, Painted, type Item } from "./boxes";

/** A lift truck drawn facing z, its forks ahead: counterbalanced where the aisle is wide, reach truck where it is not. */
function truck(x: number, z: number, facing: 1 | -1, reach: boolean, load: boolean): Item[] {
  const at = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: string) => box(x + dx * facing, y, z + dz * facing, w, h, d, color);
  const body = reach ? "#d8361f" : "#f0a51a", dark = "#23282b", steel = "#5c666c",
    long = reach ? 4 : 6.4, front = long / 2;
  return [
    at(0, reach ? 2 : 1.7, 0, reach ? 3.4 : 3.6, reach ? 3 : 2.1, long, body),
    at(0, reach ? 3.6 : 3, reach ? -1.5 : -2.3, 3.3, reach ? 0.6 : 1.4, reach ? 1 : 1.7, reach ? dark : body),
    ...(reach ? [] : [at(0, 3, -0.3, 1.7, 0.5, 1.7, dark), at(0, 3.9, -1.1, 1.7, 1.5, 0.35, dark)]),
    ...[-1, 1].flatMap((s) => [
      at(s * 1.5, 4.9, -front + 0.5, 0.16, 4.4, 0.16, dark),
      at(s * 1.5, 4.9, front - 0.9, 0.16, 4.4, 0.16, dark),
      at(s * 1.6, 0.75, front - 1, 0.6, 1.5, 1.5, dark),
      at(s * 1.5, 0.6, -front + 0.9, 0.55, 1.2, 1.2, dark),
      at(s * 0.95, 5, front + 0.25, 0.3, 9.4, 0.45, steel),
      at(s * 0.85, 0.95, front + 2.2, 0.4, 0.12, 3.5, steel),
    ]),
    at(0, 7.15, -0.2, 3.3, 0.16, long - 1, dark),
    at(0, 1.7, front + 0.55, 2.9, 1.5, 0.16, steel),
    ...(load ? [at(0, 1.25, front + 2.4, 4, 0.45, 3.4, "#b98f5e"), at(0, 3.6, front + 2.4, 3.9, 4.2, 3.4, "#d6a86c")] : []),
  ];
}
/** A person in a safety vest, to give the scale. */
const person = (x: number, z: number): Item[] => [
  box(x - 0.24, 1.35, z, 0.36, 2.7, 0.42, "#2c3b52"), box(x + 0.24, 1.35, z, 0.36, 2.7, 0.42, "#2c3b52"),
  box(x, 3.65, z, 1.15, 2, 0.6, "#f26a1b"), box(x, 3.5, z, 1.18, 0.2, 0.63, "#f3f0c2"),
  box(x - 0.75, 3.5, z, 0.3, 2, 0.4, "#f26a1b"), box(x + 0.75, 3.5, z, 0.3, 2, 0.4, "#f26a1b"),
  box(x, 5.05, z, 0.55, 0.75, 0.6, "#c58c6a"), box(x, 5.5, z, 0.72, 0.36, 0.85, "#f4f4f4"),
];

export type Mover = { x: number; z: number; facing: 1 | -1; reach?: boolean; load?: boolean };
export default function Movers({ trucks, people }: { trucks: Mover[]; people: { x: number; z: number }[] }) {
  const items = useMemo(() => [...trucks.flatMap((t) => truck(t.x, t.z, t.facing, !!t.reach, !!t.load)), ...people.flatMap((p) => person(p.x, p.z))], [trucks, people]);
  return <Painted items={items} roughness={0.5} />;
}
