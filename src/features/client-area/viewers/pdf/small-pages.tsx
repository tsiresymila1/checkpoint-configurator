import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/features/client-area/language";

const WIDTH = 220;

type Props = { document: PDFDocumentProxy; current: number; onOpen: (page: number) => void };

/** Every page as a small picture, beside the document. */
export default function SmallPages({ document, current, onOpen }: Props) {
  return (
    <div className="w-36 shrink-0 overflow-y-auto border-r border-border max-sm:w-24">
      {Array.from({ length: document.numPages }, (_, index) => index + 1).map((page) => (
        <SmallPage key={page} document={document} page={page} current={page === current} onOpen={() => onOpen(page)} />
      ))}
    </div>
  );
}

type PageProps = { document: PDFDocumentProxy; page: number; current: boolean; onOpen: () => void };

/** Drawn when it comes into view. */
function SmallPage({ document, page, current, onOpen }: PageProps) {
  const { t } = useLanguage();
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    if (current) button.current?.scrollIntoView({ block: "nearest" });
  }, [current]);

  useEffect(() => {
    async function draw() {
      const sheet = await document.getPage(page);
      const target = canvas.current;
      if (!target) return;
      const viewport = sheet.getViewport({ scale: WIDTH / sheet.getViewport({ scale: 1 }).width });
      target.width = viewport.width;
      target.height = viewport.height;
      await sheet.render({ canvas: target, viewport }).promise;
      setDrawn(true);
    }
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      draw().catch(() => undefined); // the document was closed meanwhile
    });
    seen.observe(button.current!);
    return () => seen.disconnect();
  }, [document, page]);

  return (
    <button
      ref={button}
      type="button"
      onClick={onOpen}
      aria-current={current ? "page" : undefined}
      aria-label={t("Page {n}", { n: page })}
      className="grid w-full justify-items-center gap-1 p-2 text-xs aria-[current=page]:[&>canvas]:outline-brand-aqua"
    >
      <canvas
        ref={canvas}
        width={WIDTH}
        height={150}
        className={`h-auto w-full bg-white shadow-sm outline-2 outline-offset-2 outline-transparent ${drawn ? "" : "animate-pulse"}`}
      />
      {page}
    </button>
  );
}
