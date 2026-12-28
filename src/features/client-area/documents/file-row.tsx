import { Box, Download, Eye, FileText, Image } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadLink, type MyFile, type MyJob } from "@/features/client-area/client-api";
import FileWindow from "@/features/client-area/documents/file-window";
import { viewerOf } from "@/features/client-area/documents/file-kinds";
import { useLanguage } from "@/features/client-area/language";
import { DownloadButton } from "@/features/client-area/ui/links";

const ICONS = { model: Box, picture: Image, pdf: FileText, video: FileText, other: FileText };

type Props = { file: MyFile; job?: MyJob; compact?: boolean };

/** One document: name, category, size and date, then view and download. With `job`, the project is written too. */
export default function FileRow({ file, job, compact }: Props) {
  const { t, date, size } = useLanguage();
  const [open, setOpen] = useState(false);
  const Icon = ICONS[viewerOf(file.name)];
  const facts = [job?.name, t(file.category), size(file.bytes), file.published_on && date(file.published_on)];
  return (
    <div className="flex items-center gap-3 border-t border-border py-3 first:border-t-0 [h2+&]:border-t-0">
      <Icon aria-hidden className="size-5 text-brand-aqua-ink" />
      <div className="min-w-0 flex-1">
        <span className="block font-medium break-words">{file.name}</span>
        <span className="text-xs text-muted-foreground">{facts.filter(Boolean).join(" · ")}</span>
      </div>
      <Button variant="outline" size="lg" className="px-4" aria-label={`${t("View")}: ${file.name}`} onClick={() => setOpen(true)}>
        <Eye aria-hidden />
        <span className="max-sm:hidden">{t("View")}</span>
      </Button>
      {!compact && (
        <DownloadButton href={downloadLink(file.id)}>
          <Download aria-hidden />
          <span className="max-sm:sr-only">{t("Download")}</span>
        </DownloadButton>
      )}
      {open && <FileWindow file={file} onClose={() => setOpen(false)} />}
    </div>
  );
}
