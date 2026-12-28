import { productColors } from "@/warehouse-preview";
import type { Product, Rack, Study } from "@/warehouse-study";
import { elevationOf } from "./domain/elevation";

const BLUE = "#24586b", ORANGE = "#d9782d";

/** One bay seen from the aisle, under the roof, with the levels the layout really uses. */
export default function ElevationView({ study, product: p, rack }: { study: Study; product: Product; rack?: Rack }) {
  const e = elevationOf(study, p, rack),
    roof = study.building.height,
    load = Math.max(p.width, p.palletWidth) / 12,
    tall = p.height / 12,
    top = e.levels.length ? e.levels.at(-1)! + tall : 0,
    post = 0.27,
    gap = (e.width - post - e.pallets * load) / (e.pallets + 1),
    y = (v: number) => roof - v,
    color = productColors[Math.max(0, study.products.findIndex((x) => x.id === p.id)) % productColors.length],
    first = e.floor ? 0 : 1,
    margin = 5;
  return (
    <figure className="wl-elevation">
      <svg viewBox={`${-margin} -1.5 ${e.width + 2 * margin} ${roof + 3}`} role="img" aria-label={`Elevation of ${p.name}: ${e.levels.length} levels, ${e.pallets} pallets wide`}>
        <line x1={-margin} x2={e.width + margin} y1={0} y2={0} stroke="#8a9ca6" strokeWidth={0.12} strokeDasharray="0.6 0.4" />
        <text x={-margin} y={-0.4} fontSize={0.95} fill="currentColor">Clear height {roof} ft</text>
        {e.levels.map((at, i) => (
          <g key={i}>
            {i > 0 && <rect x={post} y={y(at)} width={e.width - post} height={0.33} fill={ORANGE} />}
            {i >= first && Array.from({ length: e.pallets }, (_, n) => (
              <rect key={n} x={post + gap + n * (load + gap)} y={y(at + tall)} width={load} height={tall} fill={color} stroke="#1d2b33" strokeWidth={0.05} />
            ))}
            <text x={e.width + 0.8} y={y(at) - 0.3} fontSize={0.95} fill="currentColor">{i ? `${at.toFixed(1)} ft` : "Floor"}</text>
          </g>
        ))}
        {!!top && [0, e.width].map((x) => <rect key={x} x={x} y={y((e.levels.at(-1) ?? 0) + Math.min(3, tall))} width={post} height={(e.levels.at(-1) ?? 0) + Math.min(3, tall)} fill={BLUE} />)}
        <line x1={-margin} x2={e.width + margin} y1={roof} y2={roof} stroke="#51636b" strokeWidth={0.2} />
      </svg>
      <figcaption>{e.levels.length ? `${e.levels.length} levels · ${(e.levels.length - first) * e.pallets} pallets a bay · ${(roof - top).toFixed(1)} ft left under the roof` : "This pallet does not fit under this roof."}</figcaption>
    </figure>
  );
}
