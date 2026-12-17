/** The client report of a warehouse study, as a PDF (A4 landscape). No internal prices. */
import { jsPDF } from "jspdf";
import { kindLabel, type TotalRow } from "./features/system-configurator/domain/bom-total.ts";
import { activity, clientReport, fleet, trucks, tunnelRect, type Study } from "./warehouse-study.ts";

const W = 297,
  H = 210,
  M = 14;
const fmt = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });

export function buildWarehousePdf(study: Study, name: string, parts?: { names: string[]; rows: TotalRow[]; unlinked: string[] }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const report = clientReport(study, name),
    result = report.storage,
    truck = trucks.find((t) => t.id === study.truck)!,
    b = study.building;
  let y = 0;
  const text = (value: string | string[], x: number, at: number, size = 9, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(20, 35, 42);
    doc.text(value, x, at);
  };
  const page = (title: string, first = false) => {
    if (!first) doc.addPage();
    text(title, M, 16, 15, true);
    text(`${name}  -  ${new Date().toLocaleDateString("en-CA")}`, M, 22, 8);
    text("Concept study. Not an engineered design: verify before quoting or building.", M, H - 7, 7);
    y = 32;
  };
  const rule = () => {
    doc.setDrawColor(200, 208, 214);
    doc.setLineWidth(0.15);
    doc.line(M, y - 3.6, W - M, y - 3.6);
  };
  const line = (value: string, size = 9, indent = 0) => {
    const rows = doc.splitTextToSize(value, W - 2 * M - indent) as string[];
    for (const row of rows) {
      if (y > H - 14) page("Continued");
      text(row, M + indent, y, size);
      y += size * 0.5 + 0.6;
    }
  };
  const heading = (value: string) => {
    if (y > H - 30) page("Continued");
    y += 3;
    text(value, M, y, 11, true);
    y += 6;
  };

  page("Warehouse study", true);
  const ops = activity(study),
    handling = fleet(ops.peak, truck);
  for (const [label, value] of [
    ["Building", `${fmt(b.length)} x ${fmt(b.width)} ft, ${fmt(b.height)} ft clear`],
    ["Storage system", study.system],
    ["Handling", `${truck.name}, ${truck.aisle} ft aisle, ${handling.count} truck(s) for a peak of ${fmt(ops.peak)} pallets/h`],
    ["Pallet positions", `${fmt(result.capacity)} drawn, ${fmt(result.demand)} asked, ${fmt(result.deficit)} missing`],
    ["Rows and aisles", `${result.rows} rows, ${result.aisles} aisles`],
  ]) {
    text(label, M, y, 9, true);
    text(value, M + 42, y, 9);
    y += 6;
  }
  heading("Products");
  study.products.forEach((p, i) => {
    const a = result.allocations[i];
    line(
      `${p.name}: ${fmt(p.width)} x ${fmt(p.length)} x ${fmt(p.height)} in${p.weight ? `, ${fmt(p.weight)} lb` : ""} - ${fmt(a.allocated)} of ${fmt(a.demand)} positions, ${a.levels} level(s)${p.rack && study.system === "Single Selective" ? `, rack "${p.rack.name}" (${p.rack.pallets} pallets on ${fmt(p.rack.beam)} in beams)` : ""}`,
    );
  });
  if (result.warnings.length) {
    heading("Points to review");
    for (const w of result.warnings) line("- " + w);
  }

  page("Floor plan");
  const k = Math.min((W - 2 * M) / b.length, (H - y - 20) / b.width),
    // the length of the building runs across the sheet
    px = (z: number) => M + z * k,
    py = (x: number) => y + x * k;
  doc.setDrawColor(20, 35, 42);
  doc.setLineWidth(0.5);
  doc.rect(px(0), py(0), b.length * k, b.width * k);
  doc.setLineWidth(0.1);
  doc.setFillColor(40, 90, 190);
  for (const bay of result.bays) doc.rect(px(bay.z), py(bay.x), bay.depth * k, bay.width * k, "F");
  doc.setFillColor(120, 135, 141);
  for (const c of report.building.columns)
    doc.rect(px(c.z - b.columnDepth / 2), py(c.x - b.columnWidth / 2), b.columnDepth * k, b.columnWidth * k, "F");
  doc.setDrawColor(200, 90, 20);
  for (const t of (study.tunnels ?? []).map(tunnelRect)) doc.rect(px(t.z0), py(t.x0), (t.z1 - t.z0) * k, (t.x1 - t.x0) * k);
  text(`${fmt(b.length)} ft`, px(b.length / 2), py(b.width) + 5, 9, true);
  doc.text(`${fmt(b.width)} ft`, px(0) - 2, py(b.width / 2), { angle: 90, align: "center" });
  text("Racks in blue, columns in grey.", M, py(b.width) + 11, 8);

  if (parts?.rows.length) {
    page("Racking parts");
    line(parts.names.join(" + "), 8);
    if (parts.unlinked.length) line(`Not counted (no configuration linked): ${parts.unlinked.join(", ")}.`, 8);
    y += 3;
    for (const row of parts.rows) {
      const name = doc.splitTextToSize(row.kind ? `${row.item} (${kindLabel(row).toLowerCase()})` : row.item, 90) as string[],
        spec = doc.splitTextToSize(row.spec, W - 2 * M - 115) as string[],
        tall = Math.max(name.length, spec.length) * 4 + 2.5;
      if (y + tall > H - 12) page("Racking parts (continued)");
      rule();
      text(name, M, y, 8);
      text(fmt(row.qty), M + 95, y, 8, true);
      text(spec, M + 115, y, 8);
      y += tall;
    }
  }

  page("Assumptions");
  for (const a of report.assumptions) line("- " + a);
  return doc;
}
