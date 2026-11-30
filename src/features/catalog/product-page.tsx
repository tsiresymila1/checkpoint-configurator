import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router";
import { Box, Building2, ChevronLeft, ChevronRight, ExternalLink, FileText, ListPlus, Maximize2, Pencil, PlayCircle } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { CatalogImage } from "./catalog-image";
import { CompatibleEquipment } from "./compatible-equipment";
import { ModelDialog, modelSource } from "./model-dialog";
import { LazyModelViewer } from "./model-lazy";
import { ProductTile } from "./browse-page";
import { AddToProjectDialog } from "./selection";
import type { Catalog, MediaItem, Product } from "./types";

/** The big picture of the gallery: an image, a video player, or a link to a video kept elsewhere. */
function Stage({ item, name, onOpen3d }: { item?: MediaItem; name: string; onOpen3d: (item: MediaItem) => void }) {
  if (!item) return <span className="catalog-stage-empty">No picture yet</span>;
  if (item.kind === "model3d")
    // The model turns right here, among the pictures; "Enlarge" opens it in a window.
    return (
      <div className="catalog-stage-3d">
        <Suspense fallback={<span className="catalog-stage-empty">Opening the 3D view…</span>}>
          <LazyModelViewer src={modelSource(item)} compact onExpand={() => onOpen3d(item)} />
        </Suspense>
        <button type="button" className="catalog-stage-enlarge" onClick={() => onOpen3d(item)}>
          <Maximize2 size={14} /> Enlarge
        </button>
      </div>
    );
  if (item.kind === "video") {
    if (item.embed)
      return (
        <iframe
          src={item.embed}
          title={item.title || `${name} video`}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
        />
      );
    return (
      <a className="catalog-stage-link" href={item.link} target="_blank" rel="noreferrer noopener">
        <PlayCircle size={42} strokeWidth={1.3} />
        <span>{item.title || "Watch the video"}</span>
        <small>Opens in a new tab</small>
      </a>
    );
  }
  return <CatalogImage fileId={item.file_id} size="large" alt={item.title || name} />;
}

