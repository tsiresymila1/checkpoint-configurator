import type { ZoneKind } from "@/warehouse-study";
import { zoneColors } from "@/WarehouseZones";
import type { Summary } from "../api";

/** The building seen from above, on a card: its shape, its areas, and rows where the storage is. */
export default function MiniPlan({ summary: s }: { summary: Summary }) {
  const w = s.width || 200, l = s.length || 300,
    from = Math.min(l * 0.6, Math.max(0, ...s.zones.filter((z) => z[2] < l / 2).map((z) => z[2] + z[4]))) + l * 0.04,
    rows = Math.max(3, Math.min(14, Math.round(w / 24)));
  // The long side lies across the card, the docks on the left.
  return (
    <svg className="wl-mini" viewBox={`${-l * 0.03} ${-w * 0.05} ${l * 1.06} ${w * 1.1}`} aria-hidden="true">
      <rect width={l} height={w} className="wl-mini-floor" strokeWidth={l / 160} />
      {s.zones.map(([kind, x, z, width, length], i) => <rect key={i} x={z} y={x} width={length} height={width} fill={zoneColors[kind as ZoneKind] ?? zoneColors.other} />)}
      {Array.from({ length: rows }, (_, i) => <rect key={i} className="wl-mini-row" x={from} y={((i + 0.28) * w) / rows} width={Math.max(0, l * 0.97 - from)} height={(w / rows) * 0.44} />)}
    </svg>
  );
}
