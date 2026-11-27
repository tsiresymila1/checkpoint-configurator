import { lazy, Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MediaItem } from "./types";

// three.js is large: it is read only when somebody opens a model.
const ModelViewer = lazy(() => import("./model-viewer"));

/** Where the viewer reads the model: the catalog's WorkDrive route, or the link itself when it is a direct .stl or .glb file. */
export function modelSource(model: MediaItem): string {
  if (model.source === "workdrive" && model.file_id) return `/api/catalog/models/${encodeURIComponent(model.file_id)}`;
  // The models that ship with the application (the examples) are read from the application itself.
  if (/^\/examples\/[a-z0-9-]+\.(?:stl|glb)$/.test(model.link)) return model.link;
  return /^https:\/\/[^?#]+\.(?:stl|glb)(?:[?#].*)?$/i.test(model.link) ? model.link : "";
}

/** The 3D model in a window, turnable with the mouse or a finger; the original stays one click away. */
export function ModelDialog({ model, open, onOpenChange }: { model: MediaItem | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const src = model ? modelSource(model) : "";
  return (
    <Dialog open={open && !!model && !!src} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-model">
        <DialogHeader>
          <DialogTitle>{model?.title || "3D model"}</DialogTitle>
          <DialogDescription>Drag to turn it, scroll or pinch to zoom, right-drag to move it.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {open && src && (
            <Suspense fallback={<p className="catalog-stl-message" role="status">Opening the viewer…</p>}>
              <ModelViewer src={src} />
            </Suspense>
          )}
          {model && (
            <p className="catalog-model-open">
              <Button asChild variant="ghost" size="sm">
                <a href={model.link} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={13} /> Open the original
                </a>
              </Button>
            </p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
