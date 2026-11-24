import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, ImageOff, Images } from "lucide-react";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { PhotoFolder, RecordPhotos } from "./geoview-types";

const SHOWN = 6; // thumbnails per folder before "Show all"
const photoUrl = (id: string, size: "thumb" | "large") =>
  `/api/projects/sources/zoho/geoview/photo?id=${encodeURIComponent(id)}&size=${size}`;
const fileUrl = (id: string) => `https://workdrive.zoho.com/file/${encodeURIComponent(id)}`;

const WORKERS = 2; // WorkDrive answers slowly (a few seconds a photo) and gains nothing from more at once

/** The thumbnails of the shown photos, read two at a time and in order: a request per photo at once would hold every
 *  connection of the page for a minute and keep the rest of the panel waiting. */
function useThumbnails(ids: string[], scope: string) {
  const urls = useRef(new Map<string, string>());
  const failed = useRef(new Set<string>());
  const busy = useRef(new Set<string>());
  const mounted = useRef(true);
  const [, redraw] = useState(0);
  useEffect(() => {
    mounted.current = true;
    const kept = urls.current;
    return () => {
      mounted.current = false;
      kept.forEach((url) => URL.revokeObjectURL(url));
      kept.clear();
      failed.current.clear();
      busy.current.clear();
    };
  }, [scope]);
  const wanted = ids.join(",");
  useEffect(() => {
    const queue = ids.filter((id) => !urls.current.has(id) && !failed.current.has(id) && !busy.current.has(id));
    const work = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        if (urls.current.has(id) || busy.current.has(id)) continue;
        busy.current.add(id);
        try {
          const response = await fetch(photoUrl(id, "thumb"), { credentials: "same-origin" });
          if (!response.ok) throw new Error(String(response.status));
          const url = URL.createObjectURL(await response.blob());
          if (mounted.current) urls.current.set(id, url);
          else URL.revokeObjectURL(url);
        } catch {
          failed.current.add(id);
        }
        busy.current.delete(id);
        if (mounted.current) redraw((n) => n + 1);
      }
    };
    for (let i = 0; i < Math.min(WORKERS, queue.length); i += 1) void work();
  }, [wanted, scope]);
  return { url: (id: string) => urls.current.get(id), failed: (id: string) => failed.current.has(id) };
}

/** A photo that cannot be shown here (HEIC, too large, damaged): its name and a way to WorkDrive instead. */
function Missing({ name, id }: { name: string; id: string }) {
  return (
    <a className="geoview-photo-missing" href={fileUrl(id)} target="_blank" rel="noreferrer noopener" title={name}>
      <ImageOff size={18} />
      <span>{name}</span>
    </a>
  );
}

