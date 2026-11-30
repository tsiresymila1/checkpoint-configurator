import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Check, CircleHelp, X } from "lucide-react";
import { CatalogImage } from "./catalog-image";
import { figure, isEquipmentCategory, rankEquipment, type Check as Comparison, type Verdict } from "./compat";
import { loadSite } from "./find-store";
import type { Catalog, ProductCard } from "./types";

const VERDICT: Record<Verdict, string> = { fits: "Fits", check: "To check", no: "Does not fit" };
const ICON = { ok: Check, unknown: CircleHelp, fail: X } as const;
const money = (value: number) => value.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

function Comparisons({ checks }: { checks: Comparison[] }) {
  return (
    <ul className="catalog-equipment-checks">
      {checks.map((c) => {
        const Icon = ICON[c.status];
        return (
          <li key={c.label} className={`is-${c.status}`}>
            <Icon size={13} aria-hidden />
            <span>
              <b>{c.label}</b> {c.detail}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** On the page of a storage system: the handling equipment (trucks, vehicles, robots) that suits it, compared on the
 *  specifications both carry, the ones that fit first, with a budget to keep the machines within reach. */
export function CompatibleEquipment({ product, catalog }: { product: Pick<ProductCard, "id" | "kind" | "category_id" | "attributes">; catalog: Catalog }) {
  const [budgetText, setBudgetText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const names = useMemo(() => Object.fromEntries(catalog.categories.map((c) => [c.id, c.name])), [catalog.categories]);
  const machines = useMemo(
    () => catalog.products.filter((p) => p.id !== product.id && (p.status === "published" || catalog.can_manage) && isEquipmentCategory(names[p.category_id ?? ""])),
    [catalog.products, names, product.id],
  );
  const budget = Number(budgetText) > 0 ? Number(budgetText) : null;
  // The building of the project (the clear height of the operation) limits the height a machine has to reach.
  const site = useMemo(() => loadSite(), []);
  const ranked = useMemo(() => rankEquipment(product, machines, budget, site), [product, machines, budget, site]);
  if (product.kind !== "product" || isEquipmentCategory(names[product.category_id ?? ""]) || !machines.length) return null;
  const fitting = ranked.filter((r) => r.verdict !== "no");
  const others = ranked.filter((r) => r.verdict === "no");
  const shown = showAll ? ranked : fitting;
  return (
    <section className="catalog-equipment" aria-label="Compatible equipment">
      <span className="catalog-eyebrow">Handling equipment</span>
      <h3>Compatible equipment</h3>
      <p className="catalog-equipment-lead">
        Compared with the height, the aisle and the load of this system. A figure that is not stated is marked “to check”.
      </p>
      <label className="catalog-equipment-budget">
        <span>Budget per machine</span>
        <input type="number" min={0} step={1000} inputMode="numeric" placeholder="No limit" aria-label="Budget per machine in CAD" value={budgetText} onChange={(e) => setBudgetText(e.target.value)} />
        <small>CAD</small>
      </label>
      {shown.length ? (
        <ul className="catalog-equipment-list">
          {shown.map(({ machine, verdict, checks }) => {
            const price = figure(machine, "Price");
            return (
              <li key={machine.id} className={`is-${verdict}`}>
                <Link to={`/solution-browser/p/${machine.slug}`} className="catalog-equipment-thumb" aria-label={machine.name}>
                  {machine.cover ? <CatalogImage fileId={machine.cover} alt="" /> : <span aria-hidden>{machine.name.slice(0, 2)}</span>}
                </Link>
                <div>
                  <h4>
                    <Link to={`/solution-browser/p/${machine.slug}`}>{machine.name}</Link>
                    <em className={`catalog-equipment-verdict is-${verdict}`}>{VERDICT[verdict]}</em>
                    {machine.status === "draft" && <em className="catalog-equipment-draft">Draft</em>}
                  </h4>
                  <Comparisons checks={checks} />
                </div>
                <strong className="catalog-equipment-price">{price === null ? "Price on request" : money(price)}</strong>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="catalog-equipment-none">
          {others.length ? "No machine fits this system" : "No machine is within this budget"}
          {budget ? ` at ${money(budget)}` : ""}.
        </p>
      )}
      {others.length > 0 && (
        <button type="button" className="catalog-link-button" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Hide the machines that do not fit" : `Show the ${others.length} that ${others.length === 1 ? "does" : "do"} not fit`}
        </button>
      )}
    </section>
  );
}
