import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import "./capacity-sign-dialog.css";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildCapacitySignPdf, heaviestLoad, type SignElevation, type SignInfo } from "./capacity-sign-pdf";
import type { SystemConfiguratorConfigEntry } from "./systems";
import { accountAddress, type SignPrefill } from "./capacity-sign-prefill";
import { api } from "@/api";

export type CapacitySignSource = {
  projectId: string;
  prefill: SignPrefill;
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

const SYSTEMS = ["Selective Racking", "Drive-In Racking", "Push-Back Racking", "Pallet Flow Racking", "Cantilever Racking", "Mezzanine"];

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
  const [addressFrom, setAddressFrom] = useState("");

  /** The address of the client's account in Zoho, when the user has access to it. */
  async function findAddress(client: string) {
    try {
      const page = await api<{ items: Array<{ name: string; address: string }> }>(
        "/projects/sources/zoho/geoview/records?module=Accounts&search=" + encodeURIComponent(client.slice(0, 100)),
      );
      const address = accountAddress(page.items, client);
      if (!address) return;
      setDraft((now) => (now.siteAddress ? now : { ...now, siteAddress: address }));
      setAddressFrom(address);
    } catch {
      /* no Zoho access: the address is typed */
    }
  }

  function open() {
    let saved: Draft = {};
    try {
      saved = JSON.parse(localStorage.getItem(key) || "{}");
    } catch {
      /* the fields start from the project */
    }
    setError("");
    setAddressFrom("");
    const found = source.prefill;
    const elevations = source.configs.map(describe).filter((e): e is SignElevation => !!e);
    const start: Draft = {
      clientName: found.clientName,
      projectId: found.projectId,
      drawingRef: found.drawingRef,
      designedBy: "CHECKPOINT GROUP",
      storageSystem: "Selective Racking",
    };
    if (found.clearHeightIn > 0) for (const e of elevations) start["ceiling:" + e.name] = String(found.clearHeightIn);
    // What was typed for the last sign of this project comes before what the project says.
    const typed = Object.fromEntries(Object.entries(saved).filter(([, v]) => v));
    const next = { ...start, ...typed };
    setDraft(next);
    setList(elevations);
    if (!next.siteAddress && next.clientName && source.projectId) void findAddress(next.clientName);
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

  const set = (name: string, value: string) => setDraft((now) => ({ ...now, [name]: value }));
  const field = (name: string, label: string, type = "text", wide = false) => (
    <label key={name} className={"capacity-sign-field" + (wide ? " is-wide" : "")}>
      {label}
      <Input type={type} aria-label={label} value={draft[name] ?? ""} onChange={(e) => set(name, e.target.value)} />
    </label>
  );
  // A list to choose from; what was saved before stays in it even when it is not one of the usual values.
  const choice = (name: string, label: string, values: string[]) => (
    <div key={name} className="capacity-sign-field">
      <span>{label}</span>
      <Select aria-label={label} value={draft[name] ?? ""} onValueChange={(v) => set(name, v)} options={[...new Set([...values, draft[name]].filter(Boolean) as string[])].map((v) => ({ value: v, label: v }))} />
    </div>
  );
  const input = (name: keyof SignInfo, label: string) => {
    if (name === "storageSystem") return choice(name, label, SYSTEMS);
    // several drawings in the project: choose one
    if (name === "drawingRef" && source.prefill.drawings.length > 1) return choice(name, label, source.prefill.drawings);
    if (name === "approvalDate")
      return (
        <div key={name} className="capacity-sign-field">
          <span>{label}</span>
          <DatePicker aria-label={label} value={draft[name] ?? ""} onValueChange={(v) => set(name, v)} />
        </div>
      );
    return field(name, label, "text", name === "siteAddress");
  };

  return (
    <>
      <Button type="button" size="sm" onClick={open}>
        PDF elevation
      </Button>
      <Dialog open={list !== null} onOpenChange={(v) => { if (!v) setList(null); }}>
        <DialogContent className="modal capacity-sign-modal">
          <DialogHeader>
            <DialogTitle>PDF elevation of all configurations</DialogTitle>
            <DialogDescription>
              One PDF (44 × 24 in) with the elevation of {list?.length === 1 ? "the configuration" : `the ${list?.length ?? 0} configurations`}:{" "}
              {list?.map((e) => e.name).join(", ")}.{left > 0 ? ` ${left} never designed and left out.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="capacity-sign-grid">
              {field("maxLoadLb", "Maximum allowable load per pallet position (lb, U.D.L.)", "number", true)}
              <p className="hint is-wide">
                Enter the rated value approved by the engineer. The heaviest product in these configurations is {Math.round(heavy).toLocaleString("en-US")} lb.
              </p>
              {FIELDS.map(([k, label]) => input(k, label))}
              {addressFrom && draft.siteAddress === addressFrom && <p className="hint is-wide">Site address: the billing address of the account in Zoho. Check that it is the site.</p>}
              {list?.map((e) => field("ceiling:" + e.name, `Building clear height above ${e.name} (in, optional)`, "number"))}
              {source.prefill.clearHeightFrom && <p className="hint is-wide">Clear height: filled from {source.prefill.clearHeightFrom} ({source.prefill.clearHeightIn} in).</p>}
              {error && <p className="system-configurator-invalid is-wide" role="alert">{error}</p>}
            </div>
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
