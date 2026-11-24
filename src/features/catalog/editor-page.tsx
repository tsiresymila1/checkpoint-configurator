import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router";
import { ArrowDown, ArrowUp, ExternalLink, FolderDown, Plus, Trash2 } from "lucide-react";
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
import { CatalogImage } from "./catalog-image";
import type { Attribute, FolderMedia, MediaKind, Product } from "./types";
import { useCatalog } from "./use-catalog";

type Form = {
  name: string;
  kind: "product" | "service";
  category_id: string;
  eyebrow: string;
  tagline: string;
  overview: string;
  highlights: string[];
  patent: string;
  warranty: string;
  tags: string[];
  attributes: Attribute[];
  models: { id: string; name: string; summary: string; image: string }[];
  media: { id: string; kind: MediaKind; title: string; link: string }[];
  related: string[];
  status: "draft" | "published";
};
const blank: Form = {
  name: "",
  kind: "product",
  category_id: "",
  eyebrow: "",
  tagline: "",
  overview: "",
  highlights: [],
  patent: "",
  warranty: "",
  tags: [],
  attributes: [],
  models: [],
  media: [],
  related: [],
  status: "draft",
};
const fromProduct = (p: Product): Form => ({
  name: p.name,
  kind: p.kind,
  category_id: p.category_id ?? "",
  eyebrow: p.eyebrow,
  tagline: p.tagline,
  overview: p.overview,
  highlights: p.highlights,
  patent: p.patent,
  warranty: p.warranty,
  tags: p.tags,
  attributes: p.attributes,
  models: p.models,
  media: p.media.map((m) => ({ id: m.id, kind: m.kind, title: m.title, link: m.link })),
  related: p.related,
  status: p.status,
});
const move = <T,>(list: T[], i: number, by: number) => {
  const next = [...list];
  const j = i + by;
  if (j < 0 || j >= next.length) return list;
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};
const replace = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((item, k) => (k === i ? { ...item, ...patch } : item));
const FILE = /\/files?\/([A-Za-z0-9]{10,80})/;

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="catalog-editor-section">
      <header>
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </header>
      {children}
    </section>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <ul className="catalog-rows">{children}</ul>;
}

