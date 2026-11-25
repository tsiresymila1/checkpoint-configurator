import { useEffect, useMemo, useState } from "react";
import { Link, useBlocker, useOutletContext } from "react-router";
import { ArrowDown, ArrowUp, Pencil, Plus, Search, Settings2, Trash2 } from "lucide-react";
import { api, json } from "@/api";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { numeric } from "./filters";
import { inMatrixOrder, KIND_LABEL, SECTIONS, sectionLabel, type Spec, type SpecKind, type SpecSection } from "./specs";
import type { Attribute, ProductCard } from "./types";
import { useCatalog } from "./use-catalog";

const key = (text: string) => text.trim().toLowerCase();

type Draft = { id: string; name: string; section: SpecSection; kind: SpecKind; unit: string; options: string; filterable: boolean };
const blankDraft: Draft = { id: "", name: "", section: "performance", kind: "choice", unit: "", options: "", filterable: true };
const toDraft = (s: Spec): Draft => ({ id: s.id, name: s.name, section: s.section, kind: s.kind, unit: s.unit, options: s.options.join("\n"), filterable: s.filterable });

/** The values of a product's specifications once the matrix cells that were edited are applied. The others stay. */
function attributesFor(product: ProductCard, specs: Spec[], edit: Record<string, string>): Attribute[] {
  const result: Attribute[] = [];
  const done = new Set<string>();
  for (const a of product.attributes) {
    const spec = specs.find((s) => key(s.name) === key(a.label));
    if (!spec) {
      result.push(a);
      continue;
    }
    done.add(spec.id);
    const value = spec.id in edit ? edit[spec.id] : a.value;
    if (value.trim()) result.push({ label: spec.name, value: value.trim(), unit: spec.kind === "number" ? spec.unit : a.unit });
  }
  for (const spec of specs)
    if (!done.has(spec.id) && edit[spec.id]?.trim())
      result.push({ label: spec.name, value: edit[spec.id].trim(), unit: spec.kind === "number" ? spec.unit : "" });
  return result;
}

