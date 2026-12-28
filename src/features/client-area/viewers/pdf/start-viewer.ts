import type { PDFDocumentProxy } from "pdfjs-dist";
import "pdfjs-dist/legacy/web/pdf_viewer.css";
import { openPdf, pdfjs } from "@/features/client-area/viewers/pdf/open-pdf";

export type Found = { current: number; total: number };
export type Changes = { loaded?: number; document?: PDFDocumentProxy; ready?: boolean; page?: number; zoom?: number; found?: Found };

/** Shows a PDF in `container` and tells every change. Answers the actions of the toolbar. */
export async function startViewer(src: string, container: HTMLDivElement, tell: (changes: Changes) => void, signal: AbortSignal) {
  Object.assign(globalThis, { pdfjsLib: await pdfjs() }); // pdf_viewer.mjs reads it from there
  const web = await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
  const task = await openPdf(src);
  signal.addEventListener("abort", () => void task.destroy());
  task.onProgress = ({ loaded, total }: { loaded: number; total: number }) =>
    total && tell({ loaded: Math.min(100, Math.round((100 * loaded) / total)) });
  const document = await task.promise;
  signal.throwIfAborted();

  const eventBus = new web.EventBus();
  const linkService = new web.PDFLinkService({ eventBus, externalLinkTarget: 2 });
  const findController = new web.PDFFindController({ eventBus, linkService });
  const viewer = new web.PDFViewer({ container, eventBus, linkService, findController, annotationMode: 1 });
  const tellFound = ({ matchesCount }: { matchesCount?: Found }) => tell({ found: matchesCount });
  linkService.setViewer(viewer);
  eventBus.on("pagesinit", () => {
    viewer.currentScaleValue = "page-width";
    tell({ ready: true });
  });
  eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => tell({ page: pageNumber }));
  eventBus.on("scalechanging", ({ scale }: { scale: number }) => tell({ zoom: Math.round(scale * 100) }));
  eventBus.on("updatefindmatchescount", tellFound);
  eventBus.on("updatefindcontrolstate", tellFound);
  viewer.setDocument(document);
  linkService.setDocument(document, null);
  tell({ document });

  // The page keeps filling the frame when the window or the small pages change its size.
  const resize = new ResizeObserver(() => {
    const scale = viewer.currentScaleValue as string | null; // null until the pages are there
    if (scale?.startsWith("page-")) viewer.currentScaleValue = scale;
  });
  resize.observe(container);
  signal.addEventListener("abort", () => resize.disconnect());

  return {
    open: (page: number) => void (viewer.currentPageNumber = Math.min(document.numPages, Math.max(1, page || 1))),
    fit: (scale: "page-width" | "page-fit") => void (viewer.currentScaleValue = scale),
    zoomIn: () => viewer.increaseScale(),
    zoomOut: () => viewer.decreaseScale(),
    turn: () => void (viewer.pagesRotation = (viewer.pagesRotation + 90) % 360),
    search(query: string, step?: "next" | "previous") {
      const options = { caseSensitive: false, entireWord: false, highlightAll: true, matchDiacritics: false };
      eventBus.dispatch("find", { source: null, type: step ? "again" : "", query, findPrevious: step === "previous", ...options });
    },
    endSearch: () => eventBus.dispatch("findbarclose", { source: null }),
  };
}

export type Actions = Awaited<ReturnType<typeof startViewer>>;
