import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  buildFacets,
  countCategories,
  countChoices,
  countKinds,
  countTags,
  type FilterState,
} from "./filters";
import { sectionLabel, type Spec } from "./specs";
import type { Category, ProductCard } from "./types";

const TAGS_SHOWN = 10;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="catalog-filter-group" open>
      <summary>
        {title}
        <ChevronDown size={14} />
      </summary>
      <div className="catalog-filter-body">{children}</div>
    </details>
  );
}

/** The filters of the shop: type, category, tags, then one filter per specification the products tell apart by. */
export function FilterPanel({
  products,
  categories,
  specs,
  state,
  onChange,
}: {
  products: ProductCard[];
  categories: Category[];
  specs: Spec[];
  state: FilterState;
  onChange: (next: FilterState) => void;
}) {
  const facets = useMemo(() => buildFacets(products, specs), [products, specs]);
  const kinds = countKinds(products, state);
  const perCategory = countCategories(products, state);
  const tags = countTags(products, state);
  const [moreTags, setMoreTags] = useState(false);
  const shownTags = moreTags ? tags : tags.filter((t, i) => i < TAGS_SHOWN || state.tags.includes(t.value));
  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  const hasKinds = products.some((p) => p.kind === "service") && products.some((p) => p.kind === "product");
  return (
    <div className="catalog-filters">
      {hasKinds && (
        <Group title="Type">
          {(
            [
              ["", "All", kinds.product + kinds.service],
              ["product", "Products", kinds.product],
              ["service", "Services", kinds.service],
            ] as const
          ).map(([value, label, count]) => (
            <label key={value || "all"} className="catalog-check">
              <input type="radio" name="catalog-kind" checked={state.kind === value} onChange={() => onChange({ ...state, kind: value })} />
              <span>{label}</span>
              <small>{count}</small>
            </label>
          ))}
        </Group>
      )}
      {categories.some((c) => c.count > 0) && (
        <Group title="Category">
          <label className="catalog-check">
            <input type="radio" name="catalog-category" checked={!state.category} onChange={() => onChange({ ...state, category: "" })} />
            <span>All categories</span>
          </label>
          {categories
            .filter((c) => c.count > 0)
            .map((c) => (
              <label key={c.id} className="catalog-check">
                <input
                  type="radio"
                  name="catalog-category"
                  checked={state.category === c.id}
                  disabled={!perCategory.get(c.id) && state.category !== c.id}
                  onChange={() => onChange({ ...state, category: c.id })}
                />
                <span>{c.name}</span>
                <small>{perCategory.get(c.id) ?? 0}</small>
              </label>
            ))}
        </Group>
      )}
      {tags.length > 0 && (
        <Group title="Tags">
          {shownTags.map((t) => (
            <label key={t.value} className="catalog-check">
              <input
                type="checkbox"
                checked={state.tags.includes(t.value)}
                disabled={!t.count && !state.tags.includes(t.value)}
                onChange={() => onChange({ ...state, tags: toggle(state.tags, t.value) })}
              />
              <span>{t.value}</span>
              <small>{t.count}</small>
            </label>
          ))}
          {tags.length > TAGS_SHOWN && (
            <button type="button" className="catalog-link-button" onClick={() => setMoreTags((v) => !v)}>
              {moreTags ? "Show fewer" : `Show all ${tags.length}`}
            </button>
          )}
        </Group>
      )}
      {facets.map((facet, at) => (
        <div key={facet.label} className="catalog-facet">
          {(at === 0 || facets[at - 1].section !== facet.section) && <h3 className="catalog-filter-section">{sectionLabel(facet.section)}</h3>}
          {facet.kind === "range" ? (
          <Group title={facet.unit ? `${facet.label} (${facet.unit})` : facet.label}>
            <div className="catalog-range">
              {([0, 1] as const).map((i) => (
                <input
                  key={i}
                  type="number"
                  inputMode="decimal"
                  aria-label={`${facet.label} ${i === 0 ? "minimum" : "maximum"}`}
                  placeholder={String(i === 0 ? facet.min : facet.max)}
                  min={facet.min}
                  max={facet.max}
                  value={state.ranges[facet.label]?.[i] ?? ""}
                  onChange={(e) => {
                    const pair: [number | null, number | null] = [...(state.ranges[facet.label] ?? [null, null])] as [number | null, number | null];
                    pair[i] = e.target.value === "" || Number.isNaN(Number(e.target.value)) ? null : Number(e.target.value);
                    onChange({ ...state, ranges: { ...state.ranges, [facet.label]: pair } });
                  }}
                />
              ))}
            </div>
          </Group>
        ) : (
          <Group title={facet.label}>
            {countChoices(products, state, facet).map((o) => {
              const chosen = state.choices[facet.label] ?? [];
              return (
                <label key={o.value} className="catalog-check">
                  <input
                    type="checkbox"
                    checked={chosen.includes(o.value)}
                    disabled={!o.count && !chosen.includes(o.value)}
                    onChange={() => onChange({ ...state, choices: { ...state.choices, [facet.label]: toggle(chosen, o.value) } })}
                  />
                  <span>{o.value}</span>
                  <small>{o.count}</small>
                </label>
              );
            })}
          </Group>
          )}
        </div>
      ))}
    </div>
  );
}
