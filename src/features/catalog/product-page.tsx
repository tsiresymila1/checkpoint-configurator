import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router";
import { ExternalLink, FileText, ListPlus, Pencil, PlayCircle, ShieldCheck } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { CatalogImage } from "./catalog-image";
import { ProductTile } from "./browse-page";
import { AddToProjectDialog } from "./selection";
import type { MediaItem, Product } from "./types";

/** The big picture of the gallery: an image, a video player, or a link to a video kept elsewhere. */
function Stage({ item, name }: { item?: MediaItem; name: string }) {
  if (!item) return <span className="catalog-stage-empty">No picture yet</span>;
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

export default function ProductPage() {
  const { slug = "" } = useParams();
  const { manager } = useOutletContext<{ manager: boolean }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  const [model, setModel] = useState("");
  const [adding, setAdding] = useState(false);
  const [categories, setCategories] = useState<Record<string, string>>({});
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
    void api<{ categories: { id: string; name: string }[] }>("/catalog")
      .then((c) => setCategories(Object.fromEntries(c.categories.map((x) => [x.id, x.name]))))
      .catch(() => undefined);
  }, []);
  const gallery = useMemo(() => (product?.media ?? []).filter((m) => m.kind !== "document"), [product]);
  const documents = (product?.media ?? []).filter((m) => m.kind === "document");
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
      <header className="catalog-product-head">
        {(product.eyebrow || category) && <span className="catalog-eyebrow">{product.eyebrow || category}</span>}
        <h2>{product.name}</h2>
        {product.tagline && <p className="catalog-tagline">{product.tagline}</p>}
      </header>
      <div className="catalog-gallery">
        <div className="catalog-stage">
          <Stage item={gallery[current]} name={product.name} />
        </div>
        {gallery.length > 1 && (
          <ul className="catalog-thumbs" aria-label="Pictures">
            {gallery.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={i === current ? "is-current" : ""}
                  aria-label={item.title || `${item.kind} ${i + 1}`}
                  aria-current={i === current}
                  onClick={() => setCurrent(i)}
                >
                  {item.kind === "video" ? <PlayCircle size={22} strokeWidth={1.4} /> : <CatalogImage fileId={item.file_id} alt="" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {product.models.length > 0 && (
        <div className="catalog-models" role="radiogroup" aria-label="Model">
          <span>Model</span>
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
                  {m.name}
                </button>
              );
            })}
          </div>
          {chosen?.summary && <small>{chosen.summary}</small>}
        </div>
      )}
      {(product.patent || product.warranty) && (
        <div className="catalog-facts">
          {product.patent && <p className="catalog-patent">{product.patent}</p>}
          {product.warranty && (
            <p className="catalog-warranty">
              <ShieldCheck size={16} /> {product.warranty}
            </p>
          )}
        </div>
      )}
      <div className="catalog-cta">
        <Button onClick={() => setAdding(true)}>
          <ListPlus size={16} /> Add to a project
        </Button>
        {manager && (
          <Button asChild variant="outline">
            <Link to={`/solution-browser/manage/p/${product.slug}`}>
              <Pencil size={15} /> Edit
            </Link>
          </Button>
        )}
      </div>
      {documents.length > 0 && (
        <section className="catalog-documents" aria-label="Documents">
          <h3>Documents</h3>
          <ul>
            {documents.map((d) => (
              <li key={d.id}>
                <FileText size={22} strokeWidth={1.4} />
                <span>{d.title || "Document"}</span>
                <a href={d.link} target="_blank" rel="noreferrer noopener">
                  Open <ExternalLink size={13} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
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
