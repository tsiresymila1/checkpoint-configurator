/** The specs matrix: the specifications products can fill, grouped under the headings of the shop's filters. */
export type SpecSection = "performance" | "size" | "selectivity" | "product_type" | "other";
export type SpecKind = "choice" | "number" | "text";
export type Spec = {
  id: string;
  name: string;
  section: SpecSection;
  kind: SpecKind;
  unit: string;
  options: string[];
  filterable: boolean;
  position: number;
};

export const SECTIONS: { id: SpecSection; label: string; hint: string }[] = [
  { id: "performance", label: "Performance", hint: "What it withstands or delivers: impact rating, capacity, temperature range" },
  { id: "size", label: "Size", hint: "Dimensions and weight" },
  { id: "selectivity", label: "Selectivity", hint: "Access to each pallet or item: levels, depth, lane type" },
  { id: "product_type", label: "Product type", hint: "The kind of load it is made for (the SKU wizard knows it)" },
  { id: "other", label: "Other", hint: "Material, finish, options…" },
];
export const sectionLabel = (id: SpecSection) => SECTIONS.find((s) => s.id === id)?.label ?? "Other";
export const sectionOrder = (id: SpecSection) => Math.max(0, SECTIONS.findIndex((s) => s.id === id));
export const KIND_LABEL: Record<SpecKind, string> = { choice: "Choice", number: "Number", text: "Text" };

/** The specs in the order of the matrix: by section, then by position. */
export function inMatrixOrder(specs: Spec[]): Spec[] {
  return [...specs].sort(
    (a, b) => sectionOrder(a.section) - sectionOrder(b.section) || a.position - b.position || a.name.localeCompare(b.name),
  );
}
