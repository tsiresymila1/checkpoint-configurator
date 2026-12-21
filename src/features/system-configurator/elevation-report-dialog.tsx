import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import "./elevation-report-dialog.css";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildElevationReportPdf, type ReportElevation } from "./elevation-report-pdf";
import type { SystemConfiguratorConfigEntry } from "./systems";
import type { ReportPrefill } from "./elevation-report-prefill";

export type ElevationReportSource = {
  projectId: string;
  prefill: ReportPrefill;
  activeId: string;
  configs: SystemConfiguratorConfigEntry[];
};

type Draft = Record<string, string>;

export default function ElevationReportButton({
  source,
  describe,
}: {
  source: ElevationReportSource;
  describe: (entry: SystemConfiguratorConfigEntry) => ReportElevation | null;
}) {
  const key = "sysconf.elevation-report." + (source.projectId || "none");
  const [list, setList] = useState<ReportElevation[] | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  /** The configurations left out of the PDF, by name: at first all but the one on screen. */
  const [off, setOff] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  function open() {
    let saved: Draft = {};
    try {
      saved = JSON.parse(localStorage.getItem(key) || "{}");
    } catch {
      /* the fields start from the project */
    }
    setError("");
    const elevations = source.configs.map(describe).filter((e): e is ReportElevation => !!e);
    const current = source.configs.find((c) => c.id === source.activeId)?.name;
    setOff(new Set(elevations.some((e) => e.name === current) ? elevations.filter((e) => e.name !== current).map((e) => e.name) : []));
    const start: Draft = {};
    if (source.prefill.clearHeightIn > 0) for (const e of elevations) start["ceiling:" + e.name] = String(source.prefill.clearHeightIn);
    // What was typed for the last report of this project comes before what the project says.
    const typed = Object.fromEntries(Object.entries(saved).filter(([, v]) => v));
    setDraft({ ...start, ...typed });
    setList(elevations);
  }

  const left = list ? source.configs.length - list.length : 0,
    chosen = list?.filter((e) => !off.has(e.name)) ?? [],
    undesigned = source.configs.filter((c) => !list?.some((e) => e.name === c.name));

  function generate() {
    if (!list) return;
    setError("");
    try {
      const roofed = chosen.map((e) => ({ ...e, ceilingIn: Number(draft["ceiling:" + e.name]) || 0 }));
      const { doc, filename } = buildElevationReportPdf(roofed, {
        clientName: source.prefill.clientName,
        projectId: source.prefill.projectId,
      });
      try {
        localStorage.setItem(key, JSON.stringify(draft));
      } catch {
        /* nothing to keep */
      }
      doc.save(filename);
      setList(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const set = (name: string, value: string) => setDraft((now) => ({ ...now, [name]: value }));
  const field = (name: string, label: string) => (
    <label key={name} className="elevation-report-field">
      {label}
      <Input type="number" min={0} aria-label={label} value={draft[name] ?? ""} onChange={(e) => set(name, e.target.value)} />
    </label>
  );

  return (
    <>
      <Button type="button" size="sm" onClick={open}>
        Elevation report
      </Button>
      <Dialog open={list !== null} onOpenChange={(v) => { if (!v) setList(null); }}>
        <DialogContent className="modal elevation-report-modal">
          <DialogHeader>
            <DialogTitle>Elevation report</DialogTitle>
            <DialogDescription>
              One PDF (44 × 24 in) with the elevation of each configuration ticked below.
              {left > 0 ? ` ${undesigned.map((c) => c.name).join(", ")} ${left > 1 ? "were" : "was"} never designed and cannot be printed yet.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="elevation-report-grid">
              {(list?.length ?? 0) > 1 && (
                <div className="elevation-report-pick">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setOff(new Set())}>All</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setOff(new Set(list?.map((e) => e.name)))}>None</Button>
                </div>
              )}
              {list?.map((e) => (
                <div key={e.name} className="elevation-report-config">
                  <label>
                    <input
                      type="checkbox"
                      checked={!off.has(e.name)}
                      onChange={(ev) => setOff((now) => { const next = new Set(now); if (ev.target.checked) next.delete(e.name); else next.add(e.name); return next; })}
                    />{" "}
                    {e.name}
                  </label>
                  {!off.has(e.name) && field("ceiling:" + e.name, `Building clear height above ${e.name} (in, optional)`)}
                </div>
              ))}
              {source.prefill.clearHeightFrom && <p className="hint">Clear height: filled from {source.prefill.clearHeightFrom} ({source.prefill.clearHeightIn} in).</p>}
              {error && <p className="system-configurator-invalid" role="alert">{error}</p>}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setList(null)}>Cancel</Button>
            <Button disabled={!chosen.length} onClick={generate}>
              Download PDF{chosen.length > 1 ? ` (${chosen.length} configurations)` : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
