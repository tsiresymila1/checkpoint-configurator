import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import "./elevation-report-dialog.css";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildElevationReportPdf, heaviestLoad, type ReportElevation } from "./elevation-report-pdf";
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
    const start: Draft = {};
    if (source.prefill.clearHeightIn > 0) for (const e of elevations) start["ceiling:" + e.name] = String(source.prefill.clearHeightIn);
    // What was typed for the last report of this project comes before what the project says.
    const typed = Object.fromEntries(Object.entries(saved).filter(([, v]) => v));
    setDraft({ ...start, ...typed });
    setList(elevations);
  }

  const heavy = list ? heaviestLoad(list) : 0;
  const left = list ? source.configs.length - list.length : 0;

  function generate() {
    if (!list) return;
    setError("");
    try {
      const roofed = list.map((e) => ({ ...e, ceilingIn: Number(draft["ceiling:" + e.name]) || 0 }));
      const { doc, filename } = buildElevationReportPdf(roofed, {
        maxLoadLb: Number(draft.maxLoadLb) || 0,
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
            <DialogTitle>Elevation report of all configurations</DialogTitle>
            <DialogDescription>
              One PDF (44 × 24 in) with the elevation of {list?.length === 1 ? "the configuration" : `the ${list?.length ?? 0} configurations`}:{" "}
              {list?.map((e) => e.name).join(", ")}.{left > 0 ? ` ${left} never designed and left out.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="elevation-report-grid">
              {field("maxLoadLb", "Maximum allowable load per pallet position (lb, U.D.L.)")}
              <p className="hint">
                Enter the rated value approved by the engineer. The heaviest product in these configurations is {Math.round(heavy).toLocaleString("en-US")} lb.
              </p>
              {list?.map((e) => field("ceiling:" + e.name, `Building clear height above ${e.name} (in, optional)`))}
              {source.prefill.clearHeightFrom && <p className="hint">Clear height: filled from {source.prefill.clearHeightFrom} ({source.prefill.clearHeightIn} in).</p>}
              {error && <p className="system-configurator-invalid" role="alert">{error}</p>}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setList(null)}>Cancel</Button>
            <Button disabled={!list?.length || !(Number(draft.maxLoadLb) > 0)} onClick={generate}>
              Download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
