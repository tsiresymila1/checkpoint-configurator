import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, PackageSearch, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import CreateProjectDialog from "@/features/projects/create-project-dialog";
import { useProject } from "@/features/projects/project-provider";
import { EntryDialog, OperationBar } from "./browse-entry";
import { CatalogImage } from "./catalog-image";
import type { Answers } from "./fit/engine";
import { loadAnswers, loadEntry, saveEntry, type Entry } from "./find-store";
import { FilterPanel } from "./filter-panel";
import { activeCount, applyFilters, emptyFilters, type FilterState } from "./filters";
import type { Category, ProductCard } from "./types";
import { SkuHint } from "./sku-hint";
import { useCatalog } from "./use-catalog";

const MODELS_SHOWN = 3;
const SPECS_SHOWN = 3;

/** A product in the grid: its picture, its use-case label, name and tagline, its first specifications and models. */
export function ProductTile({ product, category }: { product: ProductCard; category?: string }) {
  const specs = product.attributes.slice(0, SPECS_SHOWN);
  return (
    <Link to={`/solution-browser/p/${product.slug}`} className="catalog-card">
      <span className="catalog-card-image">
        {product.cover ? <CatalogImage fileId={product.cover} alt="" /> : <PackageSearch size={30} strokeWidth={1.3} />}
        {product.kind === "service" && <em className="catalog-card-badge">Service</em>}
      </span>
      <span className="catalog-card-body">
        {(product.eyebrow || category) && <small>{product.eyebrow || category}</small>}
        <strong>{product.name}</strong>
        {product.tagline && <span className="catalog-card-tagline">{product.tagline}</span>}
        {specs.length > 0 && (
          <dl className="catalog-card-specs">
            {specs.map((a) => (
              <div key={a.label}>
                <dt>{a.label}</dt>
                <dd>{a.unit ? `${a.value} ${a.unit}` : a.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {product.models.length > 0 && (
          <span className="catalog-card-models">
            <em>{product.models.length === 1 ? "Model" : "Models"}</em>
            {product.models.slice(0, MODELS_SHOWN).join(" · ")}
            {product.models.length > MODELS_SHOWN ? ` +${product.models.length - MODELS_SHOWN}` : ""}
          </span>
        )}
        <span className="catalog-card-more">
          View details <ArrowRight size={14} />
        </span>
      </span>
    </Link>
  );
}

/** Active filters as chips, each removable: what the shop is showing, at a glance. */
function Chips({ state, categories, onChange }: { state: FilterState; categories: Category[]; onChange: (s: FilterState) => void }) {
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (state.kind) chips.push({ key: "kind", label: state.kind === "service" ? "Services" : "Products", clear: () => onChange({ ...state, kind: "" }) });
  for (const id of state.categories)
    chips.push({
      key: `category-${id}`,
      label: categories.find((c) => c.id === id)?.name ?? "Category",
      clear: () => onChange({ ...state, categories: state.categories.filter((c) => c !== id) }),
    });
  for (const tag of state.tags) chips.push({ key: `tag-${tag}`, label: tag, clear: () => onChange({ ...state, tags: state.tags.filter((t) => t !== tag) }) });
  for (const [label, values] of Object.entries(state.choices))
    for (const value of values)
      chips.push({
        key: `${label}-${value}`,
        label: `${label}: ${value}`,
        clear: () => onChange({ ...state, choices: { ...state.choices, [label]: values.filter((v) => v !== value) } }),
      });
  for (const [label, [min, max]] of Object.entries(state.ranges))
    if (min !== null || max !== null)
      chips.push({
        key: `range-${label}`,
        label: `${label}: ${min ?? "…"} – ${max ?? "…"}`,
        clear: () => onChange({ ...state, ranges: { ...state.ranges, [label]: [null, null] } }),
      });
  if (!chips.length) return null;
  return (
    <div className="catalog-chips" aria-label="Active filters">
      {chips.map((chip) => (
        <button key={chip.key} type="button" className="catalog-chip" onClick={chip.clear} aria-label={`Remove filter ${chip.label}`}>
          {chip.label} <X size={12} />
        </button>
      ))}
      <button type="button" className="catalog-link-button" onClick={() => onChange({ ...emptyFilters, q: state.q, sort: state.sort })}>
        Clear all
      </button>
    </div>
  );
}

/** The shop: every published product with search, filters and sort. */
export default function BrowsePage() {
  const { catalog, error, loading, reload } = useCatalog();
  const [state, setState] = useState<FilterState>(emptyFilters);
  const [open, setOpen] = useState(false);
  // How the visitor came in: asked once, then remembered (the bar above the products changes it).
  const { create, busy } = useProject();
  const [entry, setEntry] = useState<Entry | null>(loadEntry);
  const [operation, setOperation] = useState<Answers | null>(() => (loadEntry()?.mode === "skip" ? null : loadAnswers()));
  const [asking, setAsking] = useState(false);
  const [making, setMaking] = useState(false);
  const [resume, setResume] = useState<string | null>(null);
  const ready = !loading && !error && !!catalog?.products.length;
  useEffect(() => {
    if (ready && entry === null) setAsking(true);
  }, [ready, entry]);
  const products = catalog?.products ?? [];
  const categories = catalog?.categories ?? [];
  const shown = useMemo(() => applyFilters(products, state), [products, state]);
  const categoryName = (id: string | null) => categories.find((c) => c.id === id)?.name;
  // The products by family, in the order of the categories, the ones without a family last (as the range of a shop).
  const groups = useMemo(() => {
    const order = categories.map((c) => c.id);
    const by = new Map<string, ProductCard[]>();
    for (const p of shown) by.set(p.category_id ?? "", [...(by.get(p.category_id ?? "") ?? []), p]);
    return [...by.entries()]
      .sort(([a], [b]) => Number(a === "") - Number(b === "") || order.indexOf(a) - order.indexOf(b))
      .map(([id, items]) => ({ id, name: (id && categoryName(id)) || "Other", items }));
  }, [shown, categories]);
  const families = categories.filter((c) => c.count > 0);
  const active = activeCount(state);
  if (loading) return <p className="catalog-empty" role="status">Reading the catalog…</p>;
  if (error)
    return (
      <div className="catalog-empty" role="alert">
        <p>{error}</p>
        <Button variant="outline" onClick={() => void reload()}>Try again</Button>
      </div>
    );
  if (!products.length)
    return (
      <div className="catalog-empty">
        <PackageSearch size={34} strokeWidth={1.3} />
        <h2>No product yet</h2>
        <p>{catalog?.can_manage ? "Add the first product in the Catalog tab." : "The catalog is being prepared."}</p>
      </div>
    );
  return (
    <div className="catalog-browse">
      <EntryDialog
        open={asking}
        onOpenChange={(next) => {
          setAsking(next);
          // Closed without an answer: asked no more, the bar offers the questions.
          if (!next && !loadEntry()) {
            saveEntry({ mode: "skip" });
            setEntry({ mode: "skip" });
          }
        }}
        onDone={(done, answers) => {
          setEntry(done);
          setOperation(answers);
          setResume(null);
        }}
        onNewProject={() => {
          setAsking(false);
          setMaking(true);
        }}
        resume={resume}
      />
      <CreateProjectDialog
        open={making}
        onOpenChange={setMaking}
        busy={busy}
        create={create}
        onCreated={(p) => {
          setMaking(false);
          setResume(p.id);
          setAsking(true);
        }}
      />
      <aside className={`catalog-sidebar ${open ? "is-open" : ""}`} aria-label="Filters">
        <div className="catalog-sidebar-head">
          <strong>Filters</strong>
          <Button variant="ghost" size="sm" className="catalog-sidebar-close" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
        <FilterPanel products={products} categories={categories} specs={catalog?.specs ?? []} state={state} onChange={setState} />
      </aside>
      <section className="catalog-results" aria-label="Products">
        <header className="catalog-intro">
          <span className="catalog-eyebrow">The range</span>
          <h2>Browse by category</h2>
          <p>
            {families.length
              ? `Our full range in ${families.length} ${families.length === 1 ? "family" : "families"}: ${families.map((c) => c.name).join(", ")}.`
              : `${products.length} ${products.length === 1 ? "product" : "products"} and services.`}
          </p>
        </header>
        <div className="catalog-toolbar">
          <label className="catalog-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search products, models, specifications…"
              aria-label="Search the catalog"
              value={state.q}
              onChange={(e) => setState({ ...state, q: e.target.value })}
            />
          </label>
          <Button variant="outline" size="sm" className="catalog-filter-toggle" onClick={() => setOpen(true)}>
            <SlidersHorizontal size={15} /> Filters{active > 0 ? ` (${active})` : ""}
          </Button>
          <Select
            aria-label="Sort"
            className="catalog-sort"
            value={state.sort}
            onValueChange={(sort) => setState({ ...state, sort: sort as FilterState["sort"] })}
            options={[
              { value: "name", label: "Name A–Z" },
              { value: "recent", label: "Recently updated" },
            ]}
          />
        </div>
        <p className="catalog-count-line" role="status">
          {shown.length} of {products.length} {products.length === 1 ? "product" : "products"}
        </p>
        {entry && <OperationBar entry={entry} answers={operation} onEdit={() => setAsking(true)} />}
        <SkuHint specs={catalog?.specs ?? []} state={state} onChange={setState} />
        <Chips state={state} categories={categories} onChange={setState} />
        {shown.length && groups.length > 1 ? (
          groups.map((g) => (
            <section key={g.id || "other"} className="catalog-family" aria-label={g.name}>
              <h2>
                {g.name} <small>({g.items.length})</small>
              </h2>
              <div className="catalog-grid">
                {g.items.map((p) => (
                  <ProductTile key={p.id} product={p} />
                ))}
              </div>
            </section>
          ))
        ) : shown.length ? (
          <div className="catalog-grid">
            {shown.map((p) => (
              <ProductTile key={p.id} product={p} category={categoryName(p.category_id)} />
            ))}
          </div>
        ) : (
          <div className="catalog-empty">
            <PackageSearch size={34} strokeWidth={1.3} />
            <h2>Nothing matches</h2>
            <p>Remove a filter or change the search.</p>
            <Button variant="outline" onClick={() => setState({ ...emptyFilters, sort: state.sort })}>
              Clear search and filters
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
