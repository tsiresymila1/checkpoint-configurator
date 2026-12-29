import { useState } from "react";
import { Select } from "@/components/ui/select";
import StudyNumber from "@/StudyNumber";
import { trucks } from "@/warehouse-study";
import { handling, shareTarget, shiftsOf } from "../domain/operation";
import type { Operation } from "../domain/types";
import OptionalNumber from "../optional-number";
import { type StepProps } from "./step";

const YES_NO = [{ value: "", label: "Not known" }, { value: "yes", label: "Yes" }, { value: "no", label: "No" }];
const said = (v?: boolean) => (v === undefined ? "" : v ? "yes" : "no");

/** A few questions about the operation. Every one of them can be left out. */
export default function OperationStep({ saved, change }: StepProps) {
  const [tab, setTab] = useState<"profile" | "flows">("profile");
  const { study, lite } = saved,
    op = lite.operation,
    hours = study.shifts.reduce((n, s) => n + s.hours, 0) || 8,
    needs = handling(study, op);
  const set = (values: Partial<Operation>, day = hours) =>
    change((s) => {
      const operation = { ...s.lite.operation, ...values },
        next = { ...s, study: { ...s.study }, lite: { ...s.lite, operation } };
      if ("inbound" in values || "outbound" in values || day !== hours) {
        next.study.shifts = shiftsOf(operation, day);
      }
      if (values.targetPositions) next.study.products = shareTarget(s.study.products, values.targetPositions);
      return next;
    });
  return (
    <>
      <p className="study-note">Leave empty what the customer has not said. The more you give, the better the proposals.</p>
      <nav className="wl-subtabs" role="tablist" aria-label="Operation details">
        <button type="button" role="tab" aria-selected={tab === "profile"} onClick={() => setTab("profile")}>Operation</button>
        <button type="button" role="tab" aria-selected={tab === "flows"} onClick={() => setTab("flows")}>Daily flows</button>
      </nav>
      <section className="study-fields">
        {tab === "profile" && <>
        <label className="study-field wl-wide">
          <span>Type of operation</span>
          <Select aria-label="Type of operation" value={op.type ?? ""} onValueChange={(v) => set({ type: (v || undefined) as Operation["type"] })} options={[{ value: "", label: "Not known" }, { value: "3pl", label: "Third-party logistics (3PL)" }, { value: "distribution", label: "Distribution" }, { value: "other", label: "Other" }]} />
        </label>
        <OptionalNumber label="Pallet positions wanted" value={op.targetPositions} max={1000000} onChange={(targetPositions) => set({ targetPositions })} />
        <OptionalNumber label="Dock doors" value={op.dockDoors} max={200} onChange={(dockDoors) => set({ dockDoors })} />
        <OptionalNumber label="Different products (SKUs)" value={op.skus} max={1000000} onChange={(skus) => set({ skus })} />
        <label className="study-field">
          <span>Truck already owned</span>
          <Select aria-label="Truck already owned" value={op.existingTruck ?? ""} onValueChange={(v) => set({ existingTruck: v || undefined })} options={[{ value: "", label: "None" }, ...trucks.map((t) => ({ value: t.id, label: t.name }))]} />
        </label>
        </>}
        {tab === "flows" && <>
        <OptionalNumber label="Pallets in" unit="a day" value={op.inbound} max={100000} onChange={(inbound) => set({ inbound })} />
        <OptionalNumber label="Pallets out" unit="a day" value={op.outbound} max={100000} onChange={(outbound) => set({ outbound })} />
        {(["picking", "packing"] as const).map((key) => (
          <label className="study-field" key={key}>
            <span>{key === "picking" ? "Orders are picked" : "Orders are packed"}</span>
            <Select aria-label={key === "picking" ? "Orders are picked" : "Orders are packed"} value={said(op[key])} onValueChange={(v) => set({ [key]: v ? v === "yes" : undefined })} options={YES_NO} />
          </label>
        ))}
        </>}
      </section>
      {needs ? (
        <dl className="study-facts">
          <dt>Trucks needed</dt><dd>{needs.trucks}</dd>
          <dt>Drivers for each shift</dt><dd>{needs.people}</dd>
        </dl>
      ) : (
        <p className="study-note">Give the pallets a day to see how many trucks and drivers are needed.</p>
      )}
      {tab === "flows" && <details className="wl-details">
        <summary>Customize</summary>
        <StudyNumber label="Hours a day the pallets move" unit="h" value={hours} min={1} max={24} onChange={(day) => set({}, day)} />
        <p className="study-note">The pallets of the day are spread evenly over these hours: a peak needs more trucks.</p>
      </details>}
    </>
  );
}
