import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";

// The images already read in this visit (object URLs): going back to a page does not ask for them again.
const seen = new Map<string, string>();
const RETRY_MS = 3000;
const MAX_TRIES = 80;

/** An image of the catalog. The server reads it from WorkDrive, which takes seconds the first time: until then it
 *  answers "pending" and this asks again, while the frame shows a shimmer. */
export function CatalogImage({
  fileId,
  size = "thumb",
  alt = "",
  className = "",
}: {
  fileId: string;
  size?: "thumb" | "large";
  alt?: string;
  className?: string;
}) {
  const cacheKey = `${fileId}:${size}`;
  // A drawing that ships with the application (an address of the app, not a WorkDrive id) is shown as it is.
  const own = fileId.startsWith("/examples/");
  const [state, setState] = useState<{ key: string; url: string; failed: string }>(() => ({
    key: cacheKey,
    url: seen.get(cacheKey) ?? "",
    failed: "",
  }));
  useEffect(() => {
    if (own) return;
    const kept = seen.get(cacheKey);
    if (kept) {
      setState({ key: cacheKey, url: kept, failed: "" });
      return;
    }
    setState({ key: cacheKey, url: "", failed: "" });
    let live = true;
    let timer = 0;
    const load = async (attempt: number) => {
      try {
        const response = await fetch(`/api/catalog/media/${encodeURIComponent(fileId)}?size=${size}`, {
          credentials: "same-origin",
        });
        if (!live) return;
        if (response.status === 202) {
          if (attempt >= MAX_TRIES) setState({ key: cacheKey, url: "", failed: "WorkDrive is slow to answer." });
          else timer = window.setTimeout(() => void load(attempt + 1), RETRY_MS);
          return;
        }
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          if (live) setState({ key: cacheKey, url: "", failed: typeof body?.detail === "string" ? body.detail : "No image." });
          return;
        }
        const url = URL.createObjectURL(await response.blob());
        seen.set(cacheKey, url);
        if (live) setState({ key: cacheKey, url, failed: "" });
      } catch {
        if (live) setState({ key: cacheKey, url: "", failed: "The image could not be loaded." });
      }
    };
    void load(0);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [cacheKey, own]);
  if (own) return <img className={className} src={fileId} alt={alt} loading="lazy" />;
  const current = state.key === cacheKey ? state : { key: cacheKey, url: seen.get(cacheKey) ?? "", failed: "" };
  if (current.url) return <img className={className} src={current.url} alt={alt} />;
  if (current.failed)
    return (
      <span className={`catalog-image-missing ${className}`} title={current.failed} role="img" aria-label={alt || current.failed}>
        <ImageOff size={22} strokeWidth={1.5} />
      </span>
    );
  return <span className={`catalog-image-wait ${className}`} aria-hidden="true" />;
}
