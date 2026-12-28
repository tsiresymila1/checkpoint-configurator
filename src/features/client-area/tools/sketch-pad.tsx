import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useArea } from "@/features/client-area/area";
import { sendDocument, UPLOADS, type MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { HEIGHT, useDrawing, WIDTH } from "@/features/client-area/tools/use-drawing";
import { useNotice } from "@/features/client-area/ui/notice";
import { sendPieces } from "@/features/jobs/files/send-pieces";

const COLORS = ["#1d324d", "#d63b3b", "#1f8a4c", "#2f6fd6", "#e0a100"];

/** A simple drawing pad. The sketch is a document of the project, once the team has accepted it. */
export default function SketchPad({ job }: { job: MyJob }) {
  const { t } = useLanguage();
  const { change } = useArea();
  const notify = useNotice();
  const [color, setColor] = useState<string | null>(COLORS[0]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { canvas, events, undo, clear, toFile, empty } = useDrawing(color);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const upload = await sendPieces(UPLOADS, await toFile(`${title.trim() || t("Sketch")}.png`));
      change(await sendDocument(job.id, { ...upload, category: "Sketches" }));
      notify("Sketch sent. Your Checkpoint team will review it before it is shared.");
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div role="toolbar" aria-label={t("Drawing tools")} className="flex flex-wrap items-center gap-2">
        {COLORS.map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`${t("Pen color")} ${value}`}
            aria-pressed={color === value}
            onClick={() => setColor(value)}
            style={{ background: value }}
            className="size-7 rounded-full ring-offset-2 ring-offset-card aria-pressed:ring-2 aria-pressed:ring-ring"
          />
        ))}
        <Button variant={color ? "outline" : "default"} onClick={() => setColor(null)}>{t("Eraser")}</Button>
        <Button variant="outline" disabled={empty} onClick={undo}>{t("Undo")}</Button>
        <Button variant="outline" onClick={clear}>{t("Clear")}</Button>
      </div>
      <canvas
        ref={canvas}
        width={WIDTH}
        height={HEIGHT}
        aria-label={t("Sketch area")}
        className="aspect-[900/560] w-full cursor-crosshair touch-none rounded-md border border-border bg-white"
        {...events}
      />
      {error && <p role="alert" className="form-error">{t(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <Input
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={t("Name of the sketch (optional)")}
          aria-label={t("Name of the sketch (optional)")}
          className="h-10 max-w-xs"
        />
        <Button size="lg" disabled={busy || empty} onClick={() => void save()}>{t("Send the sketch")}</Button>
      </div>
    </div>
  );
}
