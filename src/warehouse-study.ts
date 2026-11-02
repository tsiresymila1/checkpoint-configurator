import { storageRules } from "./warehouse-systems.ts";
export const RULES = "warehouse-concept-2";
export type Building = {
  length: number;
  width: number;
  height: number;
  spacingX: number;
  spacingY: number;
  columnWidth: number;
  columnDepth: number;
  columnGap: number;
  front: number;
  back: number;
  left: number;
  right: number;
};
export type Product = {
  id: string;
  name: string;
  width: number;
  length: number;
  height: number;
  demand: number;
  levels: number;
  mode: "single" | "double" | "auto";
  pallet: string;
  palletWidth: number;
  palletLength: number;
};
export type Shift = {
  id: string;
  name: string;
  inbound: number;
  outbound: number;
  hours: number;
  operators: number;
};
export type Study = {
  version: 1;
  building: Building;
  products: Product[];
  shifts: Shift[];
  days: number;
  truckCapacity: number;
  truck: string;
  system: string;
};
export const trucks = [
  {
    id: "counter",
    name: "Counter Balance",
    aisle: 12,
    cycle: 120,
    lift: 240,
    load: 5000,
    floor: "Standard industrial floor",
  },
  {
    id: "single",
    name: "Single Reach",
    aisle: 9,
    cycle: 144,
    lift: 360,
    load: 4500,
    floor: "Level industrial floor",
  },
  {
    id: "double",
    name: "Double Reach",
    aisle: 9.5,
    cycle: 165,
    lift: 360,
    load: 4000,
    floor: "Level industrial floor",
  },
  {
    id: "vna",
    name: "VNA",
    aisle: 6,
    cycle: 180,
    lift: 540,
    load: 3500,
    floor: "Specialist floor flatness and guidance required",
  },
];
export const systems = [
  "Single Selective",
  "Double Deep",
  "Push Back",
  "Drive In",
  "Pallet Flow",
  "2 Way Shuttle",
  "4 Way Shuttle",
];
export const product = (): Product => ({
  id: crypto.randomUUID(),
  name: "Product",
  width: 40,
  length: 48,
  height: 48,
  demand: 500,
  levels: 2,
  mode: "auto",
  pallet: "CHEP GMA",
  palletWidth: 40,
  palletLength: 48,
});
export const shift = (index = 0): Shift => ({
  id: crypto.randomUUID(),
  name:
    ["Morning", "Afternoon", "Night", "Weekend"][index] ?? `Shift ${index + 1}`,
  inbound: index === 0 ? 100 : 80,
  outbound: index === 0 ? 150 : 120,
  hours: 8,
  operators: 4,
});
export function newStudy(): Study {
  return {
    version: 1,
    building: {
      length: 500,
      width: 400,
      height: 22,
      spacingX: 20,
      spacingY: 20,
      columnWidth: 2,
      columnDepth: 2,
      columnGap: 1.5,
      front: 8,
      back: 8,
      left: 6,
      right: 6,
    },
    products: [
      {
        ...product(),
        name: "Product A",
        height: 60,
        demand: 1200,
        levels: 3,
        mode: "double",
      },
      { ...product(), name: "Product B", height: 80, demand: 800, levels: 2 },
    ],
    shifts: [shift(0), shift(1)],
    days: 5.5,
    truckCapacity: 26,
    truck: "single",
    system: systems[0],
  };
}
export function buildingResult(b: Building) {
  const baysX = Math.floor(b.length / b.spacingX),
    baysY = Math.floor(b.width / b.spacingY);
  const columns: { x: number; z: number }[] = [];
  for (let x = 0; x <= baysX; x++)
    for (let y = 0; y <= baysY; y++)
      columns.push({ x: (x * b.length) / baysX, z: (y * b.width) / baysY });
  return {
    area: b.length * b.width,
    volume: b.length * b.width * b.height,
    baysX,
    baysY,
    spacingX: b.length / baysX,
    spacingY: b.width / baysY,
    columns,
    interior: Math.max(0, baysX - 1) * Math.max(0, baysY - 1),
    usableLength: b.length - b.front - b.back,
    usableWidth: b.width - b.left - b.right,
  };
}
export function activity(s: Study) {
  const hours = s.shifts.reduce((n, x) => n + x.hours, 0),
    inbound = s.shifts.reduce((n, x) => n + x.inbound * x.hours, 0),
    outbound = s.shifts.reduce((n, x) => n + x.outbound * x.hours, 0),
    peak = Math.max(0, ...s.shifts.flatMap((x) => [x.inbound, x.outbound]));
  return {
    hours,
    weeklyHours: hours * s.days,
    inbound,
    outbound,
    peak,
    trucks: Math.ceil(inbound / s.truckCapacity),
    operators: s.shifts.reduce((n, x) => n + x.operators, 0),
    maxOperators: Math.max(0, ...s.shifts.map((x) => x.operators)),
  };
}
export function fleet(peak: number, t: (typeof trucks)[number]) {
  const rate = Math.round(3600 / t.cycle),
    count = Math.ceil(peak / rate);
  return {
    rate,
    count,
    utilization: count ? (peak / (rate * count)) * 100 : null,
  };
}
export type Bay = {
  x: number;
  z: number;
  width: number;
  depth: number;
  levels: number;
  positions: number;
  allocated: number;
  productId: string;
  row: number;
  palletsDeep: number;
  palletsAcross: number;
  cellDepth: number;
  transferGap: number;
  incline: number;
};
export function levelPitch(p: Product, system: string) {
  const rules = storageRules[system];
  return (
    (p.height + 12) / 12 +
    (Math.max(p.length, p.palletLength) / 12 + 0.5) *
      Math.max(0, (rules?.palletsDeep ?? 1) - 1) *
      (rules?.incline ?? 0)
  );
}
export function palletCells(bay: Bay) {
  const cells: { x: number; z: number; rise: number }[] = [];
  for (let across = 0; across < bay.palletsAcross; across++)
    for (let deep = 0; deep < bay.palletsDeep; deep++)
      cells.push({
        x:
          bay.x +
          (deep + 0.5) * bay.cellDepth +
          (bay.transferGap && deep >= bay.palletsDeep / 2
            ? bay.transferGap
            : 0),
        z: bay.z + ((across + 0.5) * bay.depth) / bay.palletsAcross,
        rise: (bay.palletsDeep - 1 - deep) * bay.cellDepth * bay.incline,
      });
  return cells;
}
export function rackBlocks(bay: Bay) {
  return bay.transferGap
    ? [
        { x: bay.x, width: (bay.cellDepth * bay.palletsDeep) / 2 },
        {
          x: bay.x + (bay.cellDepth * bay.palletsDeep) / 2 + bay.transferGap,
          width: (bay.cellDepth * bay.palletsDeep) / 2,
        },
      ]
    : [{ x: bay.x, width: bay.width }];
}
export function layout(s: Study) {
  const b = s.building,
    building = buildingResult(b),
    t = trucks.find((x) => x.id === s.truck)!,
    bays: Bay[] = [],
    warnings: string[] = [],
    rules = storageRules[s.system],
    accessAisles: {
      x: number;
      z: number;
      width: number;
      depth: number;
      row: number;
      side: string;
    }[] = [];
  const allocations = s.products.map((p) => ({
    id: p.id,
    name: p.name,
    demand: p.demand,
    allocated: 0,
    possible: Math.max(0, Math.floor((b.height - 2) / levelPitch(p, s.system))),
    blocked: 0,
    short: 0,
  }));
  if (building.usableLength <= 0 || building.usableWidth <= 0)
    warnings.push("Wall clearances leave no usable floor.");
  if (!rules || !rules.trucks.includes(s.truck))
    return {
      bays,
      allocations,
      capacity: 0,
      allocated: 0,
      demand: s.products.reduce((n, p) => n + p.demand, 0),
      deficit: s.products.reduce((n, p) => n + p.demand, 0),
      rows: 0,
      aisles: 0,
      aisleArea: 0,
      transferArea: 0,
      accessAisles,
      blocked: 0,
      warnings: [
        ...warnings,
        !rules
          ? "Unknown storage system. No capacity has been calculated."
          : `${s.system}: this concept requires ${rules.trucks.map((id) => trucks.find((t) => t.id === id)!.name).join(" or ")}. Select a compatible truck to generate a layout.`,
      ],
    };
  let cursor = b.left,
    row = 0,
    aisleArea = 0,
    aisles = 0;
  const collides = (x: number, z: number, width: number, depth: number) => {
    const hx = b.columnWidth / 2 + b.columnGap,
      hz = b.columnDepth / 2 + b.columnGap;
    for (
      let ix = Math.max(0, Math.ceil((x - hx) / building.spacingX));
      ix <=
      Math.min(
        building.baysX,
        Math.floor((x + width + hx) / building.spacingX),
      );
      ix++
    ) {
      for (
        let iz = Math.max(0, Math.ceil((z - hz) / building.spacingY));
        iz <=
        Math.min(
          building.baysY,
          Math.floor((z + depth + hz) / building.spacingY),
        );
        iz++
      ) {
        const cx = ix * building.spacingX,
          cz = iz * building.spacingY;
        if (
          x < cx + hx &&
          x + width > cx - hx &&
          z < cz + hz &&
          z + depth > cz - hz
        )
          return true;
      }
    }
    return false;
  };
  // shortcut: dedicated product rows and conservative single faces, replace after engineering approves shared-row and double-row rules.
  for (const [index, p] of s.products.entries()) {
    const a = allocations[index],
      levels = Math.min(p.levels, a.possible),
      cellDepth = Math.max(p.length, p.palletLength) / 12 + 0.5,
      transferGap = rules.crossTransfer ? Math.max(4, cellDepth) : 0,
      depth = cellDepth * rules.palletsDeep + transferGap,
      pitch = (Math.max(p.width, p.palletWidth) + 6) / 12;
    if (p.levels > a.possible)
      warnings.push(
        `${p.name}: ${p.levels} levels requested, ${a.possible} possible under the candidate height rule.`,
      );
    if (
      levels &&
      !rules.mechanism.startsWith("shuttle") &&
      ((levels - 1) * levelPitch(p, s.system) +
        (rules.palletsDeep - 1) * cellDepth * (rules.incline ?? 0)) *
        12 >
        t.lift
    ) {
      warnings.push(
        `${p.name}: selected truck cannot reach the top level. No positions allocated.`,
      );
      continue;
    }
    if (!levels) {
      warnings.push(`${p.name}: insufficient clear height.`);
      continue;
    }
    let remaining = p.demand;
    while (
      remaining > 0 &&
      bays.length < 25000 &&
      cursor + depth + t.aisle * rules.accessSides <= b.width - b.right + 1e-8
    ) {
      if (rules.accessSides === 2) {
        accessAisles.push({
          x: cursor,
          z: b.front,
          width: t.aisle,
          depth: Math.max(0, building.usableLength),
          row: row + 1,
          side: "loading",
        });
        cursor += t.aisle;
        aisles++;
        aisleArea += t.aisle * Math.max(0, building.usableLength);
      }
      row++;
      let placed = 0;
      for (
        let z = b.front;
        z + pitch <= b.length - b.back + 1e-8 && bays.length < 25000;
      ) {
        const desired = rules.singleChannel || p.mode === "single" ? 1 : 2;
        let count = desired;
        const fits = (n: number) =>
          z + n * pitch <= b.length - b.back + 1e-8 &&
          !collides(cursor, z, depth, n * pitch);
        if (
          !fits(count) &&
          !rules.singleChannel &&
          p.mode === "auto" &&
          fits(1)
        ) {
          count = 1;
          a.short++;
        }
        if (!fits(count)) {
          a.blocked++;
          z += pitch;
          continue;
        }
        const positions = count * levels * rules.palletsDeep,
          allocated = Math.max(0, Math.min(remaining, positions));
        bays.push({
          x: cursor,
          z,
          width: depth,
          depth: count * pitch,
          levels,
          positions,
          allocated,
          productId: p.id,
          row,
          palletsDeep: rules.palletsDeep,
          palletsAcross: count,
          cellDepth,
          transferGap,
          incline: rules.incline ?? 0,
        });
        placed++;
        remaining -= allocated;
        a.allocated += allocated;
        z += count * pitch;
      }
      accessAisles.push({
        x: cursor + depth,
        z: b.front,
        width: t.aisle,
        depth: Math.max(0, building.usableLength),
        row,
        side: rules.accessSides === 2 ? "unloading" : "service",
      });
      cursor += depth + t.aisle;
      aisles++;
      aisleArea += t.aisle * Math.max(0, building.usableLength);
      if (!placed)
        warnings.push(
          `${p.name}: row ${row} blocked by columns or bay dimensions.`,
        );
    }
    if (remaining)
      warnings.push(
        `${p.name}: ${remaining.toLocaleString("en-CA")} positions missing.`,
      );
  }
  const capacity = bays.reduce((n, x) => n + x.positions, 0),
    allocated = bays.reduce((n, x) => n + x.allocated, 0),
    demand = s.products.reduce((n, p) => n + p.demand, 0);
  // shortcut: interactive study capped at 25,000 bays, use a background solver for larger projects.
  if (bays.length >= 25000)
    warnings.push(
      "Interactive limit of 25,000 bays reached. Results cover generated bays only; use an engineering study for a larger layout.",
    );
  return {
    bays,
    allocations,
    capacity,
    allocated,
    demand,
    deficit: demand - allocated,
    rows: row,
    aisles,
    aisleArea,
    transferArea: bays.reduce((n, bay) => n + bay.transferGap * bay.depth, 0),
    accessAisles,
    blocked: allocations.reduce((n, x) => n + x.blocked, 0),
    warnings,
  };
}
export function clientReport(s: Study, name: string) {
  return {
    workspace: name,
    date: new Date().toISOString(),
    rules: RULES,
    units: { building: "ft", products: "in", load: "lb" },
    configuration: {
      version: s.version,
      building: {
        length: s.building.length,
        width: s.building.width,
        height: s.building.height,
        spacingX: s.building.spacingX,
        spacingY: s.building.spacingY,
        columnWidth: s.building.columnWidth,
        columnDepth: s.building.columnDepth,
        columnGap: s.building.columnGap,
        front: s.building.front,
        back: s.building.back,
        left: s.building.left,
        right: s.building.right,
      },
      products: s.products.map((p) => ({
        id: p.id,
        name: p.name,
        width: p.width,
        length: p.length,
        height: p.height,
        demand: p.demand,
        levels: p.levels,
        mode: p.mode,
        pallet: p.pallet,
        palletWidth: p.palletWidth,
        palletLength: p.palletLength,
      })),
      shifts: s.shifts.map((p) => ({
        id: p.id,
        name: p.name,
        inbound: p.inbound,
        outbound: p.outbound,
        hours: p.hours,
        operators: p.operators,
      })),
      days: s.days,
      truckCapacity: s.truckCapacity,
      truck: s.truck,
      system: s.system,
    },
    building: buildingResult(s.building),
    activity: activity(s),
    handling: fleet(
      activity(s).peak,
      trucks.find((t) => t.id === s.truck)!,
    ),
    storage: layout(s),
    storageRules: storageRules[s.system],
    handlingScope: storageRules[s.system]?.mechanism.startsWith("shuttle")
      ? "Ground-level feeding forklifts only; shuttle and lift sizing is not calculated."
      : "Rack handling forklifts under catalogue cycle assumptions.",
    assumptions: [
      "Concept only; engineering approval required.",
      "Candidate height rule: floor((height_ft - 2) / level_pitch_ft). Level pitch includes charge height + 12 in and the selected system track rise.",
      "Dedicated product rows; 6 in lateral allowance and 0.5 ft rack depth allowance per pallet. Access sides and internal transfer space follow the selected system rules.",
      "Peak is the maximum of inbound and outbound rates, not their sum.",
      "Loads, fire routes, doors and sprinkler rules are not checked.",
      ...(storageRules[s.system]?.assumptions ?? []),
    ],
  };
}
