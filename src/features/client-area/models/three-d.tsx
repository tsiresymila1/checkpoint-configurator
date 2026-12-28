import { Download, Eye } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadLink, fileLink, type MyFile } from "@/features/client-area/client-api";
import { viewerOf } from "@/features/client-area/documents/file-kinds";
import FileWindow from "@/features/client-area/documents/file-window";
import { useLanguage } from "@/features/client-area/language";
import { Empty } from "@/features/client-area/ui/card";
import { DownloadButton } from "@/features/client-area/ui/links";
import Picture from "@/features/client-area/viewers/picture";
import Waiting from "@/features/client-area/viewers/waiting";

const ModelViewer = lazy(() => import("@/features/client-area/viewers/model-viewer"));

/** The models, shown right in the page, then the pictures made from them. */
export default function ThreeD({ files }: { files: MyFile[] }) {
  const { t, date, size } = useLanguage();
  const models = files.filter((file) => viewerOf(file.name) === "model");
  const pictures = files.filter((file) => viewerOf(file.name) === "picture");
  const [chosen, setChosen] = useState("");
  const model = models.find((file) => file.id === chosen) ?? models[0];
  if (!model && !pictures.length)
    return <Empty title="No 3D view yet" text="The 3D models and pictures of your project will appear here." />;
  return (
    <div className="grid gap-8">
      {model && (
        <section>
          {models.length > 1 && (
            <div role="group" aria-label={t("3D models")} className="mb-3 flex flex-wrap gap-2">
              {models.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  aria-pressed={file === model}
                  onClick={() => setChosen(file.id)}
                  className="rounded-full border border-border px-3 py-1 text-sm transition hover:border-ring aria-pressed:border-transparent aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  {file.name.replace(/\.\w+$/, "")}
                </button>
              ))}
            </div>
          )}
          <Suspense fallback={<div className="relative h-[60vh]"><Waiting text="Loading the 3D model…" /></div>}>
            <ModelViewer key={model.id} src={fileLink(model.id)} name={model.name} />
          </Suspense>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="font-medium break-words">{model.name}</span>
            <span className="text-xs text-muted-foreground">
              {[size(model.bytes), model.published_on && date(model.published_on)].filter(Boolean).join(" · ")}
            </span>
            <div className="ml-auto">
              <DownloadButton href={downloadLink(model.id)}>
                <Download aria-hidden /> {t("Download")}
              </DownloadButton>
            </div>
          </div>
        </section>
      )}
      {pictures.length > 0 && (
        <section>
          <h3 className="mb-3 text-base font-semibold">{t("Renders")}</h3>
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {pictures.map((file) => (
              <Render key={file.id} file={file} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Render({ file }: { file: MyFile }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-card">
      <Picture src={fileLink(file.id)} alt={file.name} frame="aspect-[3/2] w-full" className="size-full object-cover" quiet />
      <figcaption className="flex items-center gap-2 p-3">
        <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
        <Button variant="outline" size="lg" className="px-4" onClick={() => setOpen(true)}>
          <Eye aria-hidden /> {t("View")}
        </Button>
      </figcaption>
      {open && <FileWindow file={file} onClose={() => setOpen(false)} />}
    </figure>
  );
}