/** Define the specifications of the matrix: their heading, what a value is, whether the shop filters on them. */
function SpecsDialog({
  open,
  specs,
  products,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  specs: Spec[];
  products: ProductCard[];
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Spec | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) {
      setDraft(null);
      setError("");
    }
  }, [open]);
  const ordered = useMemo(() => inMatrixOrder(specs), [specs]);
  const used = (spec: Spec) => products.filter((p) => p.attributes.some((a) => key(a.label) === key(spec.name))).length;
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const body = (d: Draft, position: number) => ({
    name: d.name,
    section: d.section,
    kind: d.kind,
    unit: d.kind === "number" ? d.unit : "",
    options: d.kind === "choice" ? d.options.split("\n") : [],
    filterable: d.filterable,
    position,
  });
  async function save() {
    if (!draft) return;
    const next = (ordered.filter((s) => s.section === draft.section).at(-1)?.position ?? -1) + 1;
    const kept = specs.find((s) => s.id === draft.id);
    const position = kept && kept.section === draft.section ? kept.position : next;
    const ok = await run(() =>
      draft.id ? api(`/catalog/specs/${draft.id}`, json(body(draft, position), "PUT")) : api("/catalog/specs", json(body(draft, position))),
    );
    if (ok) setDraft(null);
  }
  /** Swap the place of a specification with its neighbour of the same heading. */
  async function shift(spec: Spec, by: number) {
    const mates = ordered.filter((s) => s.section === spec.section);
    const other = mates[mates.indexOf(spec) + by];
    if (!other) return;
    // Positions can be equal (older rows): number the whole heading again.
    const order = mates.map((s) => s.id);
    [order[order.indexOf(spec.id)], order[order.indexOf(other.id)]] = [other.id, spec.id];
    await run(async () => {
      for (const [position, id] of order.entries()) {
        const s = specs.find((x) => x.id === id)!;
        if (s.position !== position) await api(`/catalog/specs/${s.id}`, json({ ...body(toDraft(s), position) }, "PUT"));
      }
    });
  }
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="modal catalog-specs-dialog">
          <DialogHeader>
            <DialogTitle>{draft ? (draft.id ? "Edit the specification" : "New specification") : "Specifications of the matrix"}</DialogTitle>
            <DialogDescription>
              {draft
                ? "A product fills it once; the shop uses it as a filter under its heading."
                : "Each one is a column of the matrix and, when it filters, a filter of the shop under its heading."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {draft ? (
              <form
                className="catalog-spec-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                <label className="catalog-field">
                  <span>Name</span>
                  <input autoFocus maxLength={60} placeholder="Impact rating" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
                  {draft.id && <small className="catalog-note">Renaming it renames the values in every product.</small>}
                </label>
                <div className="catalog-form-grid is-two">
                  <label className="catalog-field">
                    <span>Heading in the shop</span>
                    <Select
                      aria-label="Heading in the shop"
                      value={draft.section}
                      onValueChange={(v) => set({ section: v as SpecSection })}
                      options={SECTIONS.map((s) => ({ value: s.id, label: s.label }))}
                    />
                  </label>
                  <label className="catalog-field">
                    <span>A value is…</span>
                    <Select
                      aria-label="Kind of value"
                      value={draft.kind}
                      onValueChange={(v) => set({ kind: v as SpecKind })}
                      options={[
                        { value: "choice", label: "One of a list" },
                        { value: "number", label: "A number" },
                        { value: "text", label: "Free text" },
                      ]}
                    />
                  </label>
                </div>
                {draft.kind === "number" && (
                  <label className="catalog-field">
                    <span>Unit</span>
                    <input maxLength={20} placeholder="lb, in, kJ…" value={draft.unit} onChange={(e) => set({ unit: e.target.value })} />
                  </label>
                )}
                {draft.kind === "choice" && (
                  <label className="catalog-field">
                    <span>The options (one per line)</span>
                    <Textarea rows={5} placeholder={"Pallet\nCase / carton\nTote / bin"} value={draft.options} onChange={(e) => set({ options: e.target.value })} />
                  </label>
                )}
                <label className="catalog-check">
                  <input type="checkbox" checked={draft.filterable} onChange={(e) => set({ filterable: e.target.checked })} />
                  <span>Shown as a filter in the shop</span>
                </label>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                    Back
                  </Button>
                  <Button type="submit" disabled={busy || !draft.name.trim()}>
                    {busy ? "Saving…" : "Save"}
                  </Button>
                </DialogFooter>
              </form>
            ) : (
              <>
                {SECTIONS.map((section) => {
                  const mates = ordered.filter((s) => s.section === section.id);
                  if (!mates.length) return null;
                  return (
                    <div key={section.id} className="catalog-spec-group">
                      <h3>{section.label}</h3>
                      <ul>
                        {mates.map((spec, i) => (
                          <li key={spec.id}>
                            <span className="catalog-spec-name">
                              <strong>{spec.name}</strong>
                              <small>
                                {KIND_LABEL[spec.kind]}
                                {spec.kind === "number" && spec.unit ? ` · ${spec.unit}` : ""}
                                {spec.kind === "choice" ? ` · ${spec.options.join(", ")}` : ""}
                                {!spec.filterable ? " · not a filter" : ""}
                              </small>
                            </span>
                            <small className="catalog-spec-count">{used(spec)} {used(spec) === 1 ? "product" : "products"}</small>
                            <span className="catalog-row-tools">
                              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Move ${spec.name} up`} disabled={busy || i === 0} onClick={() => void shift(spec, -1)}>
                                <ArrowUp size={13} />
                              </Button>
                              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Move ${spec.name} down`} disabled={busy || i === mates.length - 1} onClick={() => void shift(spec, 1)}>
                                <ArrowDown size={13} />
                              </Button>
                              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Edit ${spec.name}`} onClick={() => setDraft(toDraft(spec))}>
                                <Pencil size={13} />
                              </Button>
                              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Delete ${spec.name}`} onClick={() => setRemoving(spec)}>
                                <Trash2 size={13} />
                              </Button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {!specs.length && <p className="catalog-empty-row">No specification yet.</p>}
              </>
            )}
          </DialogBody>
          {!draft && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setDraft({ ...blankDraft })}>
                <Plus size={14} /> New specification
              </Button>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(value) => !value && setRemoving(null)}
        title="Delete this specification?"
        description={`“${removing?.name ?? ""}” leaves the matrix and the filters of the shop. The products keep their values, as free specifications.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={() => {
          if (removing) void run(() => api(`/catalog/specs/${removing.id}`, { method: "DELETE" })).then(() => setRemoving(null));
        }}
      />
    </>
  );
}

/** The specs matrix: one row per product, one column per specification, to read and fill at a glance. */
export default function SpecsPage() {
  const { manager } = useOutletContext<{ manager: boolean }>();
  const { catalog, error, loading, reload } = useCatalog(true);
  const [q, setQ] = useState("");
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [defining, setDefining] = useState(false);
  const [notice, setNotice] = useState("");
  const specs = useMemo(() => inMatrixOrder(catalog?.specs ?? []), [catalog]);
  const products = catalog?.products ?? [];
  const shown = useMemo(
    () => products.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())),
    [products, q],
  );
  const dirtyIds = Object.keys(edits).filter((id) => Object.keys(edits[id]).length);
  const dirty = dirtyIds.length > 0;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // The headings of the columns: each section spans its specifications.
  const heads = SECTIONS.map((s) => ({ ...s, count: specs.filter((x) => x.section === s.id).length })).filter((s) => s.count > 0);

  if (!manager)
    return (
      <div className="catalog-empty" role="alert">
        <h2>Specs matrix</h2>
        <p>Your account cannot manage the catalog.</p>
      </div>
    );

  const valueOf = (product: ProductCard, spec: Spec) => {
    const edit = edits[product.id];
    if (edit && spec.id in edit) return edit[spec.id];
    return product.attributes.find((a) => key(a.label) === key(spec.name))?.value ?? "";
  };
  const original = (product: ProductCard, spec: Spec) => product.attributes.find((a) => key(a.label) === key(spec.name))?.value ?? "";
  function change(product: ProductCard, spec: Spec, value: string) {
    setNotice("");
    setEdits((all) => {
      const row = { ...(all[product.id] ?? {}) };
      if (value === original(product, spec)) delete row[spec.id];
      else row[spec.id] = value;
      const next = { ...all, [product.id]: row };
      if (!Object.keys(row).length) delete next[product.id];
      return next;
    });
  }
  const invalid = (product: ProductCard) =>
    specs.some((s) => s.kind === "number" && valueOf(product, s).trim() !== "" && numeric(valueOf(product, s)) === null);

  async function saveRows(ids: string[]) {
    setBusy(true);
    setNotice("");
    const failed: Record<string, string> = {};
    let saved = 0;
    for (const id of ids) {
      const product = products.find((p) => p.id === id);
      if (!product) continue;
      try {
        await api(`/catalog/products/${id}/specs`, json({ attributes: attributesFor(product, specs, edits[id] ?? {}) }, "PUT"));
        saved += 1;
        setEdits((all) => {
          const { [id]: _done, ...rest } = all;
          return rest;
        });
      } catch (e) {
        failed[id] = (e as Error).message;
      }
    }
    setFailures(failed);
    await reload();
    if (saved) setNotice(`${saved} ${saved === 1 ? "product" : "products"} saved.`);
    setBusy(false);
  }

  return (
    <section className="catalog-manage catalog-matrix" aria-label="Specs matrix">
      <div className="catalog-matrix-top">
        <div>
          <Link to="/solution-browser/manage" className="catalog-back">
            ← Catalog
          </Link>
          <h2>Specs matrix</h2>
          <p>Each column is a specification, grouped under the headings of the shop’s filters. Fill the cells, then save.</p>
        </div>
        <div className="catalog-editor-actions">
          {dirty ? <span className="catalog-unsaved">{dirtyIds.length} {dirtyIds.length === 1 ? "product" : "products"} changed</span> : notice ? <span className="catalog-saved-note">{notice}</span> : null}
          <Button variant="outline" onClick={() => setDefining(true)}>
            <Settings2 size={15} /> Specifications
          </Button>
          <Button disabled={busy || !dirty || dirtyIds.some((id) => invalid(products.find((p) => p.id === id)!))} onClick={() => void saveRows(dirtyIds)}>
            {busy ? "Saving…" : dirty ? `Save ${dirtyIds.length}` : "Save"}
          </Button>
        </div>
      </div>
      <div className="catalog-manage-bar">
        <label className="catalog-search">
          <Search size={16} />
          <input placeholder="Search a product" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="catalog-empty" role="status">Reading the catalog…</p>
      ) : !specs.length ? (
        <div className="catalog-empty">
          <h2>The matrix is empty</h2>
          <p>Define the specifications products can fill (impact rating, weight, selectivity…), then fill them here.</p>
          <Button onClick={() => setDefining(true)}>
            <Plus size={15} /> Define the specifications
          </Button>
        </div>
      ) : !products.length ? (
        <div className="catalog-empty">
          <h2>No product yet</h2>
          <p>Add products to the catalog first.</p>
        </div>
      ) : (
        <div className="catalog-matrix-wrap">
          <table className="catalog-matrix-table">
            <thead>
              <tr>
                <th rowSpan={2} scope="col" className="is-sticky">
                  Product
                </th>
                {heads.map((h) => (
                  <th key={h.id} scope="colgroup" colSpan={h.count} className="is-section">
                    {sectionLabel(h.id)}
                  </th>
                ))}
                <th rowSpan={2} scope="col" className="is-narrow">
                  <span className="sr-only">Save</span>
                </th>
              </tr>
              <tr>
                {specs.map((s) => (
                  <th key={s.id} scope="col" title={s.filterable ? undefined : "Not a filter in the shop"}>
                    {s.name}
                    {s.kind === "number" && s.unit && <small> ({s.unit})</small>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const row = edits[p.id];
                return (
                  <tr key={p.id} data-dirty={!!row && Object.keys(row).length > 0}>
                    <th scope="row" className="is-sticky">
                      <Link to={`/solution-browser/manage/p/${p.slug}`}>{p.name}</Link>
                      {p.status === "draft" && <small className="catalog-status is-draft">Draft</small>}
                      {failures[p.id] && (
                        <span className="catalog-matrix-error" role="alert">
                          {failures[p.id]}
                        </span>
                      )}
                    </th>
                    {specs.map((s) => {
                      const value = valueOf(p, s);
                      const changed = !!row && s.id in row;
                      return (
                        <td key={s.id} data-changed={changed}>
                          {s.kind === "choice" ? (
                            <select aria-label={`${s.name} of ${p.name}`} value={value} onChange={(e) => change(p, s, e.target.value)}>
                              <option value="">—</option>
                              {[...s.options, ...(value && !s.options.some((o) => key(o) === key(value)) ? [value] : [])].map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              aria-label={`${s.name} of ${p.name}`}
                              inputMode={s.kind === "number" ? "decimal" : undefined}
                              aria-invalid={s.kind === "number" && value.trim() !== "" && numeric(value) === null}
                              value={value}
                              onChange={(e) => change(p, s, e.target.value)}
                            />
                          )}
                        </td>
                      );
                    })}
                    <td className="is-narrow">
                      <Button type="button" size="xs" variant="outline" disabled={busy || !row || invalid(p)} onClick={() => void saveRows([p.id])}>
                        Save
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {!shown.length && (
                <tr>
                  <td colSpan={specs.length + 2} className="catalog-empty-row">
                    No product matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <SpecsDialog open={defining} specs={catalog?.specs ?? []} products={products} onOpenChange={setDefining} onChanged={() => void reload()} />
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => !open && blocker.state === "blocked" && blocker.reset()}
        title="Leave without saving?"
        description="Some cells of the matrix were changed and are not saved yet."
        confirmLabel="Leave"
        destructive
        busy={false}
        onConfirm={() => blocker.state === "blocked" && blocker.proceed()}
      />
    </section>
  );
}
