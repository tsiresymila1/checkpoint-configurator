import { Box, Download, FileText, Image, Play, type LucideIcon } from "lucide-react";
import { myFileLink, type MyFile } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { Empty } from "@/features/jobs/page/panel";

function iconOf({ name, category }: MyFile): LucideIcon {
  if (category === "3D models") return Box;
  if (/\.(mp4|webm|mov)$/i.test(name)) return Play;
  return /\.(png|jpe?g|webp)$/i.test(name) ? Image : FileText;
}

/** The server decides if a file opens in the browser or is downloaded. */
export default function FileList({ files, showProject }: { files: MyFile[]; showProject?: boolean }) {
  const { t, date, size } = useLanguage();
  if (!files.length) return <Empty>{t("Documents appear here as soon as your Checkpoint team shares them.")}</Empty>;
  return (
    <ul>
      {files.map((file) => {
        const Icon = iconOf(file);
        const shared = file.published_on && t("Shared {date}", { date: date(file.published_on) });
        const facts = [showProject && file.job_name, t(file.category), size(file.bytes), shared];
        return (
          <li key={file.id} className="border-b border-border">
            <a
              href={myFileLink(file.id)}
              target="_blank"
              rel="noreferrer"
              className="group flex items-center gap-4 py-3.5 text-foreground"
            >
              <Icon size={20} className="shrink-0 text-[#258f89]" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm break-words group-hover:underline">{file.name}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{facts.filter(Boolean).join(" · ")}</span>
              </span>
              <Download size={16} className="shrink-0 text-muted-foreground" aria-hidden />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
