import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, PackageSearch, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import CreateProjectDialog from "@/features/projects/create-project-dialog";
import { useProject } from "@/features/projects/project-provider";
import { EntryDialog, OperationBar } from "./browse-entry";
import { asTemplates, FitBadge, OperationFilters, RecommendedPanel, scoreIndex, StoragePicker, useFitTemplates } from "./browse-fit";
import { handlesLoads, isEquipmentCategory, isStorage, lengthOf, loadsOf, splitList, textOf, worksWith } from "./compat";
import { formatFeet } from "./units";
import { CatalogImage } from "./catalog-image";
import { evaluate, startAnswers, type Answers, type Scored } from "./fit/engine";
import { answersFromProject, projectLoads } from "./find-project";
import { loadAnswers, loadEntry, saveAnswers, saveEntry, type Entry } from "./find-store";
import { FilterPanel } from "./filter-panel";
import { activeCount, applyFilters, emptyFilters, type FilterState } from "./filters";
import type { Category, ProductCard } from "./types";
import { SkuHint } from "./sku-hint";
import { useCatalog } from "./use-catalog";

const MODELS_SHOWN = 3;
const SPECS_SHOWN = 3;

/** A product in the grid: its picture, its use-case label, name and tagline, its first specifications and models. */
export function ProductTile({ product, category, fit, note }: { product: ProductCard; category?: string; fit?: Scored; note?: string }) {
  const specs = product.attributes.slice(0, SPECS_SHOWN);
  return (
    <Link to={`/solution-browser/p/${product.slug}`} className={`catalog-card ${fit?.excluded.length ? "is-out" : ""}`}>
      <span className="catalog-card-image">
        {product.cover ? <CatalogImage fileId={product.cover} alt="" /> : <PackageSearch size={30} strokeWidth={1.3} />}
        {product.kind === "service" && <em className="catalog-card-badge">Service</em>}
        {fit && <FitBadge fit={fit} />}
      </span>
      <span className="catalog-card-body">
        {(product.eyebrow || category) && <small>{product.eyebrow || category}</small>}
        <strong>{product.name}</strong>
        {product.tagline && <span className="catalog-card-tagline">{product.tagline}</span>}
        {note && <span className="catalog-card-note">{note}</span>}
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
  const [withDrafts, setWithDrafts] = useState(false);
  const { catalog, error, loading, reload } = useCatalog(withDrafts);
  const fitRows = useFitTemplates(withDrafts);
  const [state, setState] = useState<FilterState>(emptyFilters);
  const [open, setOpen] = useState(false);
  // How the visitor came in: asked once, then remembered (the bar above the products changes it).
  const { create, busy, project, projects, select } = useProject();
  const [importing, setImporting] = useState("");
  const [importNote, setImportNote] = useState("");
  // The SKU Wizard products of the project chosen to fill the answers (all of them when the project is imported).
  const skus = useMemo(() => projectLoads(project?.tool_settings), [project?.tool_settings]);
  const [skuPick, setSkuPick] = useState<string[]>([]);
  const [skusOf, setSkusOf] = useState("");
  useEffect(() => {
    // Another project: all of its SKUs are chosen to start with.
    if (project?.id && project.id !== skusOf) {
      setSkusOf(project.id);
      setSkuPick(skus.map((s) => s.id));
    }
  }, [project?.id, skus, skusOf]);
  const [entry, setEntry] = useState<Entry | null>(loadEntry);
  // The operation: the answers of the questions, kept in the browser. They only count once the visitor has given them.
  const [answers, setAnswers] = useState<Answers>(loadAnswers);
  const [tagged, setTagged] = useState<string[]>([]);
  const [hideOut, setHideOut] = useState(false);
  // The storage systems chosen: the equipment shown is the one that works with them.
  const [storagePick, setStoragePick] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [making, setMaking] = useState(false);
  const [resume, setResume] = useState<string | null>(null);
  const ready = !loading && !error && !!catalog;
  useEffect(() => {
    if (ready && entry === null) setAsking(true);
  }, [ready, entry]);
  const products = catalog?.products ?? [];
  const categories = catalog?.categories ?? [];
  const engaged = entry !== null && entry.mode !== "skip";
  const templates = useMemo(() => asTemplates(fitRows ?? []), [fitRows]);
  const result = useMemo(() => (engaged && templates.length ? evaluate(answers, templates) : null), [engaged, templates, answers]);
  const fitById = useMemo(() => scoreIndex(result), [result]);
  const matched = useMemo(() => {
    const list = applyFilters(products, state);
    if (state.sort !== "match" || !fitById.size) return list;
    // The templates that suit the operation come first (the best on top, the ones it leaves out last), then the rest.
    const rank = (p: ProductCard) => {
      const x = fitById.get(p.id);
      return x ? (x.excluded.length ? 1 : 0) : 2;
    };
    return [...list].sort(
      (a, b) => rank(a) - rank(b) || (fitById.get(b.id)?.score ?? 0) - (fitById.get(a.id)?.score ?? 0) || (fitById.get(b.id)?.raw ?? 0) - (fitById.get(a.id)?.raw ?? 0) || a.name.localeCompare(b.name),
    );
  }, [products, state, fitById]);
  const machine = (p: ProductCard) => isEquipmentCategory(categories.find((c) => c.id === p.category_id)?.name);
  const storages = useMemo(() => products.filter((p) => p.kind === "product" && !machine(p) && isStorage(p)), [products, categories]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = useMemo(() => storages.filter((s) => storagePick.includes(s.id)), [storages, storagePick]);
  const loads = useMemo(() => (engaged ? loadsOf(answers) : []), [engaged, answers]);
  // The clear height of the operation limits what can be stored and how high a machine has to reach.
  const site = useMemo(() => (engaged && Number(answers.H) > 0 ? { usableHeightM: Math.max(0, Number(answers.H) - 0.5) } : undefined), [engaged, answers.H]);
  // The unit loads ticked and the systems chosen drive the results: storage and equipment both follow them.
  const { shown, hiddenByLoads } = useMemo(() => {
    let hiddenByLoads = 0;
    const list = matched.filter((p) => {
      if (loads.length && !handlesLoads(p, loads)) {
        hiddenByLoads += 1;
        return false;
      }
      if (picked.length && machine(p) && worksWith(picked, p, site).length === 0) return false;
      return !(hideOut && fitById.get(p.id)?.excluded.length);
    });
    return { shown: list, hiddenByLoads };
  }, [matched, loads, picked, hideOut, fitById, categories, site]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The line under a card: the machines a system works with, or the systems chosen that a machine works with. */
  const noteFor = (p: ProductCard) => {
    if (machine(p)) {
      if (!picked.length) return undefined;
      const names = worksWith(picked, p, site).map((i) => picked[i].name);
      return names.length ? `Works with ${names.join(", ")}` : undefined;
    }
    const list = splitList(textOf(p, "Compatible equipment"));
    const tall = site && lengthOf(p, "Max storage height") !== null && lengthOf(p, "Max storage height")! > site.usableHeightM + 1e-6;
    const line = list.length ? `Equipment: ${list.join(", ")}` : "";
    return tall ? `${line ? line + " · " : ""}Taller than your building (${formatFeet(site!.usableHeightM)} usable)` : line || undefined;
  };
  // With an operation and templates that suit it, the shop opens on "best match" (once).
  const [matchSet, setMatchSet] = useState(false);
  useEffect(() => {
    if (!matchSet && fitById.size) {
      setMatchSet(true);
      setState((now) => ({ ...now, sort: "match" }));
    }
  }, [fitById.size, matchSet]);
  const change = (patch: Answers) => {
    const next = { ...answers, ...patch };
    setAnswers(next);
    saveAnswers(next);
    setTagged((now) => now.filter((id) => !(id in patch)));
    // Answering is taking part: the fit shows, as with a demo project.
    if (!engaged) {
      const chosen: Entry = { mode: "demo" };
      saveEntry(chosen);
      setEntry(chosen);
    }
  };
  /** A project chosen in the filters: its SKU Wizard and warehouse study become the answers (marked as from the project). */
  async function importProject(id: string) {
    setImportNote("");
    try {
      if (project?.id !== id) await select(id);
      setImporting(id);
    } catch (e) {
      setImportNote((e as Error).message || "This project could not be opened.");
    }
  }
  useEffect(() => {
    if (!importing || project?.id !== importing) return;
    setImporting("");
    const ids = skus.map((s) => s.id);
    setSkuPick(ids);
    const found = answersFromProject(project.tool_settings, ids);
    if (!Object.keys(found.patch).length) {
      setImportNote("This project has no SKU Wizard product or warehouse study yet.");
      return;
    }
    change(found.patch);
    setTagged(Object.keys(found.patch));
    const chosen: Entry = { mode: "project", project: project.name };
    saveEntry(chosen);
    setEntry(chosen);
    setImportNote(`${Object.keys(found.patch).length} answers imported from “${project.name}”.`);
  }, [importing, project]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The SKUs chosen change the answers at once: a tote SKU taken off takes the totes off. */
  function chooseSkus(ids: string[]) {
    setSkuPick(ids);
    const found = answersFromProject(project?.tool_settings, ids);
    if (!Object.keys(found.patch).length) return;
    change(found.patch);
    setTagged(Object.keys(found.patch));
  }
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
  // The questions are asked on the first visit even when no product is published yet.
  const dialogs = (
    <>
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
      onDone={(done, given) => {
        setEntry(done);
        if (given) {
          setAnswers(given);
          setTagged([]);
        }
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
    </>
  );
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
      <>
      {dialogs}
      {entry && <OperationBar entry={entry} answers={engaged ? answers : null} onEdit={() => setAsking(true)} />}
      <div className="catalog-empty">
        <PackageSearch size={34} strokeWidth={1.3} />
        <h2>No product yet</h2>
        <p>{catalog?.can_manage ? "Add the first product in the Catalog tab, or include the drafts to see what is waiting to be published." : "The catalog is being prepared."}</p>
        {catalog?.can_manage && !withDrafts && (
          <Button variant="outline" onClick={() => setWithDrafts(true)}>
            Include drafts
          </Button>
        )}
      </div>
      </>
    );
  return (
    <div className="catalog-browse">
      {dialogs}
      <aside className={`catalog-sidebar ${open ? "is-open" : ""}`} aria-label="Filters">
        <div className="catalog-sidebar-head">
          <strong>Filters</strong>
          <Button variant="ghost" size="sm" className="catalog-sidebar-close" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
        <OperationFilters
          answers={answers}
          onChange={change}
          onReset={() => {
            const fresh = startAnswers();
            setAnswers(fresh);
            saveAnswers(fresh);
            setTagged([]);
          }}
          tagged={tagged}
          setTagged={setTagged}
          project={project}
          projects={projects}
          onImport={(id) => void importProject(id)}
          importing={!!importing}
          note={importNote}
          skus={skus}
          skuPick={skuPick}
          onSkuPick={chooseSkus}
        />
        <StoragePicker
          storages={storages}
          picked={storagePick}
          onToggle={(id) => setStoragePick((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))}
          onClear={() => setStoragePick([])}
        />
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
              ...(fitById.size ? [{ value: "match", label: "Best match for my operation" }] : []),
              { value: "name", label: "Name A–Z" },
              { value: "recent", label: "Recently updated" },
            ]}
          />
        </div>
        <p className="catalog-count-line" role="status">
          {shown.length} of {products.length} {products.length === 1 ? "product" : "products"}
        </p>
        {(loads.length > 0 || picked.length > 0) && (
          <p className="catalog-drivers" role="status">
            {loads.length > 0 && (
              <span>
                Unit loads: <b>{loads.join(", ")}</b>
                {hiddenByLoads > 0 ? ` · ${hiddenByLoads} hidden that handle other loads` : ""}
              </span>
            )}
            {picked.length > 0 && (
              <span>
                Equipment for: <b>{picked.map((s) => s.name).join(", ")}</b>
                {!shown.some((p) => machine(p)) ? " · no machine of the catalog works with it for now" : ""}
              </span>
            )}
          </p>
        )}
        <div className="catalog-results-options">
          {fitById.size > 0 && (
            <label className="catalog-check">
              <input type="checkbox" checked={hideOut} onChange={(e) => setHideOut(e.target.checked)} />
              <span>Hide the templates that do not suit my operation</span>
            </label>
          )}
          {catalog?.can_manage && (
            <label className="catalog-check">
              <input type="checkbox" checked={withDrafts} onChange={(e) => setWithDrafts(e.target.checked)} />
              <span>Include drafts (managers only)</span>
            </label>
          )}
        </div>
        {entry && <OperationBar entry={entry} answers={engaged ? answers : null} onEdit={() => setAsking(true)} />}
        {result && fitRows && <RecommendedPanel result={result} answers={answers} rows={fitRows} />}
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
                  <ProductTile key={p.id} product={p} fit={fitById.get(p.id)} note={noteFor(p)} />
                ))}
              </div>
            </section>
          ))
        ) : shown.length ? (
          <div className="catalog-grid">
            {shown.map((p) => (
              <ProductTile key={p.id} product={p} category={categoryName(p.category_id)} fit={fitById.get(p.id)} note={noteFor(p)} />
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
