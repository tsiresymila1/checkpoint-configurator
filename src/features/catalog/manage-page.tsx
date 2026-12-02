import { useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import { Eye, EyeOff, FolderTree, Grid3x3, Layers, Pencil, Plus, Search, Trash2, Truck } from "lucide-react";
import { api, json } from "@/api";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CatalogImage } from "./catalog-image";
import type { Category, ProductCard } from "./types";
import { useCatalog } from "./use-catalog";

/** Add, rename and delete the families of products. A deleted category leaves its products without a family. */
function CategoriesDialog({
  open,
  categories,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  categories: Category[];
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-categories">
        <DialogHeader>
          <DialogTitle>Categories</DialogTitle>
          <DialogDescription>The families of the catalog, shown as a filter in the shop.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <ul className="catalog-category-list">
            {categories.map((c) => (
              <li key={c.id}>
                <input
                  aria-label={`Name of ${c.name}`}
                  value={edits[c.id] ?? c.name}
                  maxLength={80}
                  onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })}
                  onBlur={() => {
                    const next = (edits[c.id] ?? c.name).trim();
                    if (next && next !== c.name) void run(() => api(`/catalog/categories/${c.id}`, json({ name: next, position: c.position }, "PUT")));
                    setEdits(({ [c.id]: _, ...rest }) => rest);
                  }}
                />
                <small>{c.count} {c.count === 1 ? "product" : "products"}</small>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${c.name}`}
                  disabled={busy}
                  onClick={() => void run(() => api(`/catalog/categories/${c.id}`, { method: "DELETE" }))}
                >
                  <Trash2 size={15} />
                </Button>
              </li>
            ))}
            {!categories.length && <li className="catalog-empty-row">No category yet.</li>}
          </ul>
          <form
            className="catalog-category-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              void run(async () => {
                await api("/catalog/categories", json({ name, position: categories.length }));
                setName("");
              });
            }}
          >
            <Input aria-label="New category" placeholder="New category" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="outline" size="sm" disabled={busy || !name.trim()}>
              <Plus size={14} /> Add
            </Button>
          </form>
        </DialogBody>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The catalog tab: every product, published or not, to add, edit, publish and delete. */
export default function ManagePage() {
  const { manager } = useOutletContext<{ manager: boolean }>();
  const { catalog, error, loading, reload } = useCatalog(true);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  // "all", "none" (products without a family) or the id of a category.
  const [category, setCategory] = useState("all");
  const [cats, setCats] = useState(false);
  const [removing, setRemoving] = useState<ProductCard | null>(null);
  // The products ticked in the list, to delete several at once.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [removingMany, setRemovingMany] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const products = catalog?.products ?? [];
  const categories = catalog?.categories ?? [];
  const shown = useMemo(
    () =>
      products.filter(
        (p) =>
          (status === "all" || p.status === status) &&
          (category === "all" || (category === "none" ? !p.category_id : p.category_id === category)) &&
          (!q.trim() || `${p.name} ${p.eyebrow} ${p.tags.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [products, q, status, category],
  );
  if (!manager)
    return (
      <div className="catalog-empty" role="alert">
        <h2>Catalog management</h2>
        <p>Your account cannot manage the catalog. Ask an administrator for the “Solution Browser catalog” right.</p>
      </div>
    );
  async function publish(p: ProductCard) {
    setFailure("");
    try {
      await api(`/catalog/products/${p.id}/status`, json({ status: p.status === "published" ? "draft" : "published" }, "PUT"));
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
    }
  }
  /** The 23 technologies of the client's Storage Solution Qualifier, as draft templates with their rules. */
  async function loadStarter() {
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      const done = await api<{ created: string[]; skipped: string[] }>("/catalog/fit/starter", { method: "POST" });
      setNotice(
        done.created.length
          ? `${done.created.length} templates added as drafts. Review them, then publish.`
          : "The starter templates are already in the catalog.",
      );
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  /** The real products of known makers (trucks, racking, automated systems, safety), as drafts, with their data sheets. */
  async function loadEquipment() {
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      const done = await api<{ created: string[]; skipped: string[] }>("/catalog/equipment/starter", { method: "POST" });
      setNotice(
        done.created.length
          ? `${done.created.length} real products added as drafts, each with the figures and the data sheet of its maker. Check them, then publish.`
          : "The real products are already in the catalog.",
      );
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  /** Publish or unpublish the products ticked in the list. */
  async function setMany(status: "published" | "draft") {
    setBusy(true);
    setFailure("");
    try {
      const done = await api<{ changed: number }>("/catalog/products/status", json({ ids: [...picked], status }));
      setNotice(`${done.changed} ${done.changed === 1 ? "product" : "products"} ${status === "published" ? "published" : "back to draft"}.`);
      setPicked(new Set());
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function removeMany() {
    setBusy(true);
    setFailure("");
    try {
      const done = await api<{ deleted: number }>("/catalog/products/delete", json({ ids: [...picked] }));
      setRemovingMany(false);
      setPicked(new Set());
      setNotice(`${done.deleted} ${done.deleted === 1 ? "product" : "products"} deleted.`);
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!removing) return;
    setBusy(true);
    setFailure("");
    try {
      await api(`/catalog/products/${removing.id}`, { method: "DELETE" });
      setRemoving(null);
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="catalog-manage" aria-label="Catalog management">
      <div className="catalog-manage-bar">
        <label className="catalog-search">
          <Search size={16} />
          <Input placeholder="Search the catalog" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select
          aria-label="Status"
          className="catalog-sort"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: "all", label: "All products" },
            { value: "published", label: "Published" },
            { value: "draft", label: "Drafts" },
          ]}
        />
        <Select
          aria-label="Category"
          className="catalog-sort"
          value={category}
          onValueChange={setCategory}
          options={[
            { value: "all", label: "All categories" },
            ...categories.map((c) => ({ value: c.id, label: `${c.name} (${products.filter((p) => p.category_id === c.id).length})` })),
            { value: "none", label: `No category (${products.filter((p) => !p.category_id).length})` },
          ]}
        />
        <Button variant="outline" onClick={() => setCats(true)}>
          <FolderTree size={15} /> Categories
        </Button>
        <Button variant="outline" onClick={() => navigate("/solution-browser/manage/specs")}>
          <Grid3x3 size={15} /> Specs matrix
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void loadStarter()} title="Adds the 23 technologies of the Storage Solution Qualifier as draft templates">
          <Layers size={15} /> Starter templates
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void loadEquipment()} title="Adds real products of known makers (Crown, Raymond, Toyota, Interlake Mecalux, AutoStore, FANUC, A-SAFE...) as drafts, with their data sheets">
          <Truck size={15} /> Real products
        </Button>
        <Button onClick={() => navigate("/solution-browser/manage/new")}>
          <Plus size={16} /> New product
        </Button>
      </div>
      {notice && (
        <p className="catalog-saved" role="status">
          {notice}
        </p>
      )}
      {(error || failure) && (
        <p className="form-error" role="alert">
          {error || failure}
        </p>
      )}
      {loading ? (
        <p className="catalog-empty" role="status">Reading the catalog…</p>
      ) : !products.length ? (
        <div className="catalog-empty">
          <h2>The catalog is empty</h2>
          <p>Add a product, its photos and its specifications, then publish it to show it in the shop.</p>
        </div>
      ) : (
        <div className="catalog-table-wrap">
          <table className="catalog-table">
            <thead>
              <tr>
                <th scope="col" className="is-check">
                  <Checkbox
                    aria-label="Select every product shown"
                    checked={shown.length > 0 && shown.every((p) => picked.has(p.id)) ? true : shown.some((p) => picked.has(p.id)) ? "indeterminate" : false}
                    onCheckedChange={(v) => setPicked(v === true ? new Set([...picked, ...shown.map((p) => p.id)]) : new Set([...picked].filter((id) => !shown.some((p) => p.id === id))))}
                  />
                </th>
                <th scope="col">Product</th>
                <th scope="col">Category</th>
                <th scope="col">Type</th>
                <th scope="col">Status</th>
                <th scope="col" className="is-narrow">Specs</th>
                <th scope="col" className="is-narrow">Updated</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className={picked.has(p.id) ? "is-picked" : ""}>
                  <td className="is-check">
                    <Checkbox
                      aria-label={`Select ${p.name}`}
                      checked={picked.has(p.id)}
                      onCheckedChange={(v) => setPicked((now) => { const next = new Set(now); if (v === true) next.add(p.id); else next.delete(p.id); return next; })}
                    />
                  </td>
                  <td>
                    <Link to={`/solution-browser/manage/p/${p.slug}`} className="catalog-table-name">
                      <span className="catalog-table-thumb">{p.cover && <CatalogImage fileId={p.cover} alt="" />}</span>
                      <span>
                        <strong>
                          {p.name}
                          {p.is_template && <em className="catalog-template-badge">Template</em>}
                        </strong>
                        {p.eyebrow && <small>{p.eyebrow}</small>}
                      </span>
                    </Link>
                  </td>
                  <td>{categories.find((c) => c.id === p.category_id)?.name ?? "—"}</td>
                  <td>{p.kind === "service" ? "Service" : "Product"}</td>
                  <td>
                    <span className={`catalog-status is-${p.status}`}>{p.status === "published" ? "Published" : "Draft"}</span>
                  </td>
                  <td className="is-narrow">{p.attributes.length}</td>
                  <td className="is-narrow">{new Date(p.updated_at * 1000).toLocaleDateString("en-CA")}</td>
                  <td className="catalog-table-actions">
                    <Button variant="ghost" size="icon-sm" aria-label={`${p.status === "published" ? "Unpublish" : "Publish"} ${p.name}`} title={p.status === "published" ? "Unpublish" : "Publish"} onClick={() => void publish(p)}>
                      {p.status === "published" ? <EyeOff size={15} /> : <Eye size={15} />}
                    </Button>
                    <Button asChild variant="ghost" size="icon-sm">
                      <Link to={`/solution-browser/manage/p/${p.slug}`} aria-label={`Edit ${p.name}`} title="Edit">
                        <Pencil size={15} />
                      </Link>
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => setRemoving(p)}>
                      <Trash2 size={15} />
                    </Button>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={8} className="catalog-empty-row">
                    No product matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {picked.size > 0 && (
        <div className="catalog-bulk" role="region" aria-label="Selected products">
          <span>
            {picked.size} {picked.size === 1 ? "product" : "products"} selected
          </span>
          <Button variant="ghost" size="sm" className="catalog-bulk-clear" onClick={() => setPicked(new Set())}>
            Clear selection
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void setMany("published")}>
            <Eye size={14} /> Publish selected
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void setMany("draft")}>
            <EyeOff size={14} /> Unpublish selected
          </Button>
          <Button variant="destructive" size="sm" disabled={busy} onClick={() => { setFailure(""); setRemovingMany(true); }}>
            <Trash2 size={14} /> Delete selected
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={removingMany}
        onOpenChange={setRemovingMany}
        title={`Delete ${picked.size} ${picked.size === 1 ? "product" : "products"}?`}
        description="They leave the catalog, and the selections of the users that contain them. This cannot be undone."
        confirmLabel="Delete"
        destructive
        busy={busy}
        error={failure}
        onConfirm={() => void removeMany()}
      />
      <CategoriesDialog open={cats} categories={categories} onOpenChange={setCats} onChanged={() => void reload()} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Delete this product?"
        description={`${removing?.name ?? ""} leaves the catalog, and the selections of the users that contain it.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        error={failure}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
