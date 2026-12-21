import { bayHeight, bayShelves, levelPitch, type Bay, type Study } from "./warehouse-study";

const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-CA");

/** The front view of a row, one bay of it: frames, beams, the loads, and the heights written on it. */
export default function WarehouseRowElevation({ study, name, bays }: { study: Study; name: string; bays: Bay[] }) {
  const bay = [...bays].sort((a, b) => b.levels - a.levels || b.depth - a.depth)[0];
  if (!bay) return null;
  const product = study.products.find((p) => p.id === bay.productId) ?? study.products[0],
    shelves = bayShelves(bay, study.products, study.system),
    top = bayHeight(bay, study.products, study.system),
    load = product.height / 12,
    // 1 ft = k px, the drawing always fitting 300 x 220
    k = Math.min(240 / Math.max(bay.depth, 1), 190 / Math.max(top, 1)),
    left = 46,
    ground = 214,
    w = bay.depth * k,
    y = (feet: number) => ground - feet * k,
    from = bay.from ?? 0,
    // The box stops where the drawing and its figures stop, so they are as large as the card allows.
    view = Math.max(150, left + w + 66);
  return (
    <figure className="study-elevation" aria-label={`Elevation of ${name}`}>
      <svg viewBox={`0 0 ${view} 240`} role="img" style={{ width: "100%", maxHeight: 260 }}>
        <line x1={0} x2={view} y1={ground} y2={ground} stroke="currentColor" opacity={0.5} />
        {[left, left + w].map((x) => (
          <rect key={x} x={x - 2} y={y(top)} width={4} height={top * k} fill="currentColor" opacity={0.55} />
        ))}
        {shelves.map((s, i) => {
          const pitch = levelPitch(product, study.system),
            holds = i >= from;
          return (
            <g key={i}>
              {holds && <rect x={left + 4} y={y(s.y + load + 0.35)} width={Math.max(0, w - 8)} height={load * k} fill="#d9a441" opacity={0.75} />}
              <rect x={left - 2} y={y(s.y + 0.35)} width={w + 4} height={Math.max(2, 0.3 * k)} fill="#1f6f8b" />
              <text x={left - 8} y={y(s.y) + 3} textAnchor="end" fontSize={9} fill="currentColor">{fmt(s.y)} ft</text>
              {i === shelves.length - 1 && <text x={left + w + 8} y={y(s.y + pitch) + 3} fontSize={9} fill="currentColor">top {fmt(top)} ft</text>}
            </g>
          );
        })}
        <line x1={left} x2={left + w} y1={ground + 14} y2={ground + 14} stroke="currentColor" />
        <text x={left + w / 2} y={ground + 24} textAnchor="middle" fontSize={9} fill="currentColor">{fmt(bay.depth)} ft bay</text>
      </svg>
      <figcaption className="study-note">
        {name} · {bay.levels} level{bay.levels > 1 ? "s" : ""} · {fmt(top)} ft high · {bay.palletsAcross} pallet{bay.palletsAcross > 1 ? "s" : ""} per beam
      </figcaption>
    </figure>
  );
}
