import { lazy, Suspense, type MouseEvent } from "react";
import { viewerOf } from "@/features/client-area/documents/file-kinds";
import { useLanguage } from "@/features/client-area/language";
import Picture from "@/features/client-area/viewers/picture";
import Waiting from "@/features/client-area/viewers/waiting";

const PdfPage = lazy(() => import("@/features/client-area/viewers/pdf/pdf-page"));

/** A place on the drawing, in percent from the top left corner. */
export type Spot = { x: number; y: number };
type Props = { src: string; name: string; spot?: Spot; onPick?: (spot: Spot) => void };

/** The first page of a drawing. With `onPick`, a click marks the place of the problem. */
export default function Drawing({ src, name, spot, onPick }: Props) {
  const { t } = useLanguage();
  function pick(event: MouseEvent<HTMLButtonElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const percent = (value: number, size: number) => Math.round((1000 * value) / size) / 10;
    onPick?.({ x: percent(event.clientX - left, width), y: percent(event.clientY - top, height) });
  }
  return (
    <div className="flex min-h-40 justify-center overflow-hidden rounded-md border border-border bg-muted">
      <div className="relative w-fit min-w-40 bg-white">
        {viewerOf(name) === "picture" ? (
          <Picture src={src} alt={name} frame="min-h-40 min-w-64" className="block max-h-[60vh] max-w-full" />
        ) : (
          <Suspense fallback={<Waiting text="Opening the document…" className="text-slate-700" />}>
            <PdfPage src={src} name={name} />
          </Suspense>
        )}
        {onPick && (
          <button type="button" aria-label={t("Click to mark the problem on the drawing")} onClick={pick} className="absolute inset-0 cursor-crosshair" />
        )}
        {spot && (
          <span
            aria-hidden
            style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
            className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-red-600 bg-red-600/25 shadow"
          />
        )}
      </div>
    </div>
  );
}
