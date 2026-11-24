import type { Attribute, ProductCard } from "./types";

/** The filters of the shop. Everything here is computed from the products: a specification that several
 *  products share (a material, a weight) becomes a filter by itself, like on an e-commerce site. */
export type FilterState = {
  q: string;
  category: string;
  kind: "" | "product" | "service";
  tags: string[];
  /** Chosen values of a specification (any of them), by label. */
  choices: Record<string, string[]>;
  /** Minimum and maximum of a numeric specification, by label. */
  ranges: Record<string, [number | null, number | null]>;
  sort: "name" | "recent";
};
export const emptyFilters: FilterState = { q: "", category: "", kind: "", tags: [], choices: {}, ranges: {}, sort: "name" };

export type Facet = {
  label: string;
  kind: "choice" | "range";
  unit: string;
  min: number;
  max: number;
  options: { value: string; count: number }[];
};

const MAX_CHOICES = 40;
const key = (text: string) => text.trim().toLocaleLowerCase();

/** The number in a value ("5.3", "6,000", "-20"), or null for a text. */
export function numeric(value: string): number | null {
  const text = value.trim().replace(/,(?=\d{3}(?:\D|$))/g, "");
  return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : null;
}

const valueOf = (product: ProductCard, label: string): Attribute | undefined =>
  product.attributes.find((a) => key(a.label) === key(label));

function haystack(product: ProductCard) {
  return [
    product.name,
    product.eyebrow,
    product.tagline,
    product.tags.join(" "),
    product.models.join(" "),
    product.attributes.map((a) => `${a.label} ${a.value}`).join(" "),
  ]
    .join(" ")
    .toLocaleLowerCase();
}

type Skip = { category?: boolean; kind?: boolean; tags?: boolean; label?: string };

/** Does a product pass the filters? `skip` leaves one filter out (to count what each of its options would give). */
export function matches(product: ProductCard, state: FilterState, skip: Skip = {}): boolean {
  const words = key(state.q).split(/\s+/).filter(Boolean);
  if (words.length) {
    const text = haystack(product);
    if (!words.every((w) => text.includes(w))) return false;
  }
  if (!skip.category && state.category && product.category_id !== state.category) return false;
  if (!skip.kind && state.kind && product.kind !== state.kind) return false;
  if (!skip.tags && state.tags.length && !state.tags.every((t) => product.tags.some((p) => key(p) === key(t)))) return false;
  for (const [label, chosen] of Object.entries(state.choices)) {
    if (!chosen.length || (skip.label && key(skip.label) === key(label))) continue;
    const found = valueOf(product, label);
    if (!found || !chosen.some((c) => key(c) === key(found.value))) return false;
  }
  for (const [label, [min, max]] of Object.entries(state.ranges)) {
    if ((min === null && max === null) || (skip.label && key(skip.label) === key(label))) continue;
    const found = valueOf(product, label);
    const n = found ? numeric(found.value) : null;
    if (n === null || (min !== null && n < min) || (max !== null && n > max)) return false;
  }
  return true;
}

export function applyFilters(products: ProductCard[], state: FilterState): ProductCard[] {
  const shown = products.filter((p) => matches(p, state));
  return shown.sort(
    state.sort === "recent"
      ? (a, b) => b.updated_at - a.updated_at || a.name.localeCompare(b.name)
      : (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** The filters the products offer: a specification becomes a choice list (2 to 40 different values) or a
 *  range (numbers). A specification every product has with the same value filters nothing: it is left out. */
export function buildFacets(products: ProductCard[]): Facet[] {
  const byLabel = new Map<string, { label: string; unit: string; values: Map<string, string> }>();
  for (const product of products)
    for (const a of product.attributes) {
      const entry = byLabel.get(key(a.label)) ?? { label: a.label, unit: a.unit, values: new Map() };
      if (!entry.unit && a.unit) entry.unit = a.unit;
      if (!entry.values.has(key(a.value))) entry.values.set(key(a.value), a.value);
      byLabel.set(key(a.label), entry);
    }
  const facets: Facet[] = [];
  for (const { label, unit, values } of byLabel.values()) {
    if (values.size < 2) continue;
    const numbers = [...values.values()].map(numeric);
    if (numbers.every((n) => n !== null)) {
      const list = numbers as number[];
      facets.push({ label, kind: "range", unit, min: Math.min(...list), max: Math.max(...list), options: [] });
    } else if (values.size <= MAX_CHOICES) {
      facets.push({
        label,
        kind: "choice",
        unit,
        min: 0,
        max: 0,
        options: [...values.values()]
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map((value) => ({ value, count: 0 })),
      });
    }
  }
  return facets.sort((a, b) => a.label.localeCompare(b.label));
}

/** The options of a choice filter with what each would give next to the other filters in place. */
export function countChoices(products: ProductCard[], state: FilterState, facet: Facet) {
  const rest = products.filter((p) => matches(p, state, { label: facet.label }));
  return facet.options.map((o) => ({
    value: o.value,
    count: rest.filter((p) => {
      const found = valueOf(p, facet.label);
      return !!found && key(found.value) === key(o.value);
    }).length,
  }));
}

export function countTags(products: ProductCard[], state: FilterState) {
  const rest = products.filter((p) => matches(p, state, { tags: true }));
  const counts = new Map<string, { value: string; count: number }>();
  for (const p of products)
    for (const tag of p.tags) if (!counts.has(key(tag))) counts.set(key(tag), { value: tag, count: 0 });
  for (const p of rest) for (const tag of new Set(p.tags.map(key))) counts.get(tag)!.count += 1;
  return [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function countCategories(products: ProductCard[], state: FilterState) {
  const counts = new Map<string, number>();
  for (const p of products.filter((p) => matches(p, state, { category: true })))
    if (p.category_id) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
  return counts;
}

export function countKinds(products: ProductCard[], state: FilterState) {
  const rest = products.filter((p) => matches(p, state, { kind: true }));
  return { product: rest.filter((p) => p.kind === "product").length, service: rest.filter((p) => p.kind === "service").length };
}

/** How many filters are in place (the search text not counted). */
export function activeCount(state: FilterState) {
  return (
    (state.category ? 1 : 0) +
    (state.kind ? 1 : 0) +
    state.tags.length +
    Object.values(state.choices).reduce((n, v) => n + v.length, 0) +
    Object.values(state.ranges).filter(([a, b]) => a !== null || b !== null).length
  );
}
