import { useMemo } from "react";
import { PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProject } from "@/features/projects/project-provider";
import type { FilterState } from "./filters";
import { LOAD_LABEL, suggestFor, unitLoadsOf } from "./sku-link";
import type { Spec } from "./specs";

/** When the project open in the app has products in its SKU Wizard, offer to show the solutions made for them:
 *  the "Product type" filter, filled from what the wizard knows. Nothing is shown without a project or a SKU. */
export function SkuHint({ specs, state, onChange, compact }: { specs: Spec[]; state: FilterState; onChange: (next: FilterState) => void; compact?: boolean }) {
  const { project } = useProject();
  const saved = project?.tool_settings.pallet;
  const { products, loads } = useMemo(() => unitLoadsOf(saved), [saved]);
  const suggestion = useMemo(() => suggestFor(loads, specs), [loads, specs]);
  if (!project || !products || !suggestion) return null;
  const chosen = state.choices[suggestion.spec.name] ?? [];
  const applied = suggestion.options.every((o) => chosen.includes(o)) && chosen.length === suggestion.options.length;
  if (compact) {
    const next = applied ? [] : suggestion.options;
    return (
      <Button
        variant={applied ? "secondary" : "outline"}
        size="sm"
        className="catalog-sku-inline"
        title={`From the SKU Wizard: ${products} ${products === 1 ? "product" : "products"} on ${loads.map((l) => LOAD_LABEL[l]).join(", ")}`}
        onClick={() => onChange({ ...state, choices: { ...state.choices, [suggestion.spec.name]: next } })}
      >
        <PackageCheck size={14} /> {applied ? "Your SKUs: on" : `Your SKUs: ${suggestion.options.join(" / ")}`}
      </Button>
    );
  }
  return (
    <aside className="catalog-sku-hint" aria-label="From the SKU Wizard">
      <PackageCheck size={20} strokeWidth={1.5} />
      <p>
        <strong>
          Your SKUs: {products} {products === 1 ? "product" : "products"} on {loads.map((l) => LOAD_LABEL[l]).join(", ")}
        </strong>
        {suggestion.unmatched.length > 0 && (
          <span>The matrix has no “{suggestion.unmatched.map((l) => LOAD_LABEL[l]).join("”, “")}” option yet.</span>
        )}
      </p>
      {applied ? (
        <Button variant="ghost" size="sm" onClick={() => onChange({ ...state, choices: { ...state.choices, [suggestion.spec.name]: [] } })}>
          Remove the filter
        </Button>
      ) : (
        <Button size="sm" onClick={() => onChange({ ...state, choices: { ...state.choices, [suggestion.spec.name]: suggestion.options } })}>
          Show {suggestion.options.join(" / ")}
        </Button>
      )}
    </aside>
  );
}
