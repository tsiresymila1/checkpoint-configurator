import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useBlocker, useNavigate, useOutletContext, useParams } from "react-router";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Target,
  Building2,
  Check,
  ExternalLink,
  FileText,
  FolderDown,
  Image as ImageIcon,
  Layers,
  Link2,
  ListChecks,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react";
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
import { numeric } from "./filters";
import type { Fit } from "./fit/engine";
import { FitEditor, fitProblem } from "./fit-editor";
import { inMatrixOrder, SECTIONS, type Spec } from "./specs";
import type { Attribute, FolderMedia, MediaKind, Product, UseCase } from "./types";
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
  use_cases: { id: string; client: string; sector: string; title: string; text: string; logo: string }[];
  /** The rules of a template (see fit-editor.tsx); null for a plain product. */
  fit: Fit | null;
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
  use_cases: [],
  fit: null,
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
  use_cases: p.use_cases.map((u) => ({ id: u.id, client: u.client, sector: u.sector, title: u.title, text: u.text, logo: u.logo })),
  fit: Object.keys(p.fit ?? {}).length ? (p.fit as unknown as Fit) : null,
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
const DOC_PRESETS = ["Product sheet", "Installation guide", "Warranty", "Brochure", "Certificate", "CAD / BIM file", "Safety data sheet"];
const MEDIA_KINDS = [
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
  { value: "document", label: "Document" },
];

type Tab = "basics" | "media" | "models" | "specs" | "usecases" | "fit" | "related";
const TABS: { id: Tab; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "basics", label: "Basics", hint: "Name, description and highlights", icon: FileText },
  { id: "media", label: "Photos & documents", hint: "Photos, videos, sheets and guides", icon: ImageIcon },
  { id: "models", label: "Models", hint: "The variants of the product", icon: Layers },
  { id: "specs", label: "Specifications", hint: "Weight, material, finish…", icon: ListChecks },
  { id: "usecases", label: "Use cases", hint: "Customers who use it, with their logo", icon: Building2 },
  { id: "fit", label: "Fit rules", hint: "When this template suits an operation", icon: Target },
  { id: "related", label: "Paired with", hint: "Other products shown below", icon: Link2 },
];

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
            <>
              <p className="catalog-import-all">
                <button type="button" className="catalog-link-button" onClick={() => setChosen(new Set(all.map((m) => m.link)))}>
                  Select all
                </button>
                <button type="button" className="catalog-link-button" onClick={() => setChosen(new Set())}>
                  Select none
                </button>
              </p>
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
            </>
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

