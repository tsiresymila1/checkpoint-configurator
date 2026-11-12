export type Configuration = {
  length: number;
  width: number;
  height: number;
  inbound: number;
  outbound: number;
};
export const FEET_PER_METER = 1 / 0.3048;
export const limits = {
  length: [10 / FEET_PER_METER, 220],
  width: [10 / FEET_PER_METER, 220],
  height: [10 / FEET_PER_METER, 45],
  inbound: [20, 2000],
  outbound: [20, 2000],
} as const;
export const defaults: Configuration = {
  // Keep the existing default footprint (30 × 30 × 10 m) while showing it in feet.
  length: 30,
  width: 30,
  height: 10,
  inbound: limits.inbound[0],
  outbound: limits.outbound[0],
};
export function normalize(value: Partial<Configuration>): Configuration {
  const result = Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const k = key as keyof Configuration,
        n = value[k],
        [min, max] = limits[k];
      return [
        k,
        typeof n === "number" && Number.isFinite(n)
          ? Math.max(
              min,
              Math.min(
                max,
                k === "length" || k === "width" || k === "height"
                  ? n
                  : Math.round(n),
              ),
            )
          : fallback,
      ];
    }),
  ) as Configuration;
  const slots = conveyorLayout({ ...result, inbound: 2000, outbound: 2000 });
  result.inbound = Math.min(
    result.inbound,
    slots.filter((p) => !p.outbound).length * 40,
  );
  result.outbound = Math.min(
    result.outbound,
    slots.filter((p) => p.outbound).length * 40,
  );
  return result;
}
// Concept geometry only. Replace these spacings with Checkpoint's approved system rules.
export function geometry(c: Configuration) {
  const levels = Math.floor(c.height / 2),
    bays = Math.floor(c.length / 1.35),
    lanes = Math.floor(c.width / 1.2);
  const ports = conveyorLayout(c),
    aisleBays = Array.from(
      { length: Math.floor((bays - 5) / 12) },
      (_, i) => (i + 1) * 12,
    ),
    reservedBays = 2;
  return {
    levels,
    bays,
    lanes,
    aisleBays,
    capacity: Math.max(
      0,
      levels * (bays - aisleBays.length) * lanes - ports.length * reservedBays,
    ),
    rackLength: bays * 1.35,
    rackWidth: lanes * 1.2,
  };
}
// Reference-style concept allowance: 40 pallets/hour per conveyor, not an equipment specification.
export function conveyorLayout(c: Configuration) {
  const lanes = Math.floor(c.width / 1.2),
    split = Math.ceil(lanes / 2);
  const result: { lane: number; x: number; outbound: boolean; rate: number }[] =
    [];
  for (const outbound of [false, true]) {
    const start = outbound ? split : 0,
      end = outbound ? lanes : split;
    const slots = Array.from(
      { length: Math.ceil((end - start) / 2) },
      (_, i) => start + i * 2,
    );
    const target = outbound ? c.outbound : c.inbound,
      count = Math.min(slots.length, Math.ceil(target / 40));
    for (let i = 0; i < count; i++) {
      const lane = slots[Math.floor(((i + 0.5) * slots.length) / count)];
      result.push({
        lane,
        x: laneCenter(lane, lanes),
        outbound,
        rate: target / count,
      });
    }
  }
  return result;
}
export function laneCenter(lane: number, lanes: number) {
  return (lane - lanes / 2) * 1.2 + 0.6;
}
export function rackUprights(c: Configuration): [number, number, number][] {
  const g = geometry(c),
    points: [number, number, number][] = [],
    seen = new Set<string>();
  for (let lane = 0; lane < g.lanes; lane++)
    for (const edge of [-0.6, 0.6]) {
      const x = laneCenter(lane, g.lanes) + edge;
      const positions = Array.from(
        { length: Math.floor(g.bays / 2) + 1 },
        (_, i) => i * 2 * 1.35 - g.rackLength / 2,
      );
      positions.push(g.rackLength / 2);
      for (const z of positions) {
        const key = `${x.toFixed(6)},${z.toFixed(6)}`;
        if (!seen.has(key)) {
          seen.add(key);
          points.push([x, c.height / 2, z]);
        }
      }
    }
  return points;
}
export function resizeForCapacity(
  c: Configuration,
  target: number,
): Configuration {
  const factor = Math.sqrt(
    Math.max(0, Math.min(80000, target)) / Math.max(1, geometry(c).capacity),
  );
  return normalize({
    ...c,
    length: c.length * factor,
    width: c.width * factor,
  });
}
