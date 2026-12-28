import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { decoderPath } from "@/decoders";

/** pdf.js is large: it is downloaded only when somebody opens a PDF. */
export async function pdfjs() {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc = worker;
  return lib;
}

export async function openPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const lib = await pdfjs();
  return lib.getDocument({
    url,
    wasmUrl: decoderPath("wasm"),
    cMapUrl: decoderPath("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: decoderPath("fonts"),
    iccUrl: decoderPath("colors"),
  });
}