function RowTools({ i, count, onMove, onRemove, label }: { i: number; count: number; onMove: (by: number) => void; onRemove: () => void; label: string }) {
  return (
    <span className="catalog-row-tools">
      <Button type="button" variant="ghost" size="icon-xs" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => onMove(-1)}>
        <ArrowUp size={13} />
      </Button>
      <Button type="button" variant="ghost" size="icon-xs" aria-label={`Move ${label} down`} disabled={i === count - 1} onClick={() => onMove(1)}>
        <ArrowDown size={13} />
      </Button>
      <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${label}`} onClick={onRemove}>
        <Trash2 size={13} />
      </Button>
    </span>
  );
}

/** Photos, videos and documents of a WorkDrive folder: pick the ones to add. */
function FolderDialog({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (open: boolean) => void; onAdd: (items: Form["media"]) => void }) {
  const [link, setLink] = useState("");
  const [found, setFound] = useState<FolderMedia | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) {
      setLink("");
      setFound(null);
      setError("");
    }
  }, [open]);
  const all = found ? [...found.images, ...found.videos, ...found.documents] : [];
  async function read() {
    setBusy(true);
    setError("");
    try {
      const result = await api<FolderMedia>("/catalog/workdrive/folder", json({ link }));
      setFound(result);
      setChosen(new Set([...result.images, ...result.videos, ...result.documents].map((m) => m.link)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-folder">
        <DialogHeader>
          <DialogTitle>Import from a WorkDrive folder</DialogTitle>
          <DialogDescription>Paste the link of the folder: its images, videos and PDF are listed, then you choose what to add.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <form
            className="catalog-category-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (link.trim()) void read();
            }}
          >
            <input aria-label="WorkDrive folder link" placeholder="https://workdrive.zoho.com/folder/…" value={link} onChange={(e) => setLink(e.target.value)} />
            <Button type="submit" variant="outline" size="sm" disabled={busy || !link.trim()}>
              {busy ? "Reading…" : "Read the folder"}
            </Button>
          </form>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {found && !all.length && <p className="catalog-empty-row">Nothing to import in this folder.</p>}
          {found?.more && <p className="catalog-note">Only the first 50 files of each kind are listed.</p>}
          {all.length > 0 && (
            <ul className="catalog-import-list">
              {all.map((m) => (
                <li key={m.link}>
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.has(m.link)}
                      onChange={() =>
                        setChosen((prev) => {
                          const next = new Set(prev);
                          if (!next.delete(m.link)) next.add(m.link);
                          return next;
                        })
                      }
                    />
                    <span>{m.title}</span>
                    <small>{m.kind}</small>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!chosen.size}
            onClick={() => {
              onAdd(all.filter((m) => chosen.has(m.link)).map((m) => ({ id: "", kind: m.kind, title: m.title, link: m.link })));
              onOpenChange(false);
            }}
          >
            Add {chosen.size || ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The product editor: what the shop shows (text, media, models, specifications) and whether it is published. */
export default function EditorPage() {
  const { slug } = useParams();
  const { manager } = useOutletContext<{ manager: boolean }>();
  const navigate = useNavigate();
  const creating = !slug;
  const { catalog } = useCatalog(true);
  const [form, setForm] = useState<Form>(blank);
  const [saved, setSaved] = useState<Product | null>(null);
  const [initial, setInitial] = useState(JSON.stringify(blank));
  const [loading, setLoading] = useState(!creating);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [newLink, setNewLink] = useState("");
  const [newKind, setNewKind] = useState<MediaKind>("image");
  const [tagText, setTagText] = useState("");
  useEffect(() => {
    if (creating) {
      setForm(blank);
      setSaved(null);
      setInitial(JSON.stringify(blank));
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    void api<Product>(`/catalog/products/${encodeURIComponent(slug!)}`)
      .then((p) => {
        if (!live) return;
        setSaved(p);
        setForm(fromProduct(p));
        setInitial(JSON.stringify(fromProduct(p)));
      })
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [slug]);
  const dirty = JSON.stringify(form) !== initial;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  // The images of the saved product can be previewed: the server only serves what the catalog holds.
  const preview = useMemo(() => Object.fromEntries((saved?.media ?? []).map((m) => [m.id, { file: m.file_id, link: m.link }])), [saved]);
  const images = form.media.filter((m) => m.kind === "image" && m.id);
  const labels = useMemo(
    () => [...new Set((catalog?.products ?? []).flatMap((p) => p.attributes.map((a) => a.label)))].sort(),
    [catalog],
  );
  const others = (catalog?.products ?? []).filter((p) => p.id !== saved?.id);
  if (!manager)
    return (
      <div className="catalog-empty" role="alert">
        <h2>Catalog management</h2>
        <p>Your account cannot manage the catalog.</p>
      </div>
    );
  if (loading) return <p className="catalog-empty" role="status">Reading the product…</p>;
  if (!creating && !saved)
    return (
      <div className="catalog-empty" role="alert">
        <h2>Product not found</h2>
        <p>{error}</p>
        <Button asChild variant="outline">
          <Link to="/solution-browser/manage">Back to the catalog</Link>
        </Button>
      </div>
    );
  function addMedia(items: Form["media"]) {
    setForm((f) => ({ ...f, media: [...f.media, ...items] }));
  }
  function addLink() {
    const link = newLink.trim();
    if (!link) return;
    const kind: MediaKind = /youtu\.?be|vimeo\.com/i.test(link) ? "video" : newKind;
    addMedia([{ id: "", kind, title: "", link }]);
    setNewLink("");
  }
  function addTag() {
    const tag = tagText.trim();
    if (tag && !form.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) set("tags", [...form.tags, tag]);
    setTagText("");
  }
  async function save(status?: Form["status"]) {
    setBusy(true);
    setError("");
    setNotice("");
    const body = {
      ...form,
      status: status ?? form.status,
      category_id: form.category_id || null,
      models: form.models.filter((m) => m.name.trim()),
      attributes: form.attributes.filter((a) => a.label.trim() && a.value.trim()),
      media: form.media.filter((m) => m.link.trim()),
    };
    try {
      const result = creating
        ? await api<Product>("/catalog/products", json(body))
        : await api<Product>(`/catalog/products/${saved!.id}`, json(body, "PUT"));
      setSaved(result);
      setForm(fromProduct(result));
      setInitial(JSON.stringify(fromProduct(result)));
      setNotice(result.status === "published" ? "Saved and published." : "Saved as a draft.");
      if (creating) navigate(`/solution-browser/manage/p/${result.slug}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!saved) return;
    setBusy(true);
    try {
      await api(`/catalog/products/${saved.id}`, { method: "DELETE" });
      navigate("/solution-browser/manage", { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setRemoving(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="catalog-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="catalog-editor-bar">
        <div>
          <Link to="/solution-browser/manage" className="catalog-back">
            ← Catalog
          </Link>
          <h2>{creating ? "New product" : form.name || saved?.name}</h2>
        </div>
        <div className="catalog-editor-actions">
          {dirty && <span className="catalog-unsaved">Unsaved changes</span>}
          {!creating && saved?.status === "published" && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/solution-browser/p/${saved.slug}`}>
                View in the shop <ExternalLink size={13} />
              </Link>
            </Button>
          )}
          <Select
            aria-label="Status"
            className="catalog-sort"
            value={form.status}
            onValueChange={(v) => set("status", v as Form["status"])}
            options={[
              { value: "draft", label: "Draft" },
              { value: "published", label: "Published" },
            ]}
          />
          <Button type="submit" disabled={busy || !form.name.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
      {(error || notice) && (
        <p className={error ? "form-error" : "catalog-saved"} role={error ? "alert" : "status"}>
          {error || notice}
        </p>
      )}

      <Section title="Basics" hint="What the card and the title of the page say.">
        <div className="catalog-form-grid">
          <label className="catalog-field is-wide">
            <span>Name</span>
            <input required maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          <label className="catalog-field">
            <span>Type</span>
            <Select
              aria-label="Type"
              value={form.kind}
              onValueChange={(v) => set("kind", v as Form["kind"])}
              options={[
                { value: "product", label: "Product" },
                { value: "service", label: "Service" },
              ]}
            />
          </label>
          <label className="catalog-field">
            <span>Category</span>
            <Select
              aria-label="Category"
              value={form.category_id || "none"}
              onValueChange={(v) => set("category_id", v === "none" ? "" : v)}
              options={[{ value: "none", label: "No category" }, ...(catalog?.categories ?? []).map((c) => ({ value: c.id, label: c.name }))]}
            />
          </label>
          <label className="catalog-field">
            <span>Use-case label</span>
            <input maxLength={80} placeholder="Rack Protection" value={form.eyebrow} onChange={(e) => set("eyebrow", e.target.value)} />
          </label>
          <label className="catalog-field is-wide">
            <span>Tagline</span>
            <input maxLength={240} value={form.tagline} onChange={(e) => set("tagline", e.target.value)} />
          </label>
          <label className="catalog-field is-full">
            <span>Overview</span>
            <Textarea rows={6} maxLength={6000} value={form.overview} onChange={(e) => set("overview", e.target.value)} />
          </label>
          <label className="catalog-field">
            <span>Patent</span>
            <input maxLength={160} value={form.patent} onChange={(e) => set("patent", e.target.value)} />
          </label>
          <label className="catalog-field">
            <span>Warranty</span>
            <input maxLength={160} value={form.warranty} onChange={(e) => set("warranty", e.target.value)} />
          </label>
        </div>
        <div className="catalog-field">
          <span>Highlights</span>
          <Rows>
            {form.highlights.map((h, i) => (
              <li key={i}>
                <input
                  aria-label={`Highlight ${i + 1}`}
                  maxLength={200}
                  value={h}
                  onChange={(e) => set("highlights", form.highlights.map((v, k) => (k === i ? e.target.value : v)))}
                />
                <RowTools i={i} count={form.highlights.length} label={`highlight ${i + 1}`} onMove={(by) => set("highlights", move(form.highlights, i, by))} onRemove={() => set("highlights", form.highlights.filter((_, k) => k !== i))} />
              </li>
            ))}
          </Rows>
          <Button type="button" variant="outline" size="sm" onClick={() => set("highlights", [...form.highlights, ""])}>
            <Plus size={14} /> Add a highlight
          </Button>
        </div>
        <div className="catalog-field">
          <span>Tags</span>
          <div className="catalog-tag-input">
            {form.tags.map((t) => (
              <button type="button" key={t} className="catalog-chip" aria-label={`Remove tag ${t}`} onClick={() => set("tags", form.tags.filter((x) => x !== t))}>
                {t} ×
              </button>
            ))}
            <input
              aria-label="New tag"
              placeholder="Add a tag and press Enter"
              maxLength={40}
              value={tagText}
              onChange={(e) => setTagText(e.target.value.replace(",", ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addTag();
                }
              }}
              onBlur={addTag}
            />
          </div>
        </div>
      </Section>

      <Section title="Photos, videos and documents" hint="They stay in WorkDrive: paste the link of a file. A YouTube or Vimeo link plays in the page.">
        <Rows>
          {form.media.map((m, i) => {
            const known = m.id ? preview[m.id] : undefined;
            const thumb = known && known.file && m.kind === "image" && known.link === m.link ? known.file : "";
            return (
              <li key={m.id || `new-${i}`} className="catalog-media-row">
                <span className="catalog-media-thumb">
                  {thumb ? <CatalogImage fileId={thumb} alt="" /> : <small>{m.kind === "image" ? (m.id ? "…" : "After saving") : m.kind}</small>}
                </span>
                <Select
                  aria-label={`Kind of media ${i + 1}`}
                  className="catalog-kind"
                  value={m.kind}
                  onValueChange={(v) => set("media", replace(form.media, i, { kind: v as MediaKind }))}
                  options={[
                    { value: "image", label: "Image" },
                    { value: "video", label: "Video" },
                    { value: "document", label: "Document" },
                  ]}
                />
                <input aria-label={`Title of media ${i + 1}`} placeholder="Title" maxLength={120} value={m.title} onChange={(e) => set("media", replace(form.media, i, { title: e.target.value }))} />
                <input aria-label={`Link of media ${i + 1}`} placeholder="Link" value={m.link} onChange={(e) => set("media", replace(form.media, i, { link: e.target.value }))} />
                <RowTools i={i} count={form.media.length} label={`media ${i + 1}`} onMove={(by) => set("media", move(form.media, i, by))} onRemove={() => set("media", form.media.filter((_, k) => k !== i))} />
              </li>
            );
          })}
        </Rows>
        <div className="catalog-media-add">
          <Select
            aria-label="Kind of the new media"
            className="catalog-kind"
            value={newKind}
            onValueChange={(v) => setNewKind(v as MediaKind)}
            options={[
              { value: "image", label: "Image" },
              { value: "video", label: "Video" },
              { value: "document", label: "Document" },
            ]}
          />
          <input
            aria-label="Link of the new media"
            placeholder="https://workdrive.zoho.com/file/… or a YouTube link"
            value={newLink}
            onChange={(e) => setNewLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLink();
              }
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={!newLink.trim()} onClick={addLink}>
            <Plus size={14} /> Add
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setImporting(true)}>
            <FolderDown size={14} /> From a folder
          </Button>
        </div>
        {FILE.test(newLink) && newKind === "image" && <p className="catalog-note">The image is read from WorkDrive when you save: the first time it takes a few seconds.</p>}
      </Section>

      <Section title="Models" hint="The variants of the product (PR80, PR100…). A model can point to one of its images.">
        <Rows>
          {form.models.map((m, i) => (
            <li key={m.id || `model-${i}`} className="catalog-model-row">
              <input aria-label={`Name of model ${i + 1}`} placeholder="Name" maxLength={80} value={m.name} onChange={(e) => set("models", replace(form.models, i, { name: e.target.value }))} />
              <input aria-label={`Summary of model ${i + 1}`} placeholder="Short description" maxLength={300} value={m.summary} onChange={(e) => set("models", replace(form.models, i, { summary: e.target.value }))} />
              <Select
                aria-label={`Image of model ${i + 1}`}
                className="catalog-kind"
                value={m.image || "none"}
                onValueChange={(v) => set("models", replace(form.models, i, { image: v === "none" ? "" : v }))}
                options={[{ value: "none", label: "No image" }, ...images.map((im, k) => ({ value: im.id, label: im.title || `Image ${k + 1}` }))]}
              />
              <RowTools i={i} count={form.models.length} label={`model ${i + 1}`} onMove={(by) => set("models", move(form.models, i, by))} onRemove={() => set("models", form.models.filter((_, k) => k !== i))} />
            </li>
          ))}
        </Rows>
        <Button type="button" variant="outline" size="sm" onClick={() => set("models", [...form.models, { id: "", name: "", summary: "", image: "" }])}>
          <Plus size={14} /> Add a model
        </Button>
      </Section>

      <Section title="Specifications" hint="Weight, material, finish… Those shared by several products become filters in the shop; use the same label each time.">
        <datalist id="catalog-labels">
          {labels.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <Rows>
          {form.attributes.map((a, i) => (
            <li key={i} className="catalog-spec-row">
              <input aria-label={`Label of specification ${i + 1}`} list="catalog-labels" placeholder="Label" maxLength={60} value={a.label} onChange={(e) => set("attributes", replace(form.attributes, i, { label: e.target.value }))} />
              <input aria-label={`Value of specification ${i + 1}`} placeholder="Value" maxLength={200} value={a.value} onChange={(e) => set("attributes", replace(form.attributes, i, { value: e.target.value }))} />
              <input aria-label={`Unit of specification ${i + 1}`} placeholder="Unit" maxLength={20} value={a.unit} onChange={(e) => set("attributes", replace(form.attributes, i, { unit: e.target.value }))} />
              <RowTools i={i} count={form.attributes.length} label={`specification ${i + 1}`} onMove={(by) => set("attributes", move(form.attributes, i, by))} onRemove={() => set("attributes", form.attributes.filter((_, k) => k !== i))} />
            </li>
          ))}
        </Rows>
        <Button type="button" variant="outline" size="sm" onClick={() => set("attributes", [...form.attributes, { label: "", value: "", unit: "" }])}>
          <Plus size={14} /> Add a specification
        </Button>
      </Section>

      <Section title="Often paired with" hint="Other products shown at the bottom of the page.">
        {others.length ? (
          <ul className="catalog-related-pick">
            {others.map((p) => (
              <li key={p.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={form.related.includes(p.id)}
                    disabled={!form.related.includes(p.id) && form.related.length >= 12}
                    onChange={() => set("related", form.related.includes(p.id) ? form.related.filter((x) => x !== p.id) : [...form.related, p.id])}
                  />
                  <span>{p.name}</span>
                  {p.status === "draft" && <small>draft</small>}
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="catalog-empty-row">No other product yet.</p>
        )}
      </Section>

      {!creating && (
        <div className="catalog-danger">
          <Button type="button" variant="outline" onClick={() => setRemoving(true)}>
            <Trash2 size={15} /> Delete this product
          </Button>
        </div>
      )}
      <FolderDialog open={importing} onOpenChange={setImporting} onAdd={addMedia} />
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Delete this product?"
        description={`${saved?.name ?? "This product"} leaves the catalog, and the selections of the users that contain it.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={() => void remove()}
      />
    </form>
  );
}
