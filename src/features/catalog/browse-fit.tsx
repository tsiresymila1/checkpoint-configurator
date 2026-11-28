import { useEffect, useState } from "react";
import { ChevronDown, PackageCheck, RotateCcw } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { fitWord, LAYERS, startAnswers, type Answers, type Fit, type Result, type Scored, type Template } from "./fit/engine";
import { answersFromProject } from "./find-project";
import type { SkuLoad } from "./find-loads";
import { Questions } from "./find-questions";
import { Kpis, Recommended, type TemplateMeta } from "./find-results";
import type { ProductCard } from "./types";

export type FitRow = { id: string; slug: string; name: string; blurb: string; eyebrow: string; cover: string; status: "draft" | "published"; fit: Fit };

const usable = (r: FitRow) =>
  !!r.fit && r.fit.layer in LAYERS && Array.isArray(r.fit.gates) && Array.isArray(r.fit.rules) && typeof r.fit.rate === "number";

/** The templates with the rules that say when they suit an operation (null while they are read). */
export function useFitTemplates(drafts: boolean): FitRow[] | null {
  const [rows, setRows] = useState<FitRow[] | null>(null);
  useEffect(() => {
    let live = true;
    api<FitRow[]>(`/catalog/fit/templates${drafts ? "?drafts=true" : ""}`)
      .then((list) => live && setRows(list.filter(usable)))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [drafts]);
  return rows;
}

export const asTemplates = (rows: FitRow[]): Template[] => rows.map((r) => ({ id: r.id, name: r.name, blurb: r.blurb, fit: r.fit }));

/** Every template scored for the operation, by id. */
export function scoreIndex(result: Result | null): Map<string, Scored> {
  const index = new Map<string, Scored>();
  for (const list of Object.values(result?.layers ?? {})) for (const x of list ?? []) index.set(x.template.id, x);
  return index;
}

const tone = (score: number) => (score >= 70 ? "hi" : score >= 50 ? "md" : "lo");

/** How well a template suits the operation, on its card: the score, or why it is left out. */
export function FitBadge({ fit }: { fit: Scored }) {
  if (fit.excluded.length)
    return (
      <em className="catalog-card-fit is-out" title={fit.excluded.map((e) => e.label).join(" · ")}>
        Does not suit
      </em>
    );
  return (
    <em className={`catalog-card-fit is-${tone(fit.score)}`} title={fit.hits.map((h) => `${h.points > 0 ? "+" : ""}${h.points} ${h.label}`).join(" · ")}>
      {fit.score} · {fitWord(fit.score)}
    </em>
  );
}

/** The questions about the operation, as the first filters of the shop: what the visitor says drives the fit of the
 *  templates. A project brings the answers its SKU Wizard and warehouse study already hold. */
export function OperationFilters({
  answers,
  onChange,
  onReset,
  tagged,
  setTagged,
  project,
  projects,
  onImport,
  importing,
  note,
  skus,
  skuPick,
  onSkuPick,
}: {
  answers: Answers;
  onChange: (patch: Answers) => void;
  onReset: () => void;
  tagged: string[];
  setTagged: (ids: string[]) => void;
  project: { id?: string; name: string; tool_settings?: Record<string, any> } | null;
  /** The projects to choose from: choosing one reads its SKU Wizard and warehouse study into the answers. */
  projects: { id: string; name: string; zoho_link?: unknown }[];
  onImport: (id: string) => void;
  importing: boolean;
  note: string;
  /** The SKU Wizard products of the project, and the ones chosen to fill the answers. */
  skus: SkuLoad[];
  skuPick: string[];
  onSkuPick: (ids: string[]) => void;
}) {
  const fromProject = answersFromProject(project?.tool_settings, skuPick);
  const hasData = !!project && fromProject.lines.length > 0;
  const applied = hasData && Object.keys(fromProject.patch).every((k) => answers[k] === fromProject.patch[k]);
  return (
    <div className="catalog-filters catalog-operation-filters">
      <details className="catalog-filter-group" open>
        <summary>
          Your operation
          <ChevronDown size={14} />
        </summary>
        <div className="catalog-filter-body">
          <div className="catalog-import">
            <label>
              <span>Project</span>
              <select value={project?.id ?? ""} disabled={importing} onChange={(e) => e.target.value && onImport(e.target.value)} aria-label="Project to import the SKU and warehouse data from">
                <option value="" disabled>
                  Choose a project…
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.zoho_link ? " (Zoho)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <small role="status">{importing ? "Reading the project…" : note || "Its SKU Wizard and warehouse study fill the answers below."}</small>
            {skus.length > 0 && (
              <fieldset className="catalog-skus">
                <legend>
                  SKUs to import <span>{skuPick.length} of {skus.length}</span>
                </legend>
                <div className="catalog-skus-actions">
                  <button type="button" className="catalog-link-button" onClick={() => onSkuPick(skus.map((s) => s.id))}>
                    All
                  </button>
                  <button type="button" className="catalog-link-button" onClick={() => onSkuPick([])}>
                    None
                  </button>
                </div>
                <ul>
                  {skus.map((s) => (
                    <li key={s.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={skuPick.includes(s.id)}
                          onChange={(e) => onSkuPick(e.target.checked ? [...skuPick, s.id] : skuPick.filter((id) => id !== s.id))}
                        />
                        <span>
                          <b>{s.name}</b>
                          <small>
                            {s.sku ? `${s.sku} · ` : ""}
                            {s.packaging === "tote" ? "tote" : s.packaging === "bag" ? "bag" : "carton"} · {Math.round(s.weight).toLocaleString("en-CA")} kg · {(s.height / 1000).toFixed(2)} m
                          </small>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                {skuPick.length === 0 && <small className="is-warn">Choose at least one SKU to fill the answers from the SKU Wizard.</small>}
              </fieldset>
            )}
          </div>
          {hasData && (
            <div className="catalog-sku-hint" role="status">
              <PackageCheck size={20} strokeWidth={1.5} />
              <p>
                <strong>From the project “{project!.name}”</strong>
                {fromProject.lines.map((l) => (
                  <span key={l}>{l}</span>
                ))}
              </p>
              {applied ? (
                <small>Applied</small>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    onChange(fromProject.patch);
                    setTagged(Object.keys(fromProject.patch));
                  }}
                >
                  Use these
                </Button>
              )}
            </div>
          )}
          <Questions answers={answers} onChange={onChange} tagged={tagged} />
          <button type="button" className="catalog-link-button catalog-operation-reset" onClick={onReset}>
            <RotateCcw size={12} /> Reset the answers
          </button>
        </div>
      </details>
    </div>
  );
}

/** The concepts that suit the operation, above the products: the best one first. */
export function RecommendedPanel({ result, answers, rows }: { result: Result; answers: Answers; rows: FitRow[] }) {
  const metas: Record<string, TemplateMeta> = Object.fromEntries(rows.map((r) => [r.id, { slug: r.slug, cover: r.cover, status: r.status }]));
  const drafts = new Set(rows.filter((r) => r.status === "draft").map((r) => r.id));
  // The templates of the best-fit concept, so the closed panel already says what suits the operation.
  const best = Object.values(result.concepts[0]?.picks ?? {}).flatMap((x) => (x ? [x.template.name] : []));
  return (
    <details className="catalog-fit-panel">
      <summary>
        <span>
          Recommended for your operation
          {best.length > 0 && <small>Best fit: {best.join(" · ")}</small>}
        </span>
        <ChevronDown size={14} />
      </summary>
      <p className="catalog-find-disclaimer" role="note">
        First-pass screening: the scores come from planning rules and the sizing is indicative. An engineer validates the solution before any quote.
      </p>
      <Kpis result={result} answers={answers} />
      <Recommended result={result} metas={metas} drafts={drafts} />
    </details>
  );
}

export { startAnswers };
export type { ProductCard };

/** The storage systems of the shop, to choose from: the equipment shown is the one that works with the systems chosen. */
export function StoragePicker({
  storages,
  picked,
  onToggle,
  onClear,
}: {
  storages: ProductCard[];
  picked: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const [all, setAll] = useState(false);
  if (!storages.length) return null;
  const list = all ? storages : storages.filter((s, i) => i < 8 || picked.includes(s.id));
  return (
    <div className="catalog-filters">
      <details className="catalog-filter-group" open>
        <summary>
          Equipment for a storage system
          <ChevronDown size={14} />
        </summary>
        <div className="catalog-filter-body">
          <p className="catalog-filter-hint">Tick a system: the handling equipment shown is the one that works with it.</p>
          {list.map((s) => (
            <label key={s.id} className="catalog-check">
              <input type="checkbox" checked={picked.includes(s.id)} onChange={() => onToggle(s.id)} />
              <span>{s.name}</span>
            </label>
          ))}
          {storages.length > list.length && (
            <button type="button" className="catalog-link-button" onClick={() => setAll(true)}>
              Show all {storages.length}
            </button>
          )}
          {picked.length > 0 && (
            <button type="button" className="catalog-link-button" onClick={onClear}>
              Clear
            </button>
          )}
        </div>
      </details>
    </div>
  );
}
