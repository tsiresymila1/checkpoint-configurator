import { useMemo, useState } from "react";
import { Link } from "react-router";
import { PackageSearch, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { CatalogImage } from "./catalog-image";
import { FilterPanel } from "./filter-panel";
import { activeCount, applyFilters, emptyFilters, type FilterState } from "./filters";
import type { Category, ProductCard } from "./types";
import { useCatalog } from "./use-catalog";

export function ProductTile({ product, category }: { product: ProductCard; category?: string }) {
  return (
    <Link to={`/solution-browser/p/${product.slug}`} className="catalog-card">
      <span className="catalog-card-image">
        {product.cover ? <CatalogImage fileId={product.cover} alt="" /> : <PackageSearch size={30} strokeWidth={1.3} />}
      </span>
      <span className="catalog-card-body">
        {(product.eyebrow || category) && <small>{product.eyebrow || category}</small>}
        <strong>{product.name}</strong>
        {product.tagline && <span className="catalog-card-tagline">{product.tagline}</span>}
        <span className="catalog-card-meta">
          {product.kind === "service" && <em>Service</em>}
          {product.models.length > 0 && <em>{product.models.length} models</em>}
        </span>
      </span>
    </Link>
  );
}

/** Active filters as chips, each removable: what the shop is showing, at a glance. */
function Chips({ state, categories, onChange }: { state: FilterState; categories: Category[]; onChange: (s: FilterState) => void }) {
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (state.kind) chips.push({ key: "kind", label: state.kind === "service" ? "Services" : "Products", clear: () => onChange({ ...state, kind: "" }) });
  if (state.category)
    chips.push({
      key: "category",
      label: categories.find((c) => c.id === state.category)?.name ?? "Category",
      clear: () => onChange({ ...state, category: "" }),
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
  const products = catalog?.products ?? [];
  const categories = catalog?.categories ?? [];
  const shown = useMemo(() => applyFilters(products, state), [products, state]);
  const categoryName = (id: string | null) => categories.find((c) => c.id === id)?.name;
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
      <aside className={`catalog-sidebar ${open ? "is-open" : ""}`} aria-label="Filters">
        <div className="catalog-sidebar-head">
          <strong>Filters</strong>
          <Button variant="ghost" size="sm" className="catalog-sidebar-close" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
        <FilterPanel products={products} categories={categories} state={state} onChange={setState} />
      </aside>
      <section className="catalog-results" aria-label="Products">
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
        <Chips state={state} categories={categories} onChange={setState} />
        {shown.length ? (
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
