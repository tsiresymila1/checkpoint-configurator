import { product, type Product } from "../../warehouse-study.ts";
import { withElevation } from "./elevation.ts";

export type ImportResult = { products: Product[]; errors: string[] };

/** CSV with quoted fields, comma or semicolon delimiters, and optional UTF-8 BOM. */
function cells(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const delimiter = input.split(/\r?\n/, 1)[0].includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === delimiter) { row.push(field.trim()); field = ""; }
    else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
      row = []; field = "";
    } else field += c;
  }
  if (quoted) throw new Error("Unclosed quoted field.");
  row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function importSkus(text: string, height: number): ImportResult {
  const errors: string[] = [], products: Product[] = [];
  let rows: string[][];
  try { rows = cells(text); } catch (e) { return { products, errors: [(e as Error).message] }; }
  const header = (rows.shift() ?? []).map((x) => x.toLowerCase().trim());
  const required = ["name", "width_in", "depth_in", "height_in", "positions"];
  if (required.some((x) => !header.includes(x))) return { products, errors: ["Required columns: name, width_in, depth_in, height_in, positions."] };
  if (rows.length > 30) errors.push("Lite supports at most 30 products. Split or combine the rows first.");
  rows.slice(0, 30).forEach((row, i) => {
    const get = (key: string) => row[header.indexOf(key)] ?? "";
    const name = get("name"), width = Number(get("width_in")), depth = Number(get("depth_in")), h = Number(get("height_in")), positions = Number(get("positions")), weightText = get("weight_lb"), weight = Number(weightText);
    if (!name || name.length > 80 || ![width, depth, h].every((v) => Number.isFinite(v) && v >= 6 && v <= 200) || !Number.isInteger(positions) || positions < 1 || positions > 1000000 || (weightText && (!Number.isFinite(weight) || weight <= 0 || weight > 20000))) {
      errors.push(`Row ${i + 2}: check name, dimensions (6–200 in), positions and optional weight.`); return;
    }
    const p = withElevation({ ...product(), name, width, length: depth, palletWidth: width, palletLength: depth, height: h, demand: positions, ...(weightText ? { weight } : { weight: undefined }) }, height);
    products.push(p);
  });
  if (!rows.length) errors.push("No product rows found.");
  return { products, errors };
}
