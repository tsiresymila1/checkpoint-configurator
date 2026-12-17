import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StudyNumber from "./StudyNumber";
import { type Study } from "./warehouse-study";
import { budgetResult, newBudget, type Budget, type BudgetLine } from "./warehouse-budget";

export default function WarehouseBudget({
  study,
  initial,
  onChange,
  onValue,
  parts = [],
}: {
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
        physical positions. Rates are stored separately from technical inputs
        and excluded from member API responses and client exports.
      </p>
    </>
  );
}
