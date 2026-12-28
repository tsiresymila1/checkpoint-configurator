import { useEffect, useRef, useState } from "react";
import PdfSearch from "@/features/client-area/viewers/pdf/pdf-search";
import PdfToolbar from "@/features/client-area/viewers/pdf/pdf-toolbar";
import SmallPages from "@/features/client-area/viewers/pdf/small-pages";
import { startViewer, type Actions, type Changes } from "@/features/client-area/viewers/pdf/start-viewer";
import { toggleFullScreen } from "@/features/client-area/viewers/full-screen";
import Waiting, { Failed } from "@/features/client-area/viewers/waiting";

/** A PDF reader: all the pages, zoom, rotation, search in the text, print and full screen. */
export default function PdfViewer({ src, name }: { src: string; name: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [actions, setActions] = useState<Actions>();
  const [view, setView] = useState<Changes>({ page: 1, zoom: 100 });
  const [failed, setFailed] = useState(false);
  const [smallPages, setSmallPages] = useState(false);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const closing = new AbortController();
    const { signal } = closing;
    const tell = (changes: Changes) => !signal.aborted && setView((view) => ({ ...view, ...changes }));
    startViewer(src, container.current!, tell, signal).then(setActions, () => !signal.aborted && setFailed(true));
    return () => closing.abort();
  }, [src]);

  return (
    <div
      ref={frame}
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return;
        event.preventDefault();
        setSearching(true);
      }}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border border-border bg-card fullscreen:rounded-none"
    >
      <PdfToolbar
        src={src}
        name={name}
        view={view}
        actions={view.ready ? actions : undefined}
        smallPages={smallPages}
        onSmallPages={() => setSmallPages(!smallPages)}
        searching={searching}
        onSearch={() => setSearching(!searching)}
        onFullScreen={() => toggleFullScreen(frame.current!)}
      />
      {searching && actions && <PdfSearch actions={actions} found={view.found} onClose={() => setSearching(false)} />}
      <div className="flex min-h-0 flex-1">
        {smallPages && view.document && <SmallPages document={view.document} current={view.page!} onOpen={actions!.open} />}
        <div className="relative min-w-0 flex-1 bg-slate-300 dark:bg-slate-800">
          <div ref={container} tabIndex={0} aria-label={name} className="absolute inset-0 overflow-auto outline-none">
            <div className="pdfViewer" />
          </div>
          {!view.ready && !failed && <Waiting text="Opening the document…" percent={view.loaded} />}
          {failed && <Failed text="This document could not be displayed. Download it to open it." />}
        </div>
      </div>
    </div>
  );
}
