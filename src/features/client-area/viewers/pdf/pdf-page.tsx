import { useEffect, useRef, useState } from "react";
import { openPdf } from "@/features/client-area/viewers/pdf/open-pdf";
import Waiting, { Failed } from "@/features/client-area/viewers/waiting";

const LONGEST_SIDE = 1800;

/** The first page as a picture, for the drawings on which a problem is marked. */
export default function PdfPage({ src, name }: { src: string; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let closed = false;
    const opening = openPdf(src);
    async function draw() {
      const page = await (await (await opening).promise).getPage(1);
      const target = canvas.current;
      if (closed || !target) return;
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONGEST_SIDE / Math.max(width, height) });
      target.width = viewport.width;
      target.height = viewport.height;
      await page.render({ canvas: target, viewport }).promise;
      setState("ready");
    }
    draw().catch(() => !closed && setState("error"));
    return () => {
      closed = true;
      void opening.then((task) => task.destroy());
    };
  }, [src]);

  return (
    <>
      <canvas ref={canvas} role="img" aria-label={name} width={900} height={600} className="block max-h-[60vh] max-w-full" />
      {state === "loading" && <Waiting text="Opening the document…" className="text-slate-700" />}
      {state === "error" && <Failed text="This document could not be displayed. Download it to open it." className="text-slate-700" />}
    </>
  );
}
