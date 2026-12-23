import { newBudget, type Budget, type CustomLine } from "./warehouse-budget.ts";

/** The prices a person keeps from one study to the next: the rates of the budget, without the quantities of a study. */
export type PriceBook = {
  v: 1;
  savedAt: string;
  positionRates: Record<string, number>;
  truckRates: Record<string, number>;
  buildingRate: number;
  installation: number;
  freight: number;
  contingency: number;
  rangeLow: number;
  rangeHigh: number;
  partPrices: Record<string, number>;
  extras: Record<string, number>;
  /** Added lines: what they are and their unit price. How many is a matter of each study. */
  custom: { label: string; unit: string; rate: number }[];
};

const KEY = "cpg-price-book";

/** The rates of a budget, as a price book. */
export const bookFrom = (b: Budget, now = new Date().toISOString()): PriceBook => ({
  v: 1,
  savedAt: now,
  positionRates: { ...b.positionRates },
  truckRates: { ...b.truckRates },
  buildingRate: b.buildingRate,
  installation: b.installation,
  freight: b.freight,
  contingency: b.contingency,
  rangeLow: b.rangeLow ?? 15,
  rangeHigh: b.rangeHigh ?? 25,
  partPrices: { ...b.partPrices },
  extras: { ...b.extras },
  custom: (b.custom ?? []).map((l) => ({ label: l.label, unit: l.unit, rate: l.rate })),
});

const newId = () => globalThis.crypto?.randomUUID?.() ?? `line-${Math.random().toString(36).slice(2)}`;

/** A budget with the prices of the book. What belongs to the study stays: the fleet, the date, the quantities of the added lines. */
export function applyBook(b: Budget, book: PriceBook): Budget {
  const had = b.custom ?? [];
  const custom: CustomLine[] = [
    ...had.map((l) => {
      const priced = book.custom.find((c) => c.label.toLowerCase() === l.label.toLowerCase());
      return priced ? { ...l, rate: priced.rate, unit: priced.unit || l.unit } : l;
    }),
    ...book.custom.filter((c) => !had.some((l) => l.label.toLowerCase() === c.label.toLowerCase())).map((c) => ({ id: newId(), label: c.label, unit: c.unit, qty: 1, rate: c.rate })),
  ];
  return {
    ...b,
    positionRates: { ...b.positionRates, ...book.positionRates },
    truckRates: { ...b.truckRates, ...book.truckRates },
    buildingRate: book.buildingRate,
    installation: book.installation,
    freight: book.freight,
    contingency: book.contingency,
    rangeLow: book.rangeLow,
    rangeHigh: book.rangeHigh,
    partPrices: { ...b.partPrices, ...book.partPrices },
    extras: { ...b.extras, ...book.extras },
    custom,
  };
}

export const loadBook = (): PriceBook | null => {
  try {
    const raw = localStorage.getItem(KEY);
    const book = raw ? (JSON.parse(raw) as PriceBook) : null;
    return book?.v === 1 ? book : null;
  } catch {
    return null;
  }
};
export const saveBook = (book: PriceBook) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
};

const cell = (v: string | number) => {
  const t = String(v);
  return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
};
/** The book as a CSV a person can open in a spreadsheet, change, and bring back: section, key, label, unit, price. */
export function bookToCsv(book: PriceBook): string {
  const rows: (string | number)[][] = [["section", "key", "label", "unit", "price"]];
  for (const [k, v] of Object.entries(book.positionRates)) rows.push(["position", k, "Racking per position", "CAD", v]);
  for (const [k, v] of Object.entries(book.truckRates)) rows.push(["truck", k, "Truck per unit", "CAD", v]);
  rows.push(["building", "", "Building per sqft", "CAD", book.buildingRate]);
  for (const k of ["installation", "freight", "contingency", "rangeLow", "rangeHigh"] as const) rows.push(["allowance", k, k, "%", book[k]]);
  for (const [k, v] of Object.entries(book.partPrices)) rows.push(["part", k, "", "CAD", v]);
  for (const [k, v] of Object.entries(book.extras)) rows.push(["extra", k, "", "CAD", v]);
  for (const l of book.custom) rows.push(["custom", "", l.label, l.unit, l.rate]);
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Rows of a CSV, quotes and doubled quotes understood. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"', i++);
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(field), (field = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** A book read from a CSV of the shape `bookToCsv` writes. What is not understood is listed, not guessed. Prices not
 *  given keep those of `base`. */
export function bookFromCsv(text: string, base: PriceBook = bookFrom(newBudget())): { book: PriceBook; ignored: string[] } {
  const book: PriceBook = { ...base, positionRates: { ...base.positionRates }, truckRates: { ...base.truckRates }, partPrices: { ...base.partPrices }, extras: { ...base.extras }, custom: [] };
  const ignored: string[] = [];
  const rows = parseCsv(text);
  rows.forEach((r, i) => {
    const [section, key = "", label = "", unit = "", price = ""] = r.map((x) => x.trim());
    if (i === 0 && section.toLowerCase() === "section") return;
    const n = Number(price.replace(/[$\s]/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || price === "") return void ignored.push(`line ${i + 1}: "${price}" is not a price`);
    const s = section.toLowerCase();
    if (s === "position" && key in book.positionRates) book.positionRates[key] = n;
    else if (s === "truck" && key in book.truckRates) book.truckRates[key] = n;
    else if (s === "building") book.buildingRate = n;
    else if (s === "allowance" && ["installation", "freight", "contingency", "rangeLow", "rangeHigh"].includes(key)) (book as unknown as Record<string, number>)[key] = n;
    else if (s === "part" && key) book.partPrices[key] = n;
    else if (s === "extra" && key) book.extras[key] = n;
    else if (s === "custom" && label) book.custom.push({ label, unit, rate: n });
    else ignored.push(`line ${i + 1}: ${r.join(",").slice(0, 60)}`);
  });
  return { book, ignored };
}
