import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildCapacitySignPdf, heaviestLoad, type SignElevation, type SignInfo } from "./capacity-sign-pdf";
import type { SystemConfiguratorConfigEntry } from "./systems";

export type CapacitySignSource = {
  projectId: string;
  projectName: string;
  clientName: string;
  activeId: string;
  configs: SystemConfiguratorConfigEntry[];
};

const FIELDS: Array<[keyof SignInfo, string]> = [
  ["clientName", "Client name"],
  ["siteAddress", "Site address"],
  ["projectId", "Project ID"],
  ["designedBy", "Designed by"],
  ["storageSystem", "Storage system"],
  ["drawingRef", "Reference drawing #"],
  ["phsrReference", "PHSR reference"],
  ["approvalDate", "Approval date"],
];

type Draft = Record<string, string>;

/** The Checkpoint Group logo (white) as a picture jsPDF can place. */
async function logoImage(): Promise<string | undefined> {
  try {
    const image = new Image();
    image.src = "/brand/checkpoint-group-white.svg";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = Math.round((1200 / 595.28) * 141.39);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch {
    return undefined; // the sign writes the name in letters instead
  }
}

export default function CapacitySignButton({
  source,
  describe,
}: {
  source: CapacitySignSource;
  describe: (entry: SystemConfiguratorConfigEntry) => SignElevation | null;
}) {
  const key = "sysconf.capacity-sign." + (source.projectId || "none");
  const [list, setList] = useState<SignElevation[] | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function open() {
    let saved: Draft = {};
    try {
      saved = JSON.parse(localStorage.getItem(key) || "{}");
    } catch {
      /* the fields start from the project */
    }
    setError("");
    setDraft({
      clientName: source.clientName,
      projectId: /\b[A-Z]-\d{3,}\b/.exec(source.projectName)?.[0] ?? "",
      designedBy: "CHECKPOINT GROUP",
      storageSystem: "Selective Racking",
      ...saved,
    });
    setList(source.configs.map(describe).filter((e): e is SignElevation => !!e));
  }

  const heavy = list ? heaviestLoad(list) : 0;
  const left = list ? source.configs.length - list.length : 0;

  async function generate() {
    if (!list) return;
    setBusy(true);
    setError("");
    try {
      const info = Object.fromEntries(FIELDS.map(([k]) => [k, (draft[k] ?? "").trim()])) as unknown as SignInfo;
      info.maxLoadLb = Number(draft.maxLoadLb) || 0;
      const roofed = list.map((e) => ({ ...e, ceilingIn: Number(draft["ceiling:" + e.name]) || 0 }));
      const { doc, filename } = buildCapacitySignPdf(roofed, info, await logoImage());
      try {
        localStorage.setItem(key, JSON.stringify(draft));
      } catch {
        /* nothing to keep */
      }
      doc.save(filename);
      setList(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const field = (name: string, label: string, type = "text") => (
    <label key={name}>
      {label}
      <Input type={type} aria-label={label} value={draft[name] ?? ""} onChange={(e) => setDraft({ ...draft, [name]: e.target.value })} />
    </label>
  );

  return (
    <>
      <Button type="button" size="sm" onClick={open}>
        Capacity sign PDF
      </Button>
      <Dialog open={list !== null} onOpenChange={(v) => { if (!v) setList(null); }}>
        <DialogContent className="modal">
          <DialogHeader>
            <DialogTitle>Capacity sign for all configurations</DialogTitle>
            <DialogDescription>
              One PDF (44 × 24 in) with the elevation of {list?.length === 1 ? "the configuration" : `the ${list?.length ?? 0} configurations`}:{" "}
              {list?.map((e) => e.name).join(", ")}.{left > 0 ? ` ${left} never designed and left out.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {field("maxLoadLb", "Maximum allowable load per pallet position (lb, U.D.L.)", "number")}
            <p className="hint">
              Enter the rated value approved by the engineer. The heaviest product in these configurations is {Math.round(heavy).toLocaleString("en-US")} lb.
            </p>
            {FIELDS.map(([k, label]) => field(k, label))}
            {list?.map((e) => field("ceiling:" + e.name, `Building clear height above ${e.name} (in, optional)`, "number"))}
            {error && <p className="system-configurator-invalid" role="alert">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setList(null)}>Cancel</Button>
            <Button disabled={busy || !list?.length || !(Number(draft.maxLoadLb) > 0)} onClick={() => void generate()}>
              Download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
