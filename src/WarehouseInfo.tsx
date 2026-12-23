import { useMemo } from "react";
import { Html } from "@react-three/drei";
import { layout, rowSpec, rowsKey, type Study } from "./warehouse-study";

const feet = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });

/** What can be said of each row: its number, its product, its bays, levels and length. */
function useRows(study: Study) {
  return useMemo(() => {
    const result = layout(study),
      placed = !!study.rows && study.rowsKey === rowsKey(study);
    const numbers = [...new Set(result.bays.map((b) => b.row))];
    return numbers.map((n) => {
      const bays = result.bays.filter((b) => b.row === n),
        row = placed ? study.rows![n - 1] : undefined,
        turned = !!bays[0].turned,
        x = turned ? Math.min(...bays.map((b) => b.x)) : bays[0].x,
        z0 = Math.min(...bays.map((b) => b.z)),
        z1 = Math.max(...bays.map((b) => b.z + b.depth)),
        // A turned row lies along the width: its bays are laid out on the floor, so what it covers is read from them.
        width = turned ? Math.max(...bays.map((b) => b.x + b.width)) - x : row ? rowSpec(study, row.productId).width : bays[0].width,
        length = turned ? width : z1 - z0,
        levels = Math.max(...bays.map((b) => b.levels)),
        product = study.products.find((p) => p.id === bays[0].productId)?.name ?? "",
        label = row?.name?.trim() || `Row ${n}`;
      return {
        n, x, z0, z1, width, levels, turned, length,
        short: `${label} · ${bays.length} bays · ${levels} levels`,
        long: `${label} · ${product} · ${bays.length} bays · ${levels} levels · ${feet(length)} ft`,
      };
    });
  }, [study]);
}

/** The labels of the 2D plan: each row along its length, and the size of the building around it. */
export function PlanInfo({ study }: { study: Study }) {
  const rows = useRows(study),
    b = study.building,
    size = Math.max(b.width, b.length) / 70;
  const halo = { fill: "#10242b", stroke: "#fff", strokeWidth: size * 0.25, paintOrder: "stroke" as const };
  return (
    <g pointerEvents="none">
      {rows.map((r) => {
        const x = r.x + r.width / 2,
          y = (r.z0 + r.z1) / 2,
          // The text fits the row: shorter words, then smaller letters.
          text = r.long.length * size * 0.55 < r.length ? r.long : r.short,
          font = Math.min(size, (r.turned ? r.z1 - r.z0 : r.width) * 0.8, r.length / (text.length * 0.55));
        return (
          <text key={r.n} x={x} y={y} transform={r.turned ? undefined : `rotate(-90 ${x} ${y})`} textAnchor="middle" dominantBaseline="central" fontSize={font} {...halo} strokeWidth={font * 0.25}>
            {text}
          </text>
        );
      })}
      <g stroke="#647c89" strokeWidth={0.4}>
        <path d={`M0 -2.5H${b.width}M0 -4V-1M${b.width} -4V-1`} />
        <path d={`M-2.5 0V${b.length}M-4 0H-1M-4 ${b.length}H-1`} />
      </g>
      <text x={b.width / 2} y={-3} textAnchor="middle" fontSize={size} {...halo}>Width {feet(b.width)} ft</text>
      <text x={-3} y={b.length / 2} transform={`rotate(-90 -3 ${b.length / 2})`} textAnchor="middle" fontSize={size} {...halo}>Length {feet(b.length)} ft</text>
    </g>
  );
}

/** The same in 3D: a tag at the end of each row, and the size of the building on its edges. */
export function SceneInfo({ study, topOf }: { study: Study; topOf: (levels: number) => number }) {
  const rows = useRows(study),
    b = study.building;
  const tag = (key: string, position: [number, number, number], text: string, building = false) => (
    <Html key={key} position={position} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
      <div className={building ? "study-tag study-tag-size" : "study-tag"}>{text}</div>
    </Html>
  );
  return (
    <group>
      {rows.slice(0, 150).map((r) => tag(`row-${r.n}`, [r.x + r.width / 2, topOf(r.levels) + 2, r.z0], r.short))}
      {tag("width", [b.width / 2, 0.5, b.length + 4], `Width ${feet(b.width)} ft`, true)}
      {tag("length", [b.width + 4, 0.5, b.length / 2], `Length ${feet(b.length)} ft`, true)}
      {tag("height", [0, b.height + 1, b.length], `Height ${feet(b.height)} ft`, true)}
    </group>
  );
}