/** Carousel of small pictures under the stage: a few at a time, the arrows slide the strip one picture at a time. */
function Thumbs({ items, current, onPick }: { items: MediaItem[]; current: number; onPick: (i: number) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const measure = () => {
    const el = list.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  };
  const step = () => {
    const first = list.current?.querySelector("li");
    if (!first || !list.current) return 0;
    const gap = parseFloat(getComputedStyle(list.current).columnGap) || 0;
    return first.getBoundingClientRect().width + gap;
  };
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [items.length]);
  // Keep the picture on the stage visible in the strip (a model can switch it from outside the carousel).
  useEffect(() => {
    const el = list.current;
    const li = el?.children[current] as HTMLElement | undefined;
    if (!el || !li) return;
    if (li.offsetLeft < el.scrollLeft) el.scrollTo({ left: li.offsetLeft - 2, behavior: "smooth" });
    else if (li.offsetLeft + li.offsetWidth > el.scrollLeft + el.clientWidth)
      el.scrollTo({ left: li.offsetLeft + li.offsetWidth - el.clientWidth + 2, behavior: "smooth" });
  }, [current]);
  const slide = (direction: number) => list.current?.scrollBy({ left: direction * step(), behavior: "smooth" });
  return (
    <div className="catalog-thumbs-bar">
      <button
        type="button"
        className="catalog-thumbs-arrow"
        aria-label="Previous picture"
        disabled={edge.start}
        onClick={() => slide(-1)}
      >
        <ChevronLeft size={16} />
      </button>
      <ul className="catalog-thumbs" ref={list} aria-label="Pictures" onScroll={measure}>
        {items.map((item, i) => (
          <li key={item.id}>
            <button
              type="button"
              className={i === current ? "is-current" : ""}
              aria-label={item.title || `${item.kind} ${i + 1}`}
              aria-current={i === current}
              onClick={() => onPick(i)}
            >
              {item.kind === "video" ? (
                <PlayCircle size={22} strokeWidth={1.4} />
              ) : item.kind === "model3d" ? (
                <span className="catalog-thumb-3d">
                  <Box size={20} strokeWidth={1.5} />
                  <small>3D</small>
                </span>
              ) : (
                <CatalogImage fileId={item.file_id} alt="" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="catalog-thumbs-arrow"
        aria-label="Next picture"
        disabled={edge.end}
        onClick={() => slide(1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

export default function ProductPage() {
  const { slug = "" } = useParams();
  const { manager } = useOutletContext<{ manager: boolean }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  const [model, setModel] = useState("");
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<MediaItem | null>(null);
  const [categories, setCategories] = useState<Record<string, string>>({});
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  useEffect(() => {
    let live = true;
    setProduct(null);
    setError("");
    setCurrent(0);
    void api<Product>(`/catalog/products/${encodeURIComponent(slug)}`)
      .then((p) => {
        if (!live) return;
        setProduct(p);
        setModel(p.models[0]?.name ?? "");
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [slug]);
  useEffect(() => {
    // A manager sees the drafts too (the machines still to publish show next to the system).
    void api<Catalog>("/catalog?drafts=true")
      .then((c) => {
        setCategories(Object.fromEntries(c.categories.map((x) => [x.id, x.name])));
        setCatalog(c);
      })
      .catch(() => undefined);
  }, []);
  // The pictures and videos, then the 3D models the viewer can show: the model is one more slide of the gallery.
  const gallery = useMemo(
    () => (product?.media ?? []).filter((m) => m.kind === "image" || m.kind === "video" || (m.kind === "model3d" && !!modelSource(m))),
    [product],
  );
  const documents = (product?.media ?? []).filter((m) => m.kind === "document");
  const models3d = (product?.media ?? []).filter((m) => m.kind === "model3d");
  if (error)
    return (
      <div className="catalog-empty" role="alert">
        <h2>Product not found</h2>
        <p>{error}</p>
        <Button asChild variant="outline">
          <Link to="/solution-browser">Back to the catalog</Link>
        </Button>
      </div>
    );
  if (!product) return <p className="catalog-empty" role="status">Reading the product…</p>;
  const category = product.category_id ? categories[product.category_id] : "";
  const pick = (name: string) => {
    setModel(name);
    const image = product.models.find((m) => m.name === name)?.image;
    const at = image ? gallery.findIndex((m) => m.id === image) : -1;
    if (at >= 0) setCurrent(at);
  };
  const lines = product.overview.split("\n").filter((l) => l.trim());
  const modelImage = (id: string) => product.media.find((m) => m.id === id && m.kind === "image");
  const chosen = product.models.find((m) => m.name === model);
  return (
    <article className="catalog-product">
      <nav className="catalog-breadcrumb" aria-label="Breadcrumb">
        <Link to="/solution-browser">Solution Browser</Link>
        {category && <span>{category}</span>}
        <span aria-current="page">{product.name}</span>
      </nav>
      {product.status === "draft" && (
        <p className="catalog-draft" role="status">
          Draft: only the managers of the catalog see this product.
        </p>
      )}
      <div className="catalog-product-grid">
        <div className="catalog-product-media">
          <div className="catalog-stage">
            <Stage item={gallery[current]} name={product.name} onOpen3d={setViewing} />
          </div>
          {gallery.length > 1 && <Thumbs items={gallery} current={current} onPick={setCurrent} />}
          {product.models.length > 0 && (
            <div className="catalog-models" role="radiogroup" aria-label="Model">
              <div>
                {product.models.map((m) => {
                  const image = modelImage(m.image);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={model === m.name}
                      className={model === m.name ? "is-current" : ""}
                      onClick={() => pick(m.name)}
                    >
                      {image && (
                        <span className="catalog-model-thumb">
                          <CatalogImage fileId={image.file_id} alt="" />
                        </span>
                      )}
                      <span>{m.name}</span>
                    </button>
                  );
                })}
              </div>
              <p>
                {product.name}
                {chosen?.summary ? ` \u00b7 ${chosen.summary}` : chosen ? ` \u00b7 ${chosen.name}` : ""}
              </p>
            </div>
          )}
          {(product.patent || product.warranty) && (
            <div className="catalog-facts">
              {product.patent && (
                <div className="catalog-fact">
                  <small>Patent</small>
                  <strong>{product.patent}</strong>
                </div>
              )}
              {product.warranty && (
                <div className="catalog-fact">
                  <small>Warranty</small>
                  <strong>{product.warranty}</strong>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="catalog-product-info">
          <header className="catalog-product-head">
            {(product.eyebrow || category) && <span className="catalog-eyebrow">{product.eyebrow || category}</span>}
            <h2>{product.name}</h2>
            {product.tagline && <p className="catalog-tagline">{product.tagline}</p>}
          </header>
          <div className="catalog-cta">
            <Button onClick={() => setAdding(true)}>
              <ListPlus size={16} /> Add to a project
            </Button>
            {models3d
              .filter((m) => !modelSource(m))
              .map((m) => (
                <Button asChild variant="outline" key={m.id}>
                  <a href={m.link} target="_blank" rel="noreferrer noopener">
                    <Box size={15} /> {m.title || (models3d.length > 1 ? "3D model" : "View in 3D")}
                  </a>
                </Button>
              ))}
            {manager && (
              <Button asChild variant="outline">
                <Link to={`/solution-browser/manage/p/${product.slug}`}>
                  <Pencil size={15} /> Edit
                </Link>
              </Button>
            )}
          </div>
          {(lines.length > 0 || product.highlights.length > 0) && (
            <section className="catalog-overview" aria-label="Overview">
              <h3>Overview</h3>
              {lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              {product.highlights.length > 0 && (
                <ul>
                  {product.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {product.attributes.length > 0 && (
            <section className="catalog-specs" aria-label="Specifications">
              <h3>Specifications</h3>
              <table>
                <tbody>
                  {product.attributes.map((a) => (
                    <tr key={a.label}>
                      <th scope="row">{a.label}</th>
                      <td>
                        {a.value}
                        {a.unit && <span> {a.unit}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      </div>
      {documents.length > 0 && (
        <section className="catalog-documents" aria-label="Documents">
          <h3>Documents</h3>
          <ul>
            {documents.map((d) => (
              <li key={d.id}>
                {/3d|cad|bim/i.test(d.title) ? <Box size={22} strokeWidth={1.4} /> : <FileText size={22} strokeWidth={1.4} />}
                <span>{d.title || "Document"}</span>
                <a href={d.link} target="_blank" rel="noreferrer noopener">
                  Open <ExternalLink size={13} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {product.use_cases.length > 0 && (
        <section className="catalog-usecases" aria-label="Use cases">
          <span className="catalog-eyebrow">Trusted by</span>
          <h3>Use cases</h3>
          <ul>
            {product.use_cases.map((u) => (
              <li key={u.id}>
                <span className="catalog-usecase-logo">
                  {u.logo_file_id ? <CatalogImage fileId={u.logo_file_id} alt={`${u.client} logo`} /> : <Building2 size={26} strokeWidth={1.3} />}
                </span>
                <div>
                  <p className="catalog-usecase-client">
                    <strong>{u.client}</strong>
                    {u.sector && <small>{u.sector}</small>}
                  </p>
                  {u.title && <h4>{u.title}</h4>}
                  {u.text && u.text.split("\n").filter((l) => l.trim()).map((line, i) => <p key={i}>{line}</p>)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ModelDialog model={viewing} open={!!viewing} onOpenChange={(open) => !open && setViewing(null)} />
      {catalog && <CompatibleEquipment product={product} catalog={catalog} />}
      <section className="catalog-quote" aria-label="Add to a project">
        <h3>Interested in {product.name}?</h3>
        <p>Add it to a project with the model and the quantity you need.</p>
        <Button onClick={() => setAdding(true)}>
          <ListPlus size={16} /> Add to a project
        </Button>
      </section>
      {product.related_cards.length > 0 && (
        <section className="catalog-related" aria-label="Often paired with">
          <span className="catalog-eyebrow">Complete the system</span>
          <h3>Often paired with</h3>
          <div className="catalog-grid">
            {product.related_cards.map((p) => (
              <ProductTile key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
      <AddToProjectDialog
        product={{ id: product.id, name: product.name }}
        models={product.models.map((m) => m.name)}
        open={adding}
        onOpenChange={setAdding}
      />
    </article>
  );
}
