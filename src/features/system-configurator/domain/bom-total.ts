/** The bills of materials of several configurations added up, and the CSV of a bill. */
export type BomRow = { sec: string; item: string; qty: number; spec: string; kind?: "component" | "work" };
export type TotalRow = Omit<BomRow, "qty"> & { qty: number; by: number[] };

export const BOM_KINDS = { order: "To order", component: "Included", work: "Shop work" } as const;
export const kindLabel = (row: { kind?: BomRow["kind"] }) => BOM_KINDS[row.kind ?? "order"];

/** One row per identical part. `by` follows the order of the configurations given. What is included in an assembly or
 *  made in the shop comes after everything to order, so that an order is never counted twice. */
export function totalBom(list: Array<{ name: string; bom: BomRow[] }>): TotalRow[] {
  const rows = new Map<string, TotalRow>();
  list.forEach(({ bom }, i) => {
    for (const r of bom) {
      const sec = r.sec.replace(/ – type .*$/, "");
      const key = JSON.stringify([sec, r.item, r.spec, r.kind ?? ""]);
      let total = rows.get(key);
      if (!total) rows.set(key, (total = { sec, item: r.item, spec: r.spec, ...(r.kind ? { kind: r.kind } : {}), qty: 0, by: list.map(() => 0) }));
      total.qty += r.qty;
      total.by[i] += r.qty;
    }
  });
  const sections = [...new Set([...rows.values()].map((r) => r.sec))];
  return [...rows.values()].sort((a, b) => Number(!!a.kind) - Number(!!b.kind) || sections.indexOf(a.sec) - sections.indexOf(b.sec));
}

const csv = (lines: unknown[][]) => "\ufeff" + lines.map((l) => l.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n");

export const bomCsv = (bom: BomRow[]) => csv([["Section", "Item", "Qty", "Order", "Spec"], ...bom.map((r) => [r.sec, r.item, r.qty, kindLabel(r), r.spec])]);

export const totalCsv = (names: string[], rows: TotalRow[]) =>
  csv([["Section", "Item", "Order", "Spec", ...names, "Total"], ...rows.map((r) => [r.sec, r.item, kindLabel(r), r.spec, ...r.by, r.qty])]);