/** The product editor: what the shop shows (text, media, models, specifications) and whether it is published.
 *  One tab per topic, a checklist of what is still missing, and the save buttons always in sight. */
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
  const [tab, setTab] = useState<Tab>("basics");
  const [nameMissing, setNameMissing] = useState(false);
  const [relatedQuery, setRelatedQuery] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = false;
    // A product just created here: the form already holds it (and its confirmation), no need to read it again.
    if (!creating && saved?.slug === slug) return;
    setTab("basics");
    setNameMissing(false);
    setError("");
    setNotice("");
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

  // Leaving with changes that are not saved: ask first (another page of the app, or closing the tab).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Ctrl+S / Cmd+S saves.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!busy && manager && !loading) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (nameMissing && tab === "basics") nameRef.current?.focus();
  }, [nameMissing, tab]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  // The images of the saved product can be previewed: the server only serves what the catalog holds.
  const preview = useMemo(() => Object.fromEntries((saved?.media ?? []).map((m) => [m.id, { file: m.file_id, link: m.link }])), [saved]);
  // The logos of the saved use cases can be previewed too (only while the link is the saved one).
  const logos = useMemo(() => Object.fromEntries((saved?.use_cases ?? []).map((u: UseCase) => [u.id, { file: u.logo_file_id, link: u.logo }])), [saved]);
  const setCase = (i: number, patch: Partial<Form["use_cases"][number]>) => set("use_cases", replace(form.use_cases, i, patch));
  const images = form.media.filter((m) => m.kind === "image" && m.id);
  const coverAt = form.media.findIndex((m) => m.kind === "image");
  // The photos and videos, and the documents, are two lists of the same array (their order is kept inside each).
  const gallery = form.media.flatMap((m, i) => (m.kind === "image" || m.kind === "video" ? [i] : []));
  const models3d = form.media.flatMap((m, i) => (m.kind === "model3d" ? [i] : []));
  const docs = form.media.flatMap((m, i) => (m.kind === "document" ? [i] : []));
  const freePresets = DOC_PRESETS.filter((t) => !docs.some((i) => form.media[i].title.trim().toLowerCase() === t.toLowerCase()));
  const labels = useMemo(
    () => [...new Set((catalog?.products ?? []).flatMap((p) => p.attributes.map((a) => a.label)))].sort(),
    [catalog],
  );
  // The matrix gives the specifications every product can fill; the others stay free text.
  const matrix = useMemo(() => inMatrixOrder(catalog?.specs ?? []), [catalog]);
  const inMatrix = (label: string) => matrix.some((m) => m.name.toLowerCase() === label.trim().toLowerCase());
  const free = form.attributes.map((a, i) => ({ a, i })).filter(({ a }) => !inMatrix(a.label));
  const unusedLabels = labels
    .filter((l) => !inMatrix(l) && !form.attributes.some((a) => a.label.trim().toLowerCase() === l.toLowerCase()))
    .slice(0, 10);
  const specValue = (spec: Spec) => form.attributes.find((a) => a.label.toLowerCase() === spec.name.toLowerCase())?.value ?? "";
  function setSpec(spec: Spec, value: string) {
    const at = form.attributes.findIndex((a) => a.label.toLowerCase() === spec.name.toLowerCase());
    if (!value.trim()) {
      if (at >= 0) set("attributes", form.attributes.filter((_, k) => k !== at));
      return;
    }
    const filled = { label: spec.name, value, unit: spec.kind === "number" ? spec.unit : at >= 0 ? form.attributes[at].unit : "" };
    set("attributes", at >= 0 ? replace(form.attributes, at, filled) : [...form.attributes, filled]);
  }
  /** Move a free specification one place among the free ones (the matrix ones keep their own order). */
  function shiftFree(p: number, by: number) {
    const to = free[p + by];
    if (!to) return;
    const next = [...form.attributes];
    [next[free[p].i], next[to.i]] = [next[to.i], next[free[p].i]];
    set("attributes", next);
  }
  const others = (catalog?.products ?? []).filter((p) => p.id !== saved?.id);
  const shownOthers = others.filter((p) => !relatedQuery.trim() || p.name.toLowerCase().includes(relatedQuery.trim().toLowerCase()));
  const specCount = form.attributes.filter((a) => a.label.trim() && a.value.trim()).length;
  const counts: Record<Tab, number> = {
    basics: 0,
    media: form.media.length,
    models: form.models.filter((m) => m.name.trim()).length,
    specs: specCount,
    usecases: form.use_cases.length,
    fit: form.fit ? form.fit.gates.length + form.fit.rules.length : 0,
    related: form.related.length,
  };
  // What a good product page has: advisory, nothing here blocks saving (except the name).
  const checks: { label: string; ok: boolean; tab: Tab }[] = [
    { label: "A name", ok: !!form.name.trim(), tab: "basics" },
    { label: "A category", ok: !!form.category_id, tab: "basics" },
    { label: "A tagline", ok: !!form.tagline.trim(), tab: "basics" },
    { label: "An overview", ok: !!form.overview.trim(), tab: "basics" },
    { label: "A photo or a document", ok: form.media.some((m) => m.link.trim()), tab: "media" },
    { label: "A specification", ok: specCount > 0, tab: "specs" },
  ];
  const done = checks.filter((c) => c.ok).length;
  const at = TABS.findIndex((t) => t.id === tab);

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
  /** Move the item at position `p` of a group of media (their indexes in the list) one place up or down in that group. */
  function shift(group: number[], p: number, by: number) {
    const to = group[p + by];
    if (to === undefined) return;
    const next = [...form.media];
    [next[group[p]], next[to]] = [next[to], next[group[p]]];
    set("media", next);
  }
  function addLink() {
    const link = newLink.trim();
    if (!link) return;
    const kind: MediaKind = /youtu\.?be|vimeo\.com/i.test(link) ? "video" : /\.pdf(\?|$)/i.test(link) ? "document" : newKind;
    addMedia([{ id: "", kind, title: "", link }]);
    setNewLink("");
  }
  function addTag() {
    const tag = tagText.trim();
    if (tag && !form.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) set("tags", [...form.tags, tag]);
    setTagText("");
  }
  async function save(status?: Form["status"]) {
    if (!form.name.trim()) {
      setTab("basics");
      setNameMissing(true);
      setNotice("");
      setError("Give the product a name before saving.");
      nameRef.current?.focus();
      return;
    }
    const problem = fitProblem(form.fit);
    if (problem) {
      setTab("fit");
      setNotice("");
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setNameMissing(false);
    const body = {
      ...form,
      status: status ?? form.status,
      category_id: form.category_id || null,
      models: form.models.filter((m) => m.name.trim()),
      attributes: form.attributes.filter((a) => a.label.trim() && a.value.trim()),
      media: form.media.filter((m) => m.link.trim()),
      use_cases: form.use_cases.filter((u) => u.client.trim()),
    };
    try {
      const result = creating
        ? await api<Product>("/catalog/products", json(body))
        : await api<Product>(`/catalog/products/${saved!.id}`, json(body, "PUT"));
      setSaved(result);
      setForm(fromProduct(result));
      setInitial(JSON.stringify(fromProduct(result)));
      setNotice(result.status === "published" ? "Saved and published." : "Saved as a draft.");
      if (creating) {
        leaving.current = true;
        navigate(`/solution-browser/manage/p/${result.slug}`, { replace: true });
      }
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
      leaving.current = true;
      navigate("/solution-browser/manage", { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setRemoving(false);
    } finally {
      setBusy(false);
    }
  }
  const status = saved?.status ?? "draft";
  return (
    <>
      <form
        className="catalog-editor"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={(e) => {
          // Enter in a text field must not save the whole product by surprise.
          if (e.key === "Enter" && e.currentTarget.contains(e.target as Node) && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault();
        }}
      >
        <div className="catalog-editor-bar">
          <div>
            <Link to="/solution-browser/manage" className="catalog-back">
              ← Catalog
            </Link>
            <div className="catalog-editor-title">
              <h2>{creating ? "New product" : form.name || saved?.name}</h2>
              <span className={`catalog-status is-${status}`}>{creating ? "New" : status === "published" ? "Published" : "Draft"}</span>
            </div>
          </div>
          <div className="catalog-editor-actions">
            {dirty ? <span className="catalog-unsaved">Unsaved changes</span> : notice ? <span className="catalog-saved-note">{notice}</span> : null}
            {!creating && saved?.status === "published" && (
              <Button asChild variant="ghost" size="sm">
                <Link to={`/solution-browser/p/${saved.slug}`}>
                  View in the shop <ExternalLink size={13} />
                </Link>
              </Button>
            )}
            {status === "published" ? (
              <>
                <Button type="button" variant="outline" disabled={busy} onClick={() => void save("draft")}>
                  Unpublish
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Save"}
                </Button>
              </>
            ) : (
              <>
                <Button type="submit" variant="outline" disabled={busy}>
                  {busy ? "Saving…" : creating ? "Save as a draft" : "Save"}
                </Button>
                <Button type="button" disabled={busy} onClick={() => void save("published")}>
                  {creating ? "Save and publish" : "Publish"}
                </Button>
              </>
            )}
          </div>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="catalog-editor-layout">
          <aside className="catalog-editor-aside" aria-label="Sections of the product">
            <nav>
              <ul className="catalog-steps">
                {TABS.map((t) => {
                  const Icon = t.icon;
                  return (
                    <li key={t.id}>
                      <button type="button" className="catalog-step" aria-current={tab === t.id} onClick={() => setTab(t.id)}>
                        <Icon size={16} />
                        <span>{t.label}</span>
                        {t.id === "basics" && nameMissing ? (
                          <small className="is-alert" title="The name is missing">!</small>
                        ) : counts[t.id] > 0 ? (
                          <small>{counts[t.id]}</small>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <div className="catalog-ready">
              <div className="catalog-ready-head">
                <strong>Before publishing</strong>
                <span>
                  {done} of {checks.length}
                </span>
              </div>
              <div className="catalog-ready-bar" role="progressbar" aria-valuemin={0} aria-valuemax={checks.length} aria-valuenow={done} aria-label="Product page completeness">
                <span style={{ width: `${(done / checks.length) * 100}%` }} />
              </div>
              <ul>
                {checks.map((c) => (
                  <li key={c.label} data-ok={c.ok}>
                    <button type="button" onClick={() => setTab(c.tab)}>
                      <span className="catalog-ready-mark">{c.ok && <Check size={11} strokeWidth={3} />}</span>
                      {c.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <div className="catalog-panel">
            {tab === "basics" && (
              <>
                <Section title="Identity" hint="What the card and the title of the page say.">
                  <div className="catalog-form-grid">
                    <label className="catalog-field is-wide">
                      <span>Name *</span>
                      <input
                        ref={nameRef}
                        autoFocus={creating}
                        maxLength={120}
                        aria-invalid={nameMissing && !form.name.trim()}
                        placeholder="Rack guard PR100"
                        value={form.name}
                        onChange={(e) => set("name", e.target.value)}
                      />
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
                    <label className="catalog-field is-wide">
                      <span>Use-case label</span>
                      <input maxLength={80} placeholder="Rack Protection" value={form.eyebrow} onChange={(e) => set("eyebrow", e.target.value)} />
                    </label>
                  </div>
                </Section>

                <Section title="Description" hint="The sentence under the title, then the full story of the product.">
                  <label className="catalog-field">
                    <span>Tagline</span>
                    <input maxLength={240} placeholder="One sentence that says what it does" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} />
                    <small className="catalog-counter">{form.tagline.length}/240</small>
                  </label>
                  <label className="catalog-field">
                    <span>Overview</span>
                    <Textarea rows={7} maxLength={6000} value={form.overview} onChange={(e) => set("overview", e.target.value)} />
                    <small className="catalog-counter">{form.overview.length}/6000</small>
                  </label>
                  <div className="catalog-field">
                    <span>Highlights</span>
                    <Rows>
                      {form.highlights.map((h, i) => (
                        <li key={i}>
                          <input
                            aria-label={`Highlight ${i + 1}`}
                            maxLength={200}
                            placeholder="A strong point, in a few words"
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
                </Section>

                <Section title="Details" hint="Optional: shown with the product and used to find it.">
                  <div className="catalog-form-grid">
                    <label className="catalog-field is-wide">
                      <span>Patent</span>
                      <input maxLength={160} value={form.patent} onChange={(e) => set("patent", e.target.value)} />
                    </label>
                    <label className="catalog-field">
                      <span>Warranty</span>
                      <input maxLength={160} placeholder="5 years" value={form.warranty} onChange={(e) => set("warranty", e.target.value)} />
                    </label>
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
              </>
            )}

            {tab === "media" && (
              <>
                <Section title="Photos and videos" hint="They stay in WorkDrive: paste the link of an image, or import a whole folder. A YouTube or Vimeo link plays in the page. The first image is the cover. A product with only documents is fine: the shop then shows a placeholder.">
                  <div className="catalog-dropbox">
                    <div className="catalog-media-add">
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
                      <Select aria-label="Kind of the new media" className="catalog-kind" value={newKind} onValueChange={(v) => setNewKind(v as MediaKind)} options={MEDIA_KINDS.filter((k) => k.value !== "document")} />
                      <Button type="button" variant="outline" size="sm" disabled={!newLink.trim()} onClick={addLink}>
                        <Plus size={14} /> Add
                      </Button>
                    </div>
                    <div className="catalog-dropbox-or">
                      <span>or</span>
                      <Button type="button" variant="outline" size="sm" onClick={() => setImporting(true)}>
                        <FolderDown size={14} /> Import a WorkDrive folder
                      </Button>
                    </div>
                    {FILE.test(newLink) && newKind === "image" && <p className="catalog-note">The image is read from WorkDrive when you save: the first time it takes a few seconds.</p>}
                  </div>
                  {gallery.length ? (
                    <Rows>
                      {gallery.map((i, p) => {
                        const m = form.media[i];
                        const known = m.id ? preview[m.id] : undefined;
                        const thumb = known && known.file && m.kind === "image" && known.link === m.link ? known.file : "";
                        return (
                          <li key={m.id || `new-${i}`} className="catalog-media-row">
                            <span className="catalog-media-thumb">
                              {thumb ? <CatalogImage fileId={thumb} alt="" /> : <small>{m.kind === "image" ? (m.id ? "…" : "After saving") : m.kind}</small>}
                            </span>
                            <Select aria-label={`Kind of media ${i + 1}`} className="catalog-kind" value={m.kind} onValueChange={(v) => set("media", replace(form.media, i, { kind: v as MediaKind }))} options={MEDIA_KINDS} />
                            <input aria-label={`Title of media ${i + 1}`} placeholder="Title" maxLength={120} value={m.title} onChange={(e) => set("media", replace(form.media, i, { title: e.target.value }))} />
                            <input aria-label={`Link of media ${i + 1}`} placeholder="Link" value={m.link} onChange={(e) => set("media", replace(form.media, i, { link: e.target.value }))} />
                            {i === coverAt && <em className="catalog-cover-badge">Cover</em>}
                            <RowTools i={p} count={gallery.length} label={`media ${i + 1}`} onMove={(by) => shift(gallery, p, by)} onRemove={() => set("media", form.media.filter((_, k) => k !== i))} />
                          </li>
                        );
                      })}
                    </Rows>
                  ) : (
                    <p className="catalog-empty-row">No photo or video yet.</p>
                  )}
                </Section>

                <Section title="Documents and downloads" hint="Product sheet, installation guide, warranty, brochure, certificate, CAD or 3D view… Each one is a link (WorkDrive or any web page) with the name it shows in the shop.">
                  <datalist id="catalog-doc-titles">
                    {DOC_PRESETS.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                  {docs.length ? (
                    <Rows>
                      {docs.map((i, p) => {
                        const m = form.media[i];
                        return (
                          <li key={m.id || `doc-${i}`} className="catalog-doc-row">
                            <span className="catalog-doc-icon">{/3d|cad|bim/i.test(m.title) ? <Box size={18} /> : <FileText size={18} />}</span>
                            <input aria-label={`Name of document ${p + 1}`} list="catalog-doc-titles" placeholder="Product sheet" maxLength={120} value={m.title} onChange={(e) => set("media", replace(form.media, i, { title: e.target.value }))} />
                            <input aria-label={`Link of document ${p + 1}`} placeholder="https://workdrive.zoho.com/file/… or any https link" value={m.link} onChange={(e) => set("media", replace(form.media, i, { link: e.target.value }))} />
                            <RowTools i={p} count={docs.length} label={`document ${p + 1}`} onMove={(by) => shift(docs, p, by)} onRemove={() => set("media", form.media.filter((_, k) => k !== i))} />
                          </li>
                        );
                      })}
                    </Rows>
                  ) : (
                    <p className="catalog-empty-row">No document yet.</p>
                  )}
                  <div className="catalog-suggest">
                    <Button type="button" variant="outline" size="sm" onClick={() => addMedia([{ id: "", kind: "document", title: "", link: "" }])}>
                      <Plus size={14} /> Add a document
                    </Button>
                    {freePresets.length > 0 && <span>Quick add:</span>}
                    {freePresets.map((t) => (
                      <button type="button" key={t} className="catalog-chip" onClick={() => addMedia([{ id: "", kind: "document", title: t, link: "" }])}>
                        + {t}
                      </button>
                    ))}
                  </div>
                </Section>

                <Section title="3D models" hint="When there is one: a link to the file or viewer (the Engineering Library in WorkDrive, or any https link). It opens in a new tab from the product page.">
                  {models3d.length ? (
                    <Rows>
                      {models3d.map((i, p) => {
                        const m = form.media[i];
                        return (
                          <li key={m.id || `3d-${i}`} className="catalog-doc-row">
                            <span className="catalog-doc-icon">
                              <Box size={18} />
                            </span>
                            <input aria-label={`Name of 3D model ${p + 1}`} placeholder="View in 3D" maxLength={120} value={m.title} onChange={(e) => set("media", replace(form.media, i, { title: e.target.value }))} />
                            <input aria-label={`Link of 3D model ${p + 1}`} placeholder="https://workdrive.zoho.com/file/… or any https link" value={m.link} onChange={(e) => set("media", replace(form.media, i, { link: e.target.value }))} />
                            <RowTools i={p} count={models3d.length} label={`3D model ${p + 1}`} onMove={(by) => shift(models3d, p, by)} onRemove={() => set("media", form.media.filter((_, k) => k !== i))} />
                          </li>
                        );
                      })}
                    </Rows>
                  ) : (
                    <p className="catalog-empty-row">No 3D model yet.</p>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={() => addMedia([{ id: "", kind: "model3d", title: "", link: "" }])}>
                    <Plus size={14} /> Add a 3D model
                  </Button>
                </Section>
              </>
            )}

            {tab === "models" && (
              <Section title="Models" hint="The variants of the product (PR80, PR100…). A model can point to one of its images. Skip this if there is only one version.">
                {form.models.length ? (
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
                ) : (
                  <p className="catalog-empty-row">No model: the product is shown as a single version.</p>
                )}
                {form.models.length > 0 && !images.length && <p className="catalog-note">A model can only point to an image that is already saved: add the images, save, then choose them here.</p>}
                <Button type="button" variant="outline" size="sm" onClick={() => set("models", [...form.models, { id: "", name: "", summary: "", image: "" }])}>
                  <Plus size={14} /> Add a model
                </Button>
              </Section>
            )}

            {tab === "specs" && (
              <>
                {SECTIONS.map((section) => {
                  const mine = matrix.filter((m) => m.section === section.id);
                  if (!mine.length) return null;
                  return (
                    <Section key={section.id} title={section.label} hint={section.hint}>
                      <div className="catalog-form-grid">
                        {mine.map((spec) => {
                          const value = specValue(spec);
                          return (
                            <label key={spec.id} className="catalog-field">
                              <span>
                                {spec.name}
                                {spec.kind === "number" && spec.unit ? ` (${spec.unit})` : ""}
                              </span>
                              {spec.kind === "choice" ? (
                                <Select
                                  aria-label={spec.name}
                                  value={value || "none"}
                                  onValueChange={(v) => setSpec(spec, v === "none" ? "" : v)}
                                  options={[
                                    { value: "none", label: "Not set" },
                                    ...[...spec.options, ...(value && !spec.options.some((o) => o.toLowerCase() === value.toLowerCase()) ? [value] : [])].map((o) => ({ value: o, label: o })),
                                  ]}
                                />
                              ) : (
                                <input
                                  aria-label={spec.name}
                                  inputMode={spec.kind === "number" ? "decimal" : undefined}
                                  maxLength={200}
                                  placeholder={spec.kind === "number" ? "0" : ""}
                                  aria-invalid={spec.kind === "number" && !!value && numeric(value) === null}
                                  value={value}
                                  onChange={(e) => setSpec(spec, e.target.value)}
                                />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </Section>
                  );
                })}
                {!matrix.length && (
                  <p className="catalog-note">
                    The specs matrix is empty: the specifications below are free text. Define them once so every product fills the same ones.
                  </p>
                )}
                <Section
                  title={matrix.length ? "Other specifications" : "Specifications"}
                  hint="Not in the matrix. Those shared by several products still become filters in the shop; use the same label each time."
                >
                  <datalist id="catalog-labels">
                    {labels.map((l) => (
                      <option key={l} value={l} />
                    ))}
                  </datalist>
                  {free.length > 0 && (
                    <div className="catalog-spec-head" aria-hidden="true">
                      <span>Label</span>
                      <span>Value</span>
                      <span>Unit</span>
                    </div>
                  )}
                  <Rows>
                    {free.map(({ a, i }, p) => (
                      <li key={i} className="catalog-spec-row">
                        <input aria-label={`Label of specification ${p + 1}`} list="catalog-labels" placeholder="Weight" maxLength={60} value={a.label} onChange={(e) => set("attributes", replace(form.attributes, i, { label: e.target.value }))} />
                        <input aria-label={`Value of specification ${p + 1}`} placeholder="12" maxLength={200} value={a.value} onChange={(e) => set("attributes", replace(form.attributes, i, { value: e.target.value }))} />
                        <input aria-label={`Unit of specification ${p + 1}`} placeholder="kg" maxLength={20} value={a.unit} onChange={(e) => set("attributes", replace(form.attributes, i, { unit: e.target.value }))} />
                        <RowTools i={p} count={free.length} label={`specification ${p + 1}`} onMove={(by) => shiftFree(p, by)} onRemove={() => set("attributes", form.attributes.filter((_, k) => k !== i))} />
                      </li>
                    ))}
                  </Rows>
                  <Button type="button" variant="outline" size="sm" onClick={() => set("attributes", [...form.attributes, { label: "", value: "", unit: "" }])}>
                    <Plus size={14} /> Add a specification
                  </Button>
                  {unusedLabels.length > 0 && (
                    <div className="catalog-suggest">
                      <span>Already used by other products:</span>
                      {unusedLabels.map((l) => (
                        <button type="button" key={l} className="catalog-chip" onClick={() => set("attributes", [...form.attributes, { label: l, value: "", unit: "" }])}>
                          + {l}
                        </button>
                      ))}
                    </div>
                  )}
                </Section>
                <p className="catalog-note">
                  <Link to="/solution-browser/manage/specs">Open the specs matrix</Link> to define the specifications, or to fill them for several products at once.
                </p>
              </>
            )}

            {tab === "usecases" && (
              <Section title="Use cases" hint="The customers who use this product, shown on its page with their logo (12 at most). Ask the customer before showing their name or logo.">
                {form.use_cases.length ? (
                  <ul className="catalog-cases">
                    {form.use_cases.map((u, i) => {
                      const known = u.id ? logos[u.id] : undefined;
                      const thumb = known && known.file && known.link === u.logo ? known.file : "";
                      return (
                        <li key={u.id || `case-${i}`} className="catalog-case">
                          <div className="catalog-case-logo">
                            {thumb ? <CatalogImage fileId={thumb} alt="" /> : <small>{u.logo ? (u.id ? "…" : "After saving") : "No logo"}</small>}
                          </div>
                          <div className="catalog-case-fields">
                            <div className="catalog-form-grid is-two">
                              <label className="catalog-field">
                                <span>Customer *</span>
                                <input aria-label={`Customer of use case ${i + 1}`} maxLength={80} value={u.client} onChange={(e) => setCase(i, { client: e.target.value })} />
                              </label>
                              <label className="catalog-field">
                                <span>Sector</span>
                                <input aria-label={`Sector of use case ${i + 1}`} maxLength={60} placeholder="3PL, Food, Pharma…" value={u.sector} onChange={(e) => setCase(i, { sector: e.target.value })} />
                              </label>
                            </div>
                            <label className="catalog-field">
                              <span>Title</span>
                              <input aria-label={`Title of use case ${i + 1}`} maxLength={120} placeholder="What they did with it" value={u.title} onChange={(e) => setCase(i, { title: e.target.value })} />
                            </label>
                            <label className="catalog-field">
                              <span>Story</span>
                              <Textarea aria-label={`Story of use case ${i + 1}`} rows={3} maxLength={1500} value={u.text} onChange={(e) => setCase(i, { text: e.target.value })} />
                            </label>
                            <label className="catalog-field">
                              <span>Logo (WorkDrive image link)</span>
                              <input aria-label={`Logo of use case ${i + 1}`} placeholder="https://workdrive.zoho.com/file/…" value={u.logo} onChange={(e) => setCase(i, { logo: e.target.value })} />
                            </label>
                          </div>
                          <RowTools i={i} count={form.use_cases.length} label={`use case ${i + 1}`} onMove={(by) => set("use_cases", move(form.use_cases, i, by))} onRemove={() => set("use_cases", form.use_cases.filter((_, k) => k !== i))} />
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="catalog-empty-row">No use case yet.</p>
                )}
                <Button type="button" variant="outline" size="sm" disabled={form.use_cases.length >= 12} onClick={() => set("use_cases", [...form.use_cases, { id: "", client: "", sector: "", title: "", text: "", logo: "" }])}>
                  <Plus size={14} /> Add a use case
                </Button>
              </Section>
            )}

            {tab === "fit" && <FitEditor fit={form.fit} name={form.name || "This template"} onChange={(fit) => set("fit", fit)} />}

            {tab === "related" && (
              <Section title="Often paired with" hint="Other products shown at the bottom of the page (12 at most).">
                {others.length ? (
                  <>
                    <div className="catalog-related-bar">
                      <input aria-label="Search the products" placeholder="Search a product" value={relatedQuery} onChange={(e) => setRelatedQuery(e.target.value)} />
                      <span>{form.related.length} of 12 selected</span>
                    </div>
                    <ul className="catalog-related-pick">
                      {shownOthers.map((p) => (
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
                      {!shownOthers.length && <li className="catalog-empty-row">No product matches.</li>}
                    </ul>
                  </>
                ) : (
                  <p className="catalog-empty-row">No other product yet.</p>
                )}
              </Section>
            )}

            <div className="catalog-panel-nav">
              {at > 0 ? (
                <Button type="button" variant="ghost" onClick={() => setTab(TABS[at - 1].id)}>
                  <ArrowLeft size={14} /> {TABS[at - 1].label}
                </Button>
              ) : (
                <span />
              )}
              {at < TABS.length - 1 && (
                <Button type="button" variant="outline" onClick={() => setTab(TABS[at + 1].id)}>
                  {TABS[at + 1].label} <ArrowRight size={14} />
                </Button>
              )}
            </div>

            {!creating && (
              <div className="catalog-danger">
                <Button type="button" variant="ghost" onClick={() => setRemoving(true)}>
                  <Trash2 size={15} /> Delete this product
                </Button>
              </div>
            )}
          </div>
        </div>
      </form>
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
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => !open && blocker.state === "blocked" && blocker.reset()}
        title="Leave without saving?"
        description="The changes you made to this product are not saved yet."
        confirmLabel="Leave"
        destructive
        busy={false}
        onConfirm={() => blocker.state === "blocked" && blocker.proceed()}
      />
    </>
  );
}
