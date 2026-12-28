import { ChevronLeft, ChevronRight, Maximize, Minus, PanelLeft, Plus, Printer, RotateCw, Search } from "lucide-react";
import { useLanguage } from "@/features/client-area/language";
import PageNumber from "@/features/client-area/viewers/pdf/page-number";
import { printFile } from "@/features/client-area/viewers/pdf/print-file";
import type { Actions, Changes } from "@/features/client-area/viewers/pdf/start-viewer";
import Tool from "@/features/client-area/viewers/pdf/tool";

type Props = {
  src: string;
  name: string;
  view: Changes;
  /** Missing while the document is being opened. */
  actions?: Actions;
  smallPages: boolean;
  onSmallPages: () => void;
  searching: boolean;
  onSearch: () => void;
  onFullScreen: () => void;
};

export default function PdfToolbar({ src, name, view, actions, smallPages, onSmallPages, searching, onSearch, onFullScreen }: Props) {
  const { t } = useLanguage();
  const off = !actions;
  const page = view.page!;
  const total = view.document?.numPages ?? 0;
  return (
    <div role="toolbar" aria-label={name} className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1 text-sm">
      <Tool label="Thumbnails" icon={PanelLeft} pressed={smallPages} disabled={off} onClick={onSmallPages} />
      <Tool label="Previous page" icon={ChevronLeft} disabled={off || page <= 1} onClick={() => actions?.open(page - 1)} />
      <PageNumber key={page} page={page} total={total} disabled={off} onOpen={(number) => actions?.open(number)} />
      <Tool label="Next page" icon={ChevronRight} disabled={off || page >= total} onClick={() => actions?.open(page + 1)} />
      <span className="flex-1 max-sm:hidden" />
      <div className="flex items-center gap-0.5">
        <Tool label="Zoom out" icon={Minus} disabled={off} onClick={actions?.zoomOut} />
        <button
          type="button"
          disabled={off}
          title={t("Fit the width")}
          aria-label={`${t("Fit the width")}, ${view.zoom} %`}
          onClick={() => actions?.fit("page-width")}
          className="h-9 min-w-14 rounded-md px-1 tabular-nums hover:bg-muted disabled:opacity-35"
        >
          {view.zoom} %
        </button>
        <Tool label="Zoom in" icon={Plus} disabled={off} onClick={actions?.zoomIn} />
        <button
          type="button"
          disabled={off}
          onClick={() => actions?.fit("page-fit")}
          className="h-9 rounded-md px-2 hover:bg-muted disabled:opacity-35 max-sm:hidden"
        >
          {t("Whole page")}
        </button>
        <Tool label="Rotate" icon={RotateCw} disabled={off} onClick={actions?.turn} />
      </div>
      <span className="flex-1" />
      <Tool label="Search in the document" icon={Search} pressed={searching} disabled={off} onClick={onSearch} />
      <Tool label="Print" icon={Printer} disabled={off} onClick={() => printFile(src)} />
      <Tool label="Full screen" icon={Maximize} disabled={off} onClick={onFullScreen} />
    </div>
  );
}
