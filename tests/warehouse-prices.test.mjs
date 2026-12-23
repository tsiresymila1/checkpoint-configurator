import assert from "node:assert/strict";
import test from "node:test";
import { newStudy } from "../src/warehouse-study.ts";
import { budgetResult, newBudget } from "../src/warehouse-budget.ts";
import { applyBook, bookFrom, bookFromCsv, bookToCsv } from "../src/warehouse-prices.ts";

test("lines added by the person count in the budget, and an unpriced one is reported", () => {
  const s = newStudy(), plain = budgetResult(s, newBudget());
  const b = { ...newBudget(), custom: [{ id: "a", label: "Mezzanine", unit: "sqft", qty: 1000, rate: 20 }, { id: "b", label: "Dock levellers", unit: "doors", qty: 4, rate: 0 }] };
  const r = budgetResult(s, b);
  assert.equal(r.others - plain.others, 20000, "1000 sqft at 20");
  assert.ok(r.total > plain.total + 20000, "the allowances apply to the new subtotal");
  assert.ok(r.lines.some((l) => l.group === "Added by you" && l.label === "Mezzanine" && l.amount === 20000));
  assert.equal(r.unpriced - plain.unpriced, 1, "the line with no price is counted as unpriced");
});
test("a price book keeps the rates, not the study: applying it prices another budget", () => {
  const mine = { ...newBudget(), buildingRate: 35, installation: 15, partPrices: { "Beam | 96": 41.5 }, extras: { guards: 120 }, custom: [{ id: "x", label: "Mezzanine", unit: "sqft", qty: 5, rate: 18 }] };
  mine.positionRates["Single Selective"] = 99;
  const book = bookFrom(mine, "2026-12-23T00:00:00Z");
  const other = { ...newBudget(), fleet: 5, effectiveDate: "2026-01-01", custom: [{ id: "y", label: "mezzanine", unit: "", qty: 700, rate: 0 }] };
  const next = applyBook(other, book);
  assert.equal(next.positionRates["Single Selective"], 99);
  assert.equal(next.buildingRate, 35);
  assert.equal(next.installation, 15);
  assert.equal(next.partPrices["Beam | 96"], 41.5);
  assert.equal(next.extras.guards, 120);
  assert.equal(next.fleet, 5, "the fleet belongs to the study");
  assert.equal(next.effectiveDate, "2026-01-01");
  assert.equal(next.custom.length, 1, "the same line (by its name) is priced, not added twice");
  assert.equal(next.custom[0].qty, 700, "its quantity stays");
  assert.equal(next.custom[0].rate, 18);
  assert.equal(next.custom[0].unit, "sqft");
  const more = applyBook({ ...newBudget(), custom: [] }, book);
  assert.equal(more.custom.length, 1);
  assert.equal(more.custom[0].qty, 1, "a line new to the study starts at one");
});
test("the price book goes to a CSV and comes back, quotes and commas included", () => {
  const mine = { ...newBudget(), buildingRate: 12.5, partPrices: { 'Upright, 144" | 42': 310.25 }, custom: [{ id: "x", label: 'Rack "special", 2 levels', unit: "lot", qty: 1, rate: 4000 }] };
  mine.truckRates.single = 70000;
  const book = bookFrom(mine, "t");
  const csv = bookToCsv(book);
  assert.ok(csv.startsWith("section,key,label,unit,price"));
  const back = bookFromCsv(csv);
  assert.deepEqual(back.ignored, []);
  assert.deepEqual({ ...back.book, savedAt: "" }, { ...book, savedAt: "" });
});
test("a CSV edited by hand: prices with a currency sign or a decimal comma are read, what is not understood is listed", () => {
  const csv = ["section,key,label,unit,price", "position,Single Selective,,,\"$135,50\"", "position,Warp Drive,,,5", "truck,single,,,abc", "custom,,Forklift charger room,lot,25000", "mystery,x,,,1", ""].join("\n");
  const { book, ignored } = bookFromCsv(csv);
  assert.equal(book.custom.length, 1);
  assert.equal(book.custom[0].rate, 25000);
  assert.equal(ignored.length, 3, "an unknown system, a word, an unknown section");
  assert.equal(book.positionRates["Single Selective"], 135.5, "a decimal comma in quotes");
  assert.equal(book.truckRates.single, newBudget().truckRates.single, "a price that is not a number leaves the old one");
});
