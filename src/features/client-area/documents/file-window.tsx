import { Download } from "lucide-react";
import { lazy, Suspense } from "react";
import { downloadLink, fileLink, type MyFile } from "@/features/client-area/client-api";
import { viewerOf } from "@/features/client-area/documents/file-kinds";
import { useLanguage } from "@/features/client-area/language";
import { DownloadButton } from "@/features/client-area/ui/links";
import Window from "@/features/client-area/ui/window";
import Picture from "@/features/client-area/viewers/picture";
import Player from "@/features/client-area/viewers/player";
import Waiting from "@/features/client-area/viewers/waiting";

// Large libraries: downloaded only when somebody opens such a file.
const PdfViewer = lazy(() => import("@/features/client-area/viewers/pdf/pdf-viewer"));
const ModelViewer = lazy(() => import("@/features/client-area/viewers/model-viewer"));

export default function FileWindow({ file, onClose }: { file: MyFile; onClose: () => void }) {
  const { t, size } = useLanguage();
  const kind = viewerOf(file.name);
  const width = kind === "pdf" || kind === "model" ? "large" : "medium";
  return (
    <Window title={file.name} text={`${t(file.category)} · ${size(file.bytes)}`} width={width} onClose={onClose}>
      <Suspense fallback={<div className="relative min-h-60"><Waiting text="Opening the document…" /></div>}>
        <Content file={file} kind={kind} />
      </Suspense>
      <div className="justify-self-end">
        <DownloadButton href={downloadLink(file.id)}>
          <Download aria-hidden /> {t("Download")}
        </DownloadButton>
      </div>
    </Window>
  );
}

function Content({ file, kind }: { file: MyFile; kind: ReturnType<typeof viewerOf> }) {
  const { t } = useLanguage();
  const src = fileLink(file.id);
  if (kind === "pdf") return <div className="h-[72dvh] min-w-0"><PdfViewer src={src} name={file.name} /></div>;
  if (kind === "model") return <ModelViewer src={src} name={file.name} />;
  if (kind === "picture")
    return <Picture src={src} alt={file.name} frame="mx-auto min-h-48 min-w-64" className="mx-auto max-h-[72dvh] max-w-full rounded-md object-contain" />;
  if (kind === "video") return <div className="relative aspect-video overflow-hidden rounded-md bg-black"><Player src={src} /></div>;
  return <p className="py-6 text-muted-foreground">{t("This file type cannot be previewed. Download it to open it.")}</p>;
}
