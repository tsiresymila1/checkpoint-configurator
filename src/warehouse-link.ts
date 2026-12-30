/** What the WH Wizard takes from the System Configurator and from the client's brief. */
import { bomForRun, evaluate } from "./features/system-configurator/domain/evaluate.ts";
import { totalBom, type BomRow, type TotalRow } from "./features/system-configurator/domain/bom-total.ts";
import type { Rack } from "./warehouse-rack.ts";
import { canonicalBay, MOST_FEET, type layout, type Study } from "./warehouse-study.ts";

export type RackSource = { id: string; name: string; config: any };

/** The bay a saved configuration describes, as the warehouse study keeps it. */
export function rackOf(source: RackSource, skus: any[]): Rack {
  const { config, derived } = evaluate(source.config, skus);
  return {
    configId: source.id,
    name: source.name,
    pallets: config.pallets,
    beam: derived.beamLength,
    post: derived.postWidth,
    depth: derived.frameDepth,
    flue: Number(config.flue) || 0,
    heights: derived.levels.filter((l: any) => l.level > 0).map((l: any) => l.beamTop),
    floor: !!config.floorLoad,
  };
}

/** The parts of the racking drawn: each stretch of bays standing side by side is one run of its configuration, sharing
 *  its frames. Only the products linked to a configuration can be counted; the others are named. */
export function warehouseBom(study: Study, result: ReturnType<typeof layout>, sources: RackSource[], skus: any[]) {
  const list: Array<{ name: string; bom: BomRow[] }> = [],
    unlinked: string[] = [],
    selective = study.system === "Single Selective";
  for (const p of study.products) {
    // The bays of a turned row run along their own frame here, as those of any row.
    const bays = result.bays.filter((b) => b.productId === p.id).map(canonicalBay);
    if (!bays.length) continue;
    const source = selective ? sources.find((s) => s.id === p.rack?.configId) : undefined;
    if (!source) {
      unlinked.push(p.name);
      continue;
    }
    const runs = new Map<string, { bays: number; levels: number; count: number }>();
    const sorted = [...bays].sort((a, b) => a.row - b.row || a.z - b.z);
    let length = 0;
    sorted.forEach((bay, i) => {
      length++;
      const next = sorted[i + 1];
      if (next && next.row === bay.row && next.levels === bay.levels && next.z - (bay.z + bay.depth) < 0.5) return;
      const key = length + "|" + bay.levels,
        run = runs.get(key) ?? { bays: length, levels: bay.levels, count: 0 };
      run.count++;
      runs.set(key, run);
      length = 0;
    });
    const rows: BomRow[] = [];
    for (const run of runs.values()) {
      // Each row of the layout is counted on its own: a single row of middle bays, with the beam levels that fit.
      const bom = bomForRun({ ...source.config, rowType: "single", bayType: "middle", levels: run.levels - 1 }, skus, run.bays);
      rows.push(...bom.map((r: BomRow) => ({ ...r, qty: r.qty * run.count })));
    }
    list.push({ name: `${p.name} (${source.name})`, bom: rows });
  }
  return { names: list.map((l) => l.name), rows: totalBom(list) as TotalRow[], unlinked };
}

export const partKey = (r: { item: string; spec: string }) => `${r.item} | ${r.spec}`.slice(0, 200);

export type Requirement = { key: string; value: number | null; confirmed?: boolean };
const FEET = 3.28084;

/** The confirmed figures of the client's brief (metres) written over a study. Returns what was applied. */
export function applyBrief(study: Study, requirements: Requirement[] = []): { study: Study; applied: string[] } {
  const asked = (key: string) => requirements.find((r) => r.key === key && r.confirmed && r.value! > 0)?.value ?? undefined;
  const building = { ...study.building },
    applied: string[] = [];
  const size = (key: "length" | "width" | "height", min: number, max: number) => {
    const metres = asked(key);
    if (metres === undefined) return;
    building[key] = Math.round(Math.min(max, Math.max(min, metres * FEET)) * 10) / 10;
    applied.push(`${key} ${building[key]} ft`);
  };
  size("length", Math.max(50, building.spacingX), MOST_FEET);
  size("width", Math.max(50, building.spacingY), MOST_FEET);
  size("height", 10, 80);
  let products = study.products;
  const target = asked("target"),
    levels = asked("levels");
  if (target !== undefined) {
    const total = products.reduce((n, p) => n + p.demand, 0);
    products = products.map((p) => ({ ...p, demand: Math.max(1, Math.round((target * p.demand) / total)) }));
    applied.push(`${Math.round(target)} pallet positions`);
  }
  if (levels !== undefined) {
    products = products.map((p) => ({ ...p, levels: Math.min(40, Math.max(1, Math.round(levels))) }));
    applied.push(`${Math.round(levels)} storage levels`);
  }
  return { study: { ...study, building, products }, applied };
}
