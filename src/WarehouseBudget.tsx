import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StudyNumber from "./StudyNumber";
import { type Study } from "./warehouse-study";
import { budgetResult, newBudget, type Budget, type BudgetLine, type CustomLine } from "./warehouse-budget";
import { applyBook, bookFrom, bookFromCsv, bookToCsv, loadBook, saveBook } from "./warehouse-prices";

export default function WarehouseBudget({
  study,
  initial,
  onChange,
  onValue,
  parts = [],
  shared = false,
}: {
  /** The rates travel with the share link of the study. */
  shared?: boolean;
  /** What has to be ordered for the layout; empty when a product has no configuration linked. */
  parts?: Array<{ key: string; label: string; spec: string; qty: number }>;
  study: Study;
  initial?: Budget;
  onChange: (b: Budget) => void;
  onValue: (b: Budget) => void;
}) {
  const [budget, setBudget] = useState(() => initial ?? newBudget()),
    callback = useRef(onChange),
    valueCallback = useRef(onValue);
  callback.current = onChange;
  valueCallback.current = onValue;
  useEffect(() => {
    callback.current(budget);
    valueCallback.current(budget);
  }, [budget]);
  const [book, setBook] = useState(loadBook),
    [bookNote, setBookNote] = useState("");
  const addLine = () => setBudget((b) => ({ ...b, custom: [...(b.custom ?? []), { id: globalThis.crypto?.randomUUID?.() ?? `line-${Date.now()}`, label: "New line", unit: "lot", qty: 1, rate: 0 }] }));
  const editLine = (id: string, patch: Partial<CustomLine>) => setBudget((b) => ({ ...b, custom: (b.custom ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const removeLine = (id: string) => setBudget((b) => ({ ...b, custom: (b.custom ?? []).filter((l) => l.id !== id) }));
  const keepBook = () => {
    const next = bookFrom(budget);
    setBook(next);
    setBookNote(saveBook(next) ? "Prices saved to your price book, in this browser." : "This browser would not keep the price book.");
  };
  const useBook = () => {
    if (!book) return;
    setBudget((b) => applyBook(b, book));
    setBookNote("Your price book is applied: the rates, the part prices and the lines you added.");
  };
  const exportBook = () => {
    const blob = new Blob([bookToCsv(bookFrom(budget))], { type: "text/csv" }),
      link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "price-book.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const importBook = async (file: File | undefined) => {
    if (!file) return;
    const { book: read, ignored } = bookFromCsv(await file.text(), bookFrom(budget));
    setBudget((b) => applyBook(b, read));
    setBook(read);
    saveBook(read);
    setBookNote(`Prices read from ${file.name} and applied.${ignored.length ? ` Not understood (${ignored.length}): ${ignored.slice(0, 3).join("; ")}${ignored.length > 3 ? "…" : ""}` : ""}`);
  };
  const r = budgetResult(study, budget, parts),
    money = (n: number) =>
      n.toLocaleString("en-CA", { style: "currency", currency: "CAD" }),
    line = (l: BudgetLine) => (
      <div key={l.id}>
        <StudyNumber
          label={`${l.label} · ${l.qty.toLocaleString("en-CA")} ${l.unit}`}
          unit="CAD"
          value={l.rate}
          max={10000000}
          step={0.01}
          onChange={(v) => setBudget((b) => ({ ...b, extras: { ...b.extras, [l.id]: v } }))}
        />
        <p className="study-note">= {l.rate > 0 ? money(l.amount) : "to price"}</p>
      </div>
    );
  return (
    <>
      <p className="study-note">{r.scope}</p>
      {parts.length > 0 && (
        <details className="study-warnings">
          <summary>Price by parts ({r.basis === "parts" ? "used" : `${parts.filter((p) => (budget.partPrices?.[p.key] ?? 0) > 0).length} of ${parts.length} priced`})</summary>
          <p className="study-note">Once every part has its price, the storage is their sum instead of the price per position.</p>
          <div className="study-fields">
            {parts.map((p) => (
              <StudyNumber
                key={p.key}
                label={`${p.label} x ${p.qty.toLocaleString("en-CA")} - ${p.spec}`}
                unit="CAD"
                value={budget.partPrices?.[p.key] ?? 0}
                max={1000000}
                step={0.01}
                onChange={(v) => setBudget((b) => ({ ...b, partPrices: { ...b.partPrices, [p.key]: v } }))}
              />
            ))}
          </div>
        </details>
      )}
      <p className="study-note">
        Internal estimate · administrator access. Prototype reference rates are
        prefilled. Confirm project rates and their effective date. Taxes are
        excluded.
      </p>
      <dl className="study-facts">
        <dt>Total CAD</dt>
        <dd><strong>{money(r.total)}</strong></dd>
        <dt>Likely range</dt>
        <dd>{money(r.low)} to {money(r.high)}</dd>
        <dt>Per position</dt>
        <dd>{money(r.perPosition)}</dd>
        <dt>Per sqft of building</dt>
        <dd>{money(r.perSqft)}</dd>
      </dl>
      {r.unpriced > 0 && (
        <p className="study-note" role="status">
          {r.unpriced} line{r.unpriced > 1 ? "s have" : " has"} no price yet, so the total is short by their cost. Quantities
          come from the layout; type the unit price of each line.
        </p>
      )}
      <h3>Storage</h3>
      <div className="study-fields">
        <StudyNumber
          label={`Racking / position · ${r.positions.toLocaleString("en-CA")} positions${r.basis === "parts" ? " (priced by parts)" : ""}`}
          unit="CAD"
          value={budget.positionRates[study.system]}
          max={1000000}
          step={0.01}
          onChange={(v) =>
            setBudget((b) => ({
              ...b,
              positionRates: { ...b.positionRates, [study.system]: v },
            }))
          }
        />
        <p className="study-note">= {money(r.storage)}</p>
      </div>
      <h3>Handling</h3>
      <div className="study-fields">
        <StudyNumber
          label="Selected truck / unit"
          unit="CAD"
          value={budget.truckRates[study.truck]}
          max={10000000}
          step={0.01}
          onChange={(v) =>
            setBudget((b) => ({
              ...b,
              truckRates: { ...b.truckRates, [study.truck]: v },
            }))
          }
        />
        <StudyNumber
          label="Budget fleet"
          value={r.fleet}
          step={1}
          max={100000}
          onChange={(fleet) => setBudget((b) => ({ ...b, fleet }))}
        />
        <p className="study-note">= {money(r.handling)}</p>
        {r.lines.filter((l) => l.group === "Handling").map(line)}
      </div>
      <h3>Building and site</h3>
      <div className="study-fields">
        <StudyNumber
          label={`Building / sqft · ${r.area.toLocaleString("en-CA")} sqft`}
          unit="CAD"
          value={budget.buildingRate}
          max={10000}
          step={0.01}
          onChange={(buildingRate) =>
            setBudget((b) => ({ ...b, buildingRate }))
          }
        />
        <p className="study-note">= {money(r.building)}</p>
        {r.lines.filter((l) => l.group === "Building and site").map(line)}
      </div>
      <h3>Safety</h3>
      <div className="study-fields">{r.lines.filter((l) => l.group === "Safety").map(line)}</div>
      <h3>Project</h3>
      <div className="study-fields">{r.lines.filter((l) => l.group === "Project").map(line)}</div>
      <h3>Lines you add</h3>
      <p className="study-note">Anything the fixed lines leave out: a mezzanine, dock levellers, a rental. Name it, count it, price it.</p>
      {(budget.custom ?? []).map((l) => (
        <div key={l.id} role="group" aria-label={`Added line ${l.label}`} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: 6, alignItems: "end", margin: "8px 0" }}>
          <label className="study-field"><span>Line</span><Input value={l.label} maxLength={80} onChange={(e) => editLine(l.id, { label: e.target.value })} /></label>
          <StudyNumber label="Quantity" value={l.qty} max={1000000000} step={0.01} onChange={(qty) => editLine(l.id, { qty })} />
          <label className="study-field"><span>Unit</span><Input value={l.unit} maxLength={24} onChange={(e) => editLine(l.id, { unit: e.target.value })} /></label>
          <StudyNumber label="Unit price" unit="CAD" value={l.rate} max={10000000} step={0.01} onChange={(rate) => editLine(l.id, { rate })} />
          <Button variant="ghost" aria-label={`Remove ${l.label}`} onClick={() => removeLine(l.id)}>Remove</Button>
          <p className="study-note" style={{ gridColumn: "1 / -1", margin: 0 }}>= {l.rate > 0 ? money(l.qty * l.rate) : "to price"}</p>
        </div>
      ))}
      <Button variant="outline" onClick={addLine} disabled={(budget.custom?.length ?? 0) >= 50}>Add a line</Button>
      <h3>My price book</h3>
      <p className="study-note">
        Your prices, kept in this browser, to use again in any study: the rates, the part prices, the allowances and the lines you added.
        {book ? ` Last saved ${new Date(book.savedAt).toLocaleDateString("en-CA")}.` : " Nothing saved yet."} The CSV opens in a spreadsheet: change a price there and bring the file back.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "6px 0" }}>
        <Button variant="outline" onClick={keepBook}>Save these prices to my price book</Button>
        <Button variant="outline" onClick={useBook} disabled={!book}>Apply my price book</Button>
        <Button variant="outline" onClick={exportBook}>Export the prices (CSV)</Button>
        <label className="study-file">
          <Button variant="outline" asChild><span>Import prices (CSV)</span></Button>
          <input type="file" accept=".csv,text/csv" aria-label="Import prices from a CSV" style={{ display: "none" }} onChange={(e) => { void importBook(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      {bookNote && <p className="study-note" role="status">{bookNote}</p>}
      <h3>Allowances on the subtotal</h3>
      <div className="study-fields">
        {(["installation", "freight", "contingency"] as const).map((key) => (
          <StudyNumber
            key={key}
            label={
              {
                installation: "Installation",
                freight: "Freight",
                contingency: "Contingency",
              }[key]
            }
            unit="%"
            value={budget[key]}
            max={100}
            step={0.01}
            onChange={(v) => setBudget((b) => ({ ...b, [key]: v }))}
          />
        ))}
        <StudyNumber label="Range below the total" unit="%" value={budget.rangeLow ?? 15} max={100} step={1} onChange={(rangeLow) => setBudget((b) => ({ ...b, rangeLow }))} />
        <StudyNumber label="Range above the total" unit="%" value={budget.rangeHigh ?? 25} max={300} step={1} onChange={(rangeHigh) => setBudget((b) => ({ ...b, rangeHigh }))} />
      </div>
      <label className="study-field" style={{ marginTop: 16 }}>
        <span>Rate effective date</span>
        <Input
          type="date"
          value={budget.effectiveDate}
          onChange={(e) =>
            setBudget((b) => ({ ...b, effectiveDate: e.target.value }))
          }
        />
      </label>
      {budget.fleet !== null && (
        <p className="study-note">
          Manual fleet: {r.fleet}. Current recommendation: {r.recommended}.{" "}
          <Button
            variant="ghost"
            onClick={() => setBudget((b) => ({ ...b, fleet: null }))}
          >
            Use recommendation
          </Button>
        </p>
      )}
      <dl className="study-facts">
        {(
          [
            "storage",
            "handling",
            "building",
            "subtotal",
            "installation",
            "freight",
            "contingency",
            "total",
          ] as const
        ).map((key) => (
          <div style={{ display: "contents" }} key={key}>
            <dt>
              {
                {
                  storage: "Storage",
                  handling: "Trucks",
                  building: "Building",
                  subtotal: "Subtotal",
                  installation: "Installation",
                  freight: "Freight",
                  contingency: "Contingency",
                  total: "Total CAD",
                }[key]
              }
            </dt>
            <dd>{money(r[key])}</dd>
          </div>
        ))}
      </dl>
      <p className="study-note">
        Each percentage applies to the same subtotal. Storage uses generated
        physical positions.{" "}
        {shared
          ? "These rates are examples until you change them. They travel with the link you share, but not in the PDF report."
          : "Rates are stored separately from technical inputs and excluded from member API responses and client exports."}
      </p>
    </>
  );
}
