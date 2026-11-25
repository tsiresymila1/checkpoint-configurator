import { useMemo } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { distinct, noFilters, type Filters } from "./geoview-data";
import type { CrmRecord, Module } from "./geoview-types";

/** A list of values to tick (the ones the records really have, with how many each has). */
function Pick({
  label,
  options,
  chosen,
  onChange,
}: {
  label: string;
  options: { value: string; count: number }[];
  chosen: string[];
  onChange: (next: string[]) => void;
}) {
  if (!options.length) return null;
  const toggle = (value: string) =>
    onChange(chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value]);
  return (
    <details className="geoview-pick" data-active={chosen.length > 0}>
      <summary>
        {label}
        {chosen.length > 0 && <b>{chosen.length}</b>}
      </summary>
      <div className="geoview-pick-list" role="group" aria-label={label}>
        {options.map((option) => (
          <label key={option.value}>
            <input type="checkbox" checked={chosen.includes(option.value)} onChange={() => toggle(option.value)} />
            <span>{option.value}</span>
            <small>{option.count}</small>
          </label>
        ))}
      </div>
    </details>
  );
}

const STATUSES = [
  { value: "open", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "lost", label: "Lost" },
  { value: "none", label: "No stage" },
];

/** Every way to narrow the list (and the map): what is typed, what is ticked, amounts, dates, address. */
export function FilterPanel({
  module,
  records,
  value,
  onChange,
}: {
  module: Module;
  /** The records of the module, before any filter: the lists to tick come from them. */
  records: CrmRecord[];
  value: Filters;
  onChange: (patch: Partial<Filters>) => void;
}) {
  const stages = useMemo(() => distinct(records, (r) => r.stage), [records]),
    owners = useMemo(() => distinct(records, (r) => r.owner), [records]),
    pipelines = useMemo(() => distinct(records, (r) => r.pipeline), [records]),
    kinds = useMemo(() => distinct(records, (r) => r.account_type), [records]),
    industries = useMemo(() => distinct(records, (r) => r.industry), [records]),
    storages = useMemo(() => distinct(records, (r) => r.storage_type), [records]);
  const deals = module === "Deals";
  const active = JSON.stringify(value) !== JSON.stringify({ ...noFilters, search: value.search });
  return (
    <div className="geoview-filter-panel">
      <input
        aria-label="Filter by location"
        value={value.location}
        onChange={(event) => onChange({ location: event.target.value })}
        placeholder="City, province, country…"
      />
      <input
        aria-label="Filter by account name"
        value={value.account}
        disabled={!deals}
        title={deals ? undefined : "Only for deals"}
        onChange={(event) => onChange({ account: event.target.value })}
        placeholder="Account"
      />
      {deals && (
        <div className="geoview-status-chips" role="group" aria-label="Status">
          {STATUSES.map((status) => (
            <button
              key={status.value}
              type="button"
              aria-pressed={value.statuses.includes(status.value)}
              data-status={status.value}
              onClick={() =>
                onChange({
                  statuses: value.statuses.includes(status.value)
                    ? value.statuses.filter((v) => v !== status.value)
                    : [...value.statuses, status.value],
                })
              }
            >
              {status.label}
            </button>
          ))}
        </div>
      )}
      <div className="geoview-pick-row">
        {deals && <Pick label="Stage" options={stages} chosen={value.stages} onChange={(stages) => onChange({ stages })} />}
        <Pick label="Owner" options={owners} chosen={value.owners} onChange={(owners) => onChange({ owners })} />
        {deals && (
          <Pick label="Pipeline" options={pipelines} chosen={value.pipelines} onChange={(pipelines) => onChange({ pipelines })} />
        )}
        {!deals && (
          <Pick label="Type" options={kinds} chosen={value.account_types} onChange={(account_types) => onChange({ account_types })} />
        )}
        <Pick label="Industry" options={industries} chosen={value.industries} onChange={(industries) => onChange({ industries })} />
        <Pick label="Storage type" options={storages} chosen={value.storage_types} onChange={(storage_types) => onChange({ storage_types })} />
      </div>
      {deals && (
        <>
          <label className="geoview-range">
            <span>Amount</span>
            <input
              type="number"
              min={0}
              inputMode="decimal"
              aria-label="Amount from"
              placeholder="from"
              value={value.amount_min}
              onChange={(event) => onChange({ amount_min: event.target.value })}
            />
            <input
              type="number"
              min={0}
              inputMode="decimal"
              aria-label="Amount up to"
              placeholder="to"
              value={value.amount_max}
              onChange={(event) => onChange({ amount_max: event.target.value })}
            />
          </label>
          <label className="geoview-range">
            <span>Closing</span>
            <input
              type="date"
              aria-label="Closing date from"
              value={value.closing_from}
              onChange={(event) => onChange({ closing_from: event.target.value })}
            />
            <input
              type="date"
              aria-label="Closing date up to"
              value={value.closing_to}
              onChange={(event) => onChange({ closing_to: event.target.value })}
            />
          </label>
          <label className="geoview-range">
            <span>Priced</span>
            <select
              aria-label="Priced or not"
              value={value.priced}
              onChange={(event) => onChange({ priced: event.target.value as Filters["priced"] })}
            >
              <option value="">All</option>
              <option value="yes">With an amount</option>
              <option value="no">No amount yet</option>
            </select>
          </label>
        </>
      )}
      <label className="geoview-range">
        <span>Address</span>
        <select
          aria-label="Address known or not"
          value={value.address}
          onChange={(event) => onChange({ address: event.target.value as Filters["address"] })}
        >
          <option value="">All</option>
          <option value="with">With an address</option>
          <option value="without">No address</option>
        </select>
      </label>
      <div className="geoview-filter-foot">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!active}
          onClick={() => onChange({ ...noFilters, search: value.search })}
        >
          <Eraser size={14} /> Clear the filters
        </Button>
      </div>
    </div>
  );
}