function Viewer({
  folder,
  index,
  onIndex,
  onClose,
}: {
  folder: PhotoFolder;
  index: number;
  onIndex: (next: number) => void;
  onClose: () => void;
}) {
  const photo = folder.photos[index];
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const last = folder.photos.length - 1;
  const go = (step: number) => onIndex((index + step + folder.photos.length) % folder.photos.length);
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [photo.id]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="geoview-viewer sm:max-w-4xl" aria-describedby={undefined}>
        <DialogTitle className="geoview-viewer-title">{photo.name}</DialogTitle>
        <DialogDescription className="sr-only">
          Photo {index + 1} of {last + 1} in {folder.name}
        </DialogDescription>
        <div className="geoview-viewer-stage">
          {failed ? (
            <Missing name={photo.name} id={photo.id} />
          ) : (
            <img
              key={photo.id}
              src={photoUrl(photo.id, "large")}
              alt={photo.name}
              className={loaded ? "is-loaded" : ""}
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
            />
          )}
          {!loaded && !failed && <p className="geoview-viewer-wait">Reading the photo from WorkDrive…</p>}
          {last > 0 && (
            <>
              <button type="button" className="geoview-viewer-nav is-prev" aria-label="Previous photo" onClick={() => go(-1)}>
                <ChevronLeft size={22} />
              </button>
              <button type="button" className="geoview-viewer-nav is-next" aria-label="Next photo" onClick={() => go(1)}>
                <ChevronRight size={22} />
              </button>
            </>
          )}
        </div>
        <div className="geoview-viewer-foot">
          <span>
            {index + 1} / {last + 1} · {folder.name}
          </span>
          <a className="geoview-detail-link" href={fileUrl(photo.id)} target="_blank" rel="noreferrer noopener">
            Open in WorkDrive <ExternalLink size={13} />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The photos of a deal or an account, from its folders in WorkDrive (Photos - Raw footage / Projects Photos). */
export function PhotoGallery({
  module,
  account,
  numbers,
  pipeline,
  hold = false,
}: {
  module: "Accounts" | "Deals";
  account: string;
  numbers: string[];
  pipeline: string;
  /** Wait: the number of the deal is still being read (looking without it would show the account's folders). */
  hold?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const key = [module, account, numbers.join(","), pipeline, attempt].join("|");
  const [state, setState] = useState<{ key: string; data: RecordPhotos | null; error: string } | null>(null);
  const [open, setOpen] = useState<{ folder: number; index: number } | null>(null);
  const [all, setAll] = useState<Set<string>>(new Set());
  // Only an unfolded folder reads its photos: they come slowly, and an account can have a dozen folders.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (hold) return;
    let live = true;
    setOpen(null);
    setAll(new Set());
    setUnfolded(new Set());
    const query = new URLSearchParams({ module, account, numbers: numbers.join(","), pipeline });
    void api<RecordPhotos>(`/projects/sources/zoho/geoview/photos?${query}`)
      .then((data) => {
        if (!live) return;
        setState({ key, data, error: "" });
        const first = data.folders.find((f) => f.photos.length);
        if (first) setUnfolded(new Set([first.id]));
      })
      .catch((e) => live && setState({ key, data: null, error: (e as Error).message }));
    return () => {
      live = false;
    };
  }, [key, hold]);
  const current = state?.key === key ? state : null;
  const folders = current?.data?.folders ?? [];
  const total = folders.reduce((sum, f) => sum + f.photos.length, 0);
  const thumbs = useThumbnails(
    folders.flatMap((folder) =>
      unfolded.has(folder.id) ? (all.has(folder.id) ? folder.photos : folder.photos.slice(0, SHOWN)).map((p) => p.id) : [],
    ),
    key,
  );
  return (
    <section className="geoview-detail-deals geoview-photos" aria-label="Photos">
      <h3>
        <Images size={13} /> Photos
        {total > 0 && <small> · {total}{folders.some((f) => f.more) ? "+" : ""}</small>}
      </h3>
      {!current && <p>Looking for the photo folders in WorkDrive…</p>}
      {current?.error && (
        <p>
          The photos could not be read: {current.error}{" "}
          <button type="button" className="geoview-photo-more" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {current?.data && !folders.length && (
        <p>No photo folder found for this {module === "Deals" ? "deal" : "account"} in Photos - Raw footage.</p>
      )}
      {folders.map((folder, f) => {
        const shown = all.has(folder.id) ? folder.photos : folder.photos.slice(0, SHOWN);
        const isOpen = unfolded.has(folder.id);
        return (
          <div className="geoview-photo-folder" key={folder.id}>
            <div className="geoview-photo-head">
              <button
                type="button"
                className="geoview-photo-fold"
                aria-expanded={isOpen}
                disabled={!folder.photos.length}
                onClick={() =>
                  setUnfolded((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(folder.id)) next.add(folder.id);
                    return next;
                  })
                }
              >
                <ChevronDown size={14} className={isOpen ? "" : "is-folded"} />
                <strong title={folder.name}>{folder.name}</strong>
              </button>
              <a className="geoview-detail-link" href={folder.url} target="_blank" rel="noreferrer noopener">
                WorkDrive <ExternalLink size={12} />
              </a>
            </div>
            <span className="geoview-photo-meta">
              {folder.pipeline} · {folder.count}
              {folder.more ? "+" : ""} {folder.count === 1 ? "photo" : "photos"}
              {folder.match === "account" && " · found by the account name"}
            </span>
            {isOpen && folder.photos.length ? (
              <div className="geoview-photo-grid">
                {shown.map((photo) =>
                  thumbs.failed(photo.id) ? (
                    <Missing key={photo.id} name={photo.name} id={photo.id} />
                  ) : (
                    <button
                      type="button"
                      key={photo.id}
                      className={`geoview-photo-tile ${thumbs.url(photo.id) ? "" : "is-waiting"}`}
                      title={photo.name}
                      onClick={() => setOpen({ folder: f, index: folder.photos.indexOf(photo) })}
                    >
                      {thumbs.url(photo.id) && <img src={thumbs.url(photo.id)} alt={photo.name} />}
                    </button>
                  ),
                )}
              </div>
            ) : (
              !folder.photos.length && <p>No photo in this folder.</p>
            )}
            {isOpen && folder.photos.length > SHOWN && !all.has(folder.id) && (
              <button
                type="button"
                className="geoview-photo-more"
                onClick={() => setAll((prev) => new Set(prev).add(folder.id))}
              >
                Show all {folder.photos.length} photos
              </button>
            )}
          </div>
        );
      })}
      {open && folders[open.folder] && (
        <Viewer
          folder={folders[open.folder]}
          index={open.index}
          onIndex={(index) => setOpen({ folder: open.folder, index })}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
