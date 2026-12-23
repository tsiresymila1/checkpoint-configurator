import { createPortal } from "react-dom";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  createConfiguratorEngine,
  type ConfiguratorEngine,
  type ConfiguratorSnapshot,
  type FieldDescriptor,
} from "@/features/system-configurator/configurator";
import { Bay2D, BayMenu, type BayMenuState } from "@/features/system-configurator/bay-views";
import { configuratorStyles } from "@/features/system-configurator/configurator-styles";
import { reportPrefill } from "@/features/system-configurator/elevation-report-prefill";
import { briefFromProject, designFromBrief, designVariants, type Design, type Requirement } from "@/features/system-configurator/agents/pipeline";
import { needFromReading, parseNeed, type Need, type NeedReading } from "@/features/system-configurator/agents/needs";
import { api, json } from "@/api";
import { evaluate } from "@/features/system-configurator/domain/evaluate";
import { Textarea } from "@/components/ui/textarea";
import { bomCsv, kindLabel, totalBom, totalCsv, type BomRow } from "@/features/system-configurator/domain/bom-total";
import { buildAssemblyPdf } from "@/features/system-configurator/assembly-pdf";
import ElevationReportButton, { type ElevationReportSource } from "@/features/system-configurator/elevation-report-dialog";

export type DraftNotes = { text: string; made: string[]; understood: string[]; notes: string[]; questions: string[] } | null;

type Props = {
  skus?: any[];
  savedConfig?: any;
  configPanelHeader?: React.ReactNode;
  onUpdate?: (payload: any) => void;
  /** The configurations of the open project, for the Elevation report that gathers them all. */
  sign?: ElevationReportSource;
  /** Configurations drafted from a description: the page keeps them with the project. */
  onDrafts?: (drafts: { name: string; config: any; summary: any }[]) => void;
  /** What was read and made, kept by the page: showing a draft changes the configuration on screen, which starts this panel again. */
  draftNotes?: DraftNotes;
  onDraftNotes?: (notes: DraftNotes) => void;
  /** Where the "Elevation report" button goes: the top of the page, beside the configuration picker. */
  exportSlot?: HTMLElement | null;
};

const encode = (value: any) => JSON.stringify(value);
const decode = (value: string) => JSON.parse(value);
const num = (value: any) => Math.round(Number(value) || 0);
const CUSTOM = "__custom__";
/** A choice that does not go with the rest stays listed, greyed out, with the reason. */
const choice = ([value, label, why]: [any, string, string?]) => ({ value: encode(value), label: why ? `${label} — ${why}` : label, disabled: !!why });
const UNIT = /^\s*-?[0-9.]+\s*(in|ft|kg|lb|lbs|mm|cm|m)\b/i;

/** The unit of a select whose choices are measures (inches, feet, kg…): then a value of one's own can be typed. */
function measureUnit(options: [any, string][] | undefined): string | null {
  const measures = (options ?? []).filter(([v, label]) => typeof v === "number" && UNIT.test(label));
  return measures.length >= 2 ? (UNIT.exec(measures[0][1])![1] ?? null) : null;
}

function download(filename: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

type FieldProps = {
  field: FieldDescriptor;
  engine: ConfiguratorEngine;
};

/** A measure of one's own: what is being typed stays on screen ("0." on the way to 0.625) and only a real measure
 *  reaches the configuration. */
function CustomNumber({ value, step, onCommit }: { value: number | undefined; step: number; onCommit: (n: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Input
      type="number"
      min={0}
      step={step}
      value={typed ?? value ?? ""}
      onChange={(e) => {
        setTyped(e.target.value);
        if (Number(e.target.value) > 0) onCommit(Number(e.target.value));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

function Field({ field, engine }: FieldProps) {
  const value = field.value;
  const [customOpen, setCustomOpen] = useState(false);
  if (!field.visible) return null;

  if (field.type === "info") {
    return (
      <div className="system-configurator-field">
        <label>{field.label}</label>
        <p className="system-configurator-info">{(field.options ?? []).find(([option]) => option === value)?.[1]}</p>
        {field.hint && <p className="hint">{field.hint}</p>}
      </div>
    );
  }

  if (field.type === "seg") {
    return (
      <div className="system-configurator-field">
        <label>{field.label}</label>
        <div className="system-configurator-seg">
          {(field.options ?? []).map(([option, label, why], i) => (
            <Button
              key={i}
              type="button"
              size="sm"
              variant={option === value ? "default" : "outline"}
              disabled={field.disabled || !!why}
              title={why}
              onClick={() => field.key && engine.setField(field.key, option)}
            >
              {label}
            </Button>
          ))}
        </div>
        {field.hint && <p className="hint">{field.hint}</p>}
      </div>
    );
  }

  if (field.type === "range") {
    const min = field.min ?? 0;
    const max = field.max ?? 100;
    return (
      <div className="system-configurator-field">
        <div className="rowl">
          <label>{field.label}</label>
          <div className="nb">
            <Input
              type="number"
              min={min}
              max={max}
              value={num(value)}
              disabled={field.disabled}
              onChange={(e) =>
                field.key && engine.setField(field.key, num(e.target.value))
              }
              aria-label={field.label}
            />
            <span>{field.unit ?? ""}</span>
          </div>
        </div>
        <Slider
          value={num(value)}
          min={min}
          max={max}
          disabled={field.disabled}
          onValueChange={(v) => field.key && engine.setField(field.key, v)}
          aria-label={field.label}
        />
        {field.hint && <p className="hint">{field.hint}</p>}
      </div>
    );
  }

  if (field.type === "custom") {
    const custom = value ?? {};
    const names =
      field.customKey === "braceSecCustom"
        ? (["w", "h", "lbin"] as const)
        : field.customKey === "anchorCustom"
          ? (["d", "len", "emb"] as const)
          : (["w", "d"] as const);
    const title = (name: string) =>
      field.customKey === "anchorCustom"
        ? ({ d: "Diameter", len: "Length", emb: "Embedment" } as Record<string, string>)[name]
        : name === "lbin"
          ? "Wall"
          : name.toUpperCase();
    return (
      <div className="system-configurator-field">
        <label>{field.label}</label>
        <div className="system-configurator-custom">
          {names.map((name) => (
            <label key={name}>
              {title(name)} (in)
              <CustomNumber
                step={name === "lbin" ? 0.001 : 0.125}
                value={custom[name]}
                onCommit={(n) => field.customKey && engine.setCustomValue(field.customKey, { ...custom, [name]: n })}
              />
            </label>
          ))}
        </div>
        {field.hint && <p className="hint">{field.hint}</p>}
      </div>
    );
  }

  if (field.type === "select") {
    const unit = field.listOnly ? null : field.unit || measureUnit(field.options as [any, string][]);
    const listed = (field.options ?? []).some(([option]) => option === value);
    // A value that is not in the list is a custom one (typed here, or saved earlier).
    const custom = !!unit && (!listed || customOpen);
    const numbers = (field.options ?? []).filter(([option]) => typeof option === "number").map(([option]) => option as number);
    return (
      <div className="system-configurator-field">
        <label>{field.label}</label>
        <Select
          value={custom ? CUSTOM : encode(value)}
          onValueChange={(v) => {
            if (!field.key) return;
            if (v === CUSTOM) {
              setCustomOpen(true);
              if (typeof value !== "number") engine.setField(field.key, numbers.length ? numbers[Math.floor(numbers.length / 2)] : (field.customSeed ?? 1));
              return;
            }
            setCustomOpen(false);
            engine.setField(field.key, decode(v));
          }}
          options={[
            ...(field.options ?? []).map(choice),
            ...(unit ? [{ value: CUSTOM, label: "Custom…" }] : []),
          ]}
          disabled={field.disabled}
          aria-label={field.label}
        />
        {custom && (
          <div className="system-configurator-custom-value">
            <Input
              type="number"
              step="any"
              value={typeof value === "number" ? value : ""}
              onChange={(e) => field.key && e.target.value !== "" && engine.setField(field.key, Number(e.target.value))}
              aria-label={`${field.label}, your own value in ${unit}`}
            />
            <span>{unit}</span>
          </div>
        )}
        {field.hint && <p className="hint">{field.hint}</p>}
      </div>
    );
  }

  return null;
}

function SkuPanel({ snapshot, engine }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ id: "", l: "", w: "", h: "", wt: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const selected: string[] = snapshot.config.skuIds ?? [];

  return (
    <div className="system-configurator-field">
      <label>SKUs for this bay</label>
      <div className="skus">
        {snapshot.skus.map((sku) => (
          <label className="sku" key={sku.id}>
            <Checkbox
              checked={selected.includes(sku.id)}
              onCheckedChange={() => engine.toggleSku(sku.id)}
              aria-label={`Select ${sku.id}`}
            />
            <div>
              <b>{sku.id}</b> – {sku.name}
              <small>
                {sku.l} × {sku.w} × {sku.h} in · {Math.round(sku.wt).toLocaleString("en-US")} lb
              </small>
            </div>
            {snapshot.config.customSkus?.some((k: any) => k.id === sku.id) && (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                className="ml-auto"
                aria-label={`Remove ${sku.id}`}
                onClick={(e) => {
                  e.preventDefault(); // the row is the label of the checkbox
                  engine.removeCustomSku(sku.id);
                }}
              >
                Remove
              </Button>
            )}
          </label>
        ))}
      </div>
      <p className="skusum">
        Governing load:{" "}
        <b>
          {snapshot.derived.pwMax} × {snapshot.derived.pdMax} × {snapshot.derived.hMax} in
        </b>{" "}
        · <b>{Math.round(snapshot.derived.wtMax).toLocaleString("en-US")} lb</b> ·{" "}
        {snapshot.derived.skus.length} SKU{snapshot.derived.skus.length > 1 ? "s" : ""}
      </p>
      <div className="btnrow">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((v) => !v)}>
          + Custom SKU
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          Import JSON
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={async (e) => {
            setProblem("");
            try {
              const json = JSON.parse(await e.target.files![0].text());
              const list: any[] = Array.isArray(json) ? json : json.skus;
              const usable = list.map((k) => ({ id: k.id, name: k.name, l: +(k.l ?? k.length), w: +(k.w ?? k.width), h: +(k.h ?? k.height), wt: +(k.wt ?? k.weight) })).filter((k) => k.l > 0 && k.w > 0 && k.h > 0 && k.wt > 0);
              if (!usable.length) throw new Error("no SKU");
              // They join the products of the project, and are saved with the configuration.
              usable.forEach((k) => engine.addCustomSku(k));
            } catch {
              setProblem("This file has no valid SKU: each one needs L, W, H and a weight.");
            } finally {
              if (fileRef.current) fileRef.current.value = ""; // the same file can be chosen again
            }
          }}
        />
      </div>
      {problem && (
        <p className="system-configurator-invalid" role="alert">
          {problem}
        </p>
      )}
      {open && (
        <div className="addsku open">
          {(["id", "l", "w", "h", "wt"] as const).map((key) => (
            <Input
              key={key}
              type={key === "id" ? "text" : "number"}
              placeholder={key === "id" ? "SKU id" : key === "wt" ? "lb" : `${key.toUpperCase()} in`}
              value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              aria-label={key}
            />
          ))}
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const l = Number(draft.l), w = Number(draft.w), h = Number(draft.h), wt = Number(draft.wt);
              if (!(l > 0 && w > 0 && h > 0 && wt > 0)) {
                setProblem("Enter L, W, H and weight.");
                return;
              }
              setProblem("");
              engine.addCustomSku({ id: draft.id || `SKU-${snapshot.skus.length + 1}`, name: "Custom SKU", l, w, h, wt });
              setDraft({ id: "", l: "", w: "", h: "", wt: "" });
              setOpen(false);
            }}
          >
            Add SKU
          </Button>
        </div>
      )}
    </div>
  );
}

const DECK_OPTIONS = [
  ["none", "None"],
  ["wire", "Wire mesh"],
  ["bars", "Safety bars"],
] as const;

function LevelsPanel({ snapshot, engine }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine }) {
  const [invalid, setInvalid] = useState<number | null>(null);
  const [skuLevel, setSkuLevel] = useState<number | null>(null);
  const [draftSkus, setDraftSkus] = useState<string[]>([]);
  // Linked positions: the product chosen for one position goes to all the positions of the level.
  const [linked, setLinked] = useState(true);
  const levels: any[] = snapshot.derived.levels ?? [];
  const levelSkus: Record<string, any> = snapshot.config.levelSkus ?? {};
  const nPositions = snapshot.config.pallets ?? 2;
  const skuIdsAt = (i: number): string[] => {
    const v = levelSkus[i];
    if (Array.isArray(v)) return v;
    return Array.from({ length: nPositions }, () => v || snapshot.skus[0]?.id || "");
  };
  const skuLabel = (i: number) => {
    // The same product on every position is the usual case: show it once.
    const ids = skuIdsAt(i);
    if (!ids.length) return "Select";
    return Array.from(new Set(ids)).join(" / ");
  };

  return (
    <div className="system-configurator-field">
      <label>Levels</label>
      <p className="hint" style={{ margin: "0 0 6px" }}>
        Clear opening = height from the level surface to the underside of the next beam, raised to the next hole of the post. Minimum 12 in.
      </p>
      <Table className="lv">
        <TableHeader>
          <TableRow>
            <TableHead>Level</TableHead>
            <TableHead>Open</TableHead>
            <TableHead>Deck</TableHead>
            <TableHead>SKU</TableHead>
            <TableHead>Top</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {levels.map((level, i) => {
            const opening = snapshot.config.levelOpen?.[i] ?? "";
            return (
              <TableRow key={i}>
                <TableCell>{i === 0 ? "Floor" : `L${i}`}</TableCell>
                <TableCell>
                  <Input
                    type="number"
                    min={12}
                    step={1}
                    value={opening}
                    placeholder={String(level.openAuto ?? "")}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        engine.setLevelOpen(i, null);
                        setInvalid(null);
                      } else if (Number(raw) >= 12) {
                        engine.setLevelOpen(i, Number(raw));
                        setInvalid(null);
                      } else {
                        setInvalid(i);
                      }
                    }}
                    aria-label={`Opening for level ${i}`}
                  />
                  {invalid === i && <small className="system-configurator-invalid">Min. 12 in</small>}
                </TableCell>
                <TableCell>
                  {i === 0 ? (
                    "–"
                  ) : (
                    <Select
                      value={level.deck || "none"}
                      onValueChange={(v) => engine.setLevelDeck(i, v)}
                      options={DECK_OPTIONS.map(([value, label]) => ({ value, label }))}
                      aria-label={`Deck for level ${i}`}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSkuLevel(i);
                      setDraftSkus(skuIdsAt(i));
                      setLinked(new Set(skuIdsAt(i)).size <= 1);
                    }}
                  >
                    {skuLabel(i)}
                  </Button>
                </TableCell>
                <TableCell>{i === 0 ? '0"' : `${Number(level.beamTop).toFixed(1)}"`}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <Dialog open={skuLevel !== null} onOpenChange={(v) => { if (!v) setSkuLevel(null); }}>
        <DialogContent className="modal">
          <DialogHeader>
            <DialogTitle>Products for {skuLevel === 0 ? "floor" : "level L" + skuLevel}</DialogTitle>
          </DialogHeader>
          <DialogBody className="sku-positions">
            <p>Choose the product of the {nPositions} pallet positions on this level.</p>
            <label className="sku-positions-same">
              <Checkbox
                checked={linked}
                onCheckedChange={(v) => {
                  setLinked(v === true);
                  if (v === true) setDraftSkus(Array.from({ length: nPositions }, () => draftSkus[0] ?? ""));
                }}
                aria-label="Same product on every position"
              />
              Same product on every position (changing one changes all)
            </label>
            {Array.from({ length: nPositions }, (_, p) => (
              <label key={p} className="sku-position">
                Position {p + 1}
                <Select
                  value={draftSkus[p] ?? ""}
                  onValueChange={(v) => {
                    const next = linked ? Array.from({ length: nPositions }, () => v) : [...draftSkus];
                    next[p] = v;
                    setDraftSkus(next);
                  }}
                  options={snapshot.skus.map((sku) => ({ value: sku.id, label: sku.id + " – " + sku.name }))}
                  aria-label={"Product for position " + (p + 1)}
                />
              </label>
            ))}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSkuLevel(null)}>Cancel</Button>
            <Button
              onClick={() => {
                if (skuLevel !== null) engine.setLevelSkuPositions(skuLevel, draftSkus);
                setSkuLevel(null);
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A card opened next to the part clicked stays whole inside the view: moved up when it would run past the bottom. */
function useInView(x: number, y: number) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current,
      view = card?.offsetParent as HTMLElement | null;
    if (!card || !view) return;
    card.style.top = `${Math.max(8, Math.min(y, view.clientHeight - card.offsetHeight - 8))}px`;
    card.style.left = `${Math.max(8, Math.min(x, view.clientWidth - card.offsetWidth - 8))}px`;
  });
  return ref;
}

/** The settings of the configuration that belong to a frame or to its protector, the same fields as in the form. */
function FrameCard({ snapshot, engine }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine }) {
  const part = snapshot.selection!;
  const card = useInView(part.x, part.y);
  const guard = part.type === "guard";
  const title = guard ? "End-of-row protector" : `Frame ${(part.pos ?? 0) + 1} · ${part.frame}"`;
  const keys = guard ? ["guard", "guardH", "guardWhere"] : ["bayType", "topExt", "endFrame", "endFrameH", "frameH", "frameD", "profile", "brace", "braceConn", "plate", "anchor", "guard"];
  const all = snapshot.groups.flatMap((g) => g.fields);
  // each field of a measure of its own follows the list that offers "Custom…"
  const custom: Record<string, string> = { profile: "profileCustom", anchor: "anchorCustom" };
  const fields = keys.flatMap((key) => [all.find((f) => f.key === key), all.find((f) => f.type === "custom" && f.customKey === custom[key])]).filter(Boolean) as FieldDescriptor[];
  return (
    <div ref={card} className="edit-card" style={{ left: part.x, top: part.y }} role="dialog" aria-label={title}>
      <div className="edit-card-head">
        <b>{title}</b>
        <Button type="button" size="xs" variant="ghost" aria-label="Close" onClick={() => engine.select(null)}>
          ✕
        </Button>
      </div>
      {fields.map((field, i) => (
        <Field key={field.key ?? field.customKey ?? i} field={field} engine={engine} />
      ))}
      {!guard && <small>Drag the frame up or down to change its height by 12", or use ↑ ↓. These settings apply to the bay.</small>}
      {guard && <small>Delete removes the protector.</small>}
    </div>
  );
}

/** The floor under the first beam, from the card of that beam. */
function FloorOptions({ snapshot, engine }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine }) {
  const all = snapshot.groups.flatMap((g) => g.fields);
  const tunnel = (snapshot.config.tunnelBays ?? []).includes(0);
  return (
    <>
      {["floorLoad", "organizer"].map((key) => {
        const field = all.find((f) => f.key === key);
        return field ? <Field key={key} field={field} engine={engine} /> : null;
      })}
      {snapshot.config.floorLoad && (
        <Button type="button" size="xs" variant="outline" onClick={() => engine.toggleTunnel(0)}>
          {tunnel ? "Close the tunnel" : "Make a tunnel under this beam"}
        </Button>
      )}
    </>
  );
}

/** The part picked in the 3D view, with what can be done to it. */
function SelectionCard({ snapshot, engine }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine }) {
  const part = snapshot.selection;
  const [typed, setTyped] = useState<string | null>(null);
  const card = useInView(part?.x ?? 0, part?.y ?? 0);
  useEffect(() => setTyped(null), [part?.level, part?.type, part?.top]);
  if (!part) return null;
  if (part.type === "frame" || part.type === "guard") return <FrameCard snapshot={snapshot} engine={engine} />;
  const products = snapshot.skus.map((sku) => ({ value: sku.id, label: sku.id + " – " + sku.name }));
  const load = part.type === "load";
  const pitch: number = snapshot.derived.pitch;
  const position = part.pos ?? 0;
  const shown = part.skus[load ? position : 0] ?? "";
  const mixed = new Set(part.skus).size > 1;
  const title = load ? `Load · ${part.level ? "level " + part.level : "floor"} · position ${position + 1}` : `Beam level ${part.level}`;
  const commit = () => {
    if (typed !== null && Number(typed) > 0) engine.setLevelTop(part.level, Number(typed));
    setTyped(null);
  };
  return (
    <div ref={card} className="edit-card" style={{ left: part.x, top: part.y }} role="dialog" aria-label={title}>
      <div className="edit-card-head">
        <b>{title}</b>
        <Button type="button" size="xs" variant="ghost" aria-label="Close" onClick={() => engine.select(null)}>
          ✕
        </Button>
      </div>
      {!load && (
        <>
          <label>
            Top of the beam (in)
            <span className="edit-card-row">
              <Button type="button" size="xs" variant="outline" aria-label={`Lower the beam by ${pitch} inches`} onClick={() => engine.moveLevel(part.level, -pitch)}>
                − {pitch}"
              </Button>
              <Input
                type="number"
                step={pitch}
                aria-label="Top of the beam in inches"
                value={typed ?? Math.round(part.top * 10) / 10}
                onChange={(e) => setTyped(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => e.key === "Enter" && commit()}
              />
              <Button type="button" size="xs" variant="outline" aria-label={`Raise the beam by ${pitch} inches`} onClick={() => engine.moveLevel(part.level, pitch)}>
                + {pitch}"
              </Button>
            </span>
          </label>
          <label>
            Deck
            <Select
              aria-label="Deck of this level"
              value={part.deck || "none"}
              onValueChange={(v) => engine.setLevelDeck(part.level, v)}
              options={DECK_OPTIONS.map(([value, label]) => ({ value, label }))}
            />
          </label>
        </>
      )}
      <label>
        {load ? "Product of this position" : mixed ? "Products (mixed on this level)" : "Product of this level"}
        <Select aria-label="Product" value={shown} options={products} onValueChange={(id) => engine.setLoadSku(part.level, load ? position : null, id)} />
      </label>
      {load && part.skus.length > 1 && (
        <Button type="button" size="xs" variant="outline" onClick={() => engine.setLoadSku(part.level, null, shown)}>
          Same product on the whole level
        </Button>
      )}
      {!load && part.level === 1 && <FloorOptions snapshot={snapshot} engine={engine} />}
      <div className="edit-card-actions">
        {load && part.level > 0 && (
          <Button type="button" size="xs" variant="outline" onClick={() => engine.select({ type: "beam", level: part.level })}>
            Edit the level
          </Button>
        )}
        {load && part.level === 0 ? (
          <Button type="button" size="xs" variant="destructive" onClick={() => engine.removeFloorLoads()}>
            Remove floor pallets
          </Button>
        ) : null}
        <Button type="button" size="xs" variant="outline" disabled={part.levels >= 10} onClick={() => engine.insertLevel(part.level)}>
          Add a level above
        </Button>
        {part.level > 0 && (
          <Button type="button" size="xs" variant="destructive" disabled={part.levels <= 1} onClick={() => engine.deleteLevel(part.level)}>
            Remove level
          </Button>
        )}
      </div>
      {!load && <small>Drag the beam up or down in the view, or use ↑ ↓. Delete removes the level.</small>}
    </div>
  );
}

function TunnelsPanel({ snapshot, engine }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine }) {
  const tunnels: number[] = snapshot.config.tunnelBays ?? [];
  const n = snapshot.config.pallets ?? 2;
  const hint = tunnels.length
    ? `Tunnel opening ${snapshot.derived.clearOpen?.toFixed?.(1) ?? ""}" wide × ${snapshot.derived.levels?.[1]?.under?.toFixed?.(1) ?? ""}" high in bay ${tunnels.map((i) => i + 1).sort((a, b) => a - b).join(", ")}.`
    : "Click a bay number to create a tunnel under the first beam level.";
  return (
    <div className="system-configurator-field">
      <label>Tunnel (remove floor pallet positions)</label>
      <div className="chips">
        {Array.from({ length: snapshot.config.bays ?? 1 }, (_, i) => (
          <Button
            key={i}
            type="button"
            size="sm"
            variant={tunnels.includes(i) ? "default" : "outline"}
            className="chip"
            onClick={() => engine.toggleTunnel(i)}
          >
            {i + 1}
          </Button>
        ))}
      </div>
      <Select
        value={String(snapshot.config.tunnelRemove ?? "all")}
        onValueChange={(v) => engine.setTunnelRemove(v)}
        options={[
          { value: "all", label: `Remove all ${n} floor positions in bay` },
          ...Array.from({ length: Math.max(0, n - 1) }, (_, k) => ({
            value: String(k + 1),
            label: `Remove ${k + 1} floor position${k ? "s" : ""} (from left)`,
          })),
        ]}
        aria-label="Tunnel floor positions to remove"
      />
      <p className="hint">{hint}</p>
    </div>
  );
}

function SidePanel({
  snapshot,
  engine,
  configName,
  projectBoms,
}: {
  snapshot: ConfiguratorSnapshot;
  engine: ConfiguratorEngine;
  configName: string;
  /** Every designed configuration of the project; absent outside a project. */
  projectBoms?: { storageKey: string; list: () => ProjectConfig[] };
}) {
  const [wholeProject, setWholeProject] = useState(false);
  const [exportProblem, setExportProblem] = useState("");
  const derived = snapshot.derived;
  const problems = [...snapshot.checks].filter((c) => c.s !== "ok").sort((a, b) => Number(b.s === "bad") - Number(a.s === "bad"));

  return (
    <>
      <div className="sh">Summary</div>
      <div className="kpis">
        <div className="kpi"><small>Beam length</small><b>{Math.round(derived.beamLength)}"</b></div>
        <div className="kpi"><small>Overall depth</small><b>{Math.round(derived.width)}"</b></div>
        <div className="kpi"><small>Frame (H × D)</small><b>{[...new Set<number>(derived.frameHeights)].join('" / ')}" × {derived.Dp}"</b></div>
        <div className="kpi"><small>Beam (assumed)</small><b>{derived.beamSize}" {derived.bType === "cchan" ? "C channel" : derived.bType === "step" ? "step" : "box"}</b></div>
        <div className="kpi"><small>Pallet (L × W × H)</small><b>{derived.pwMax} × {derived.pdMax} × {derived.hMax}"</b></div>
        <div className="kpi"><small>Pallet positions</small><b>{snapshot.summary.positions}</b></div>
        <div className="kpi"><small>Max load per bay</small><b>{snapshot.summary.bayLoad.toLocaleString("en-US")} lb</b></div>
        <div className="kpi"><small>Steel (est.)</small><b>{Math.round(derived.steel).toLocaleString("en-US")} lb</b></div>
      </div>
      <div className="sh">To fix or confirm</div>
      {problems.map((check, i) => (
        <div className="chk" key={i}>
          <i className={check.s} />
          <span>{check.t}</span>
        </div>
      ))}
      {!problems.length && <p className="note">Nothing to fix.</p>}
      <details className="more">
        <summary>{snapshot.checks.length - problems.length} checks passed</summary>
        {snapshot.checks.filter((c) => c.s === "ok").map((check, i) => (
          <div className="chk" key={i}>
            <i className={check.s} />
            <span>{check.t}</span>
          </div>
        ))}
      </details>
      <div className="sh">Export / integrate</div>
      <div className="actions">
        <Button type="button" size="sm" onClick={() => engine.exportDXF()}>
          CAD (DXF)
        </Button>
        <Button type="button" size="sm" onClick={() => engine.exportSTEP()}>
          3D CAD (STEP)
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            const { config, derived, bom } = engine.getExport();
            const { doc, filename } = buildAssemblyPdf({ name: configName, config, derived, bom });
            doc.save(filename);
          }}
        >
          Assembly drawings (PDF)
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => download("selective-rack-bom.csv", bomCsv(snapshot.bom), "text/csv")}
        >
          BOM CSV
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => {
          setExportProblem("");
          engine.exportGLB(() => setExportProblem("The 3D model could not be exported."));
        }}>
          3D model (GLB)
        </Button>
      </div>
      {exportProblem && (
        <p className="system-configurator-invalid" role="alert">
          {exportProblem}
        </p>
      )}
      <p className="note">
        Quantities are computed from the selected configuration. Beam capacities, steel weights and the checks are indicative only – not an engineered design. Verify against manufacturer load tables / RMI MH16.1 before issuing.
      </p>
      <details className="more">
      <summary className="sh">Bill of materials</summary>
      {projectBoms && (
        <div className="actions">
          <Button type="button" size="sm" variant={wholeProject ? "outline" : "default"} aria-pressed={!wholeProject} onClick={() => setWholeProject(false)}>
            This configuration
          </Button>
          <Button type="button" size="sm" variant={wholeProject ? "default" : "outline"} aria-pressed={wholeProject} onClick={() => setWholeProject(true)}>
            Whole project
          </Button>
        </div>
      )}
      {projectBoms && wholeProject ? (
        <ProjectBom storageKey={projectBoms.storageKey} list={projectBoms.list()} />
      ) : (
      <Table className="bom">
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="system-configurator-qty">Qty</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(snapshot.bom as BomRow[]).map((row, i) => (
            <Fragment key={i}>
              {snapshot.bom[i - 1]?.sec !== row.sec && (
                <TableRow className="sec">
                  <TableCell colSpan={2}>{row.sec}</TableCell>
                </TableRow>
              )}
              <TableRow className={row.kind ? "part" : undefined}>
                <TableCell>
                  {row.item}
                  {row.kind && <em> · {kindLabel(row).toLowerCase()}</em>}
                  <small>{row.spec}</small>
                </TableCell>
                <TableCell className="system-configurator-qty">{row.qty}</TableCell>
              </TableRow>
            </Fragment>
          ))}
        </TableBody>
      </Table>
      )}
      </details>
    </>
  );
}

type ProjectConfig = { id: string; name: string; bom: (bays: number) => BomRow[] };

/** Every configuration of the project added up, for the number of bays of each. */
function ProjectBom({ storageKey, list }: { storageKey: string; list: ProjectConfig[] }) {
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}");
    } catch {
      return {};
    }
  });
  const baysOf = (id: string) => counts[id] ?? 1;
  const setBays = (id: string, value: string) => {
    const next = { ...counts, [id]: Math.min(500, Math.max(0, Math.round(Number(value) || 0))) };
    setCounts(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* the numbers are only for this visit */
    }
  };
  const used = list.filter((c) => baysOf(c.id) > 0);
  const names = used.map((c) => `${c.name} (${baysOf(c.id)} ${baysOf(c.id) === 1 ? "bay" : "bays"})`);
  const rows = totalBom(used.map((c) => ({ name: c.name, bom: c.bom(baysOf(c.id)) })));
  return (
    <>
      {list.map((c) => (
        <label key={c.id} className="bom-bays">
          {c.name} – number of bays
          <Input type="number" min={0} max={500} aria-label={`Number of bays of ${c.name}`} value={baysOf(c.id)} onChange={(e) => setBays(c.id, e.target.value)} />
        </label>
      ))}
      <p className="note">
        Bays of one configuration stand side by side and share their frames. Where two different configurations touch, remove the frame counted twice.
      </p>
      <div className="actions">
        <Button type="button" size="sm" variant="outline" disabled={!rows.length} onClick={() => download("project-bom.csv", totalCsv(names, rows), "text/csv")}>
          Project BOM CSV
        </Button>
      </div>
      <Table className="bom">
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="system-configurator-qty">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <Fragment key={i}>
              {(rows[i - 1]?.sec !== row.sec || !rows[i - 1]?.kind !== !row.kind) && (
                <TableRow className="sec">
                  <TableCell colSpan={2}>{row.kind ? `${row.sec} – not ordered separately` : row.sec}</TableCell>
                </TableRow>
              )}
              <TableRow className={row.kind ? "part" : undefined}>
                <TableCell>
                  {row.item}
                  <small>{row.spec}</small>
                  {used.length > 1 && <small>{used.map((c, n) => (row.by[n] ? `${c.name}: ${row.by[n]}` : "")).filter(Boolean).join(" · ")}</small>}
                </TableCell>
                <TableCell className="system-configurator-qty">{row.qty}</TableCell>
              </TableRow>
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

/** Runs the three agents on what the project knows, and says what was decided and what still has to be asked. */
function AutoDesign({ snapshot, engine, clearHeightIn, requirements, onDrafts, memory, remember }: { snapshot: ConfiguratorSnapshot; engine: () => ConfiguratorEngine | null; clearHeightIn: number; requirements?: Requirement[]; onDrafts?: Props["onDrafts"]; memory?: DraftNotes; remember?: Props["onDraftNotes"] }) {
  const [typed, setTyped] = useState(""),
    [local, setLocal] = useState<DraftNotes>(null);
  const text = memory?.text ?? typed,
    drafted = memory ?? local;
  const setText = (value: string) => { setTyped(value); if (memory) remember?.({ ...memory, text: value }); };
  // A model connection, when the account has one, can read the text instead of the rules.
  const [models, setModels] = useState<{ value: string; label: string }[]>([]),
    [model, setModel] = useState(""),
    [reading, setReading] = useState(false);
  useEffect(() => {
    let alive = true;
    api<{ default: string; models: { value: string; label: string }[] }>("/need-reading/models")
      .then((a) => { if (alive && a.models.length) { setModels(a.models); setModel(a.default || a.models[0].value); } })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  /** The sentence is read, a draft is made for each width of bay that passes, and they are kept as configurations to check. */
  const draft = (need: Need & { questions?: string[] }, by: "rules" | "ai" = "rules", more: string[] = []) => {
    const notes = [...need.ignored.map((x) => `Not understood: “${x}”`), ...more],
      skus = snapshot.skus as { id: string; name: string; l: number; w: number; h: number; wt: number }[];
    let chosen = skus.filter((k) => snapshot.config.skuIds.includes(k.id));
    const p = need.pallet;
    if (p.l || p.w || p.h || p.wt) {
      const same = (a?: number, b?: number, slack = 1) => !a || Math.abs(a - (b ?? 0)) <= slack;
      const match = skus.find((k) => same(p.l, k.l) && same(p.w, k.w) && same(p.h, k.h) && (!p.wt || Math.abs(p.wt - k.wt) <= k.wt * 0.05));
      if (match) chosen = [match];
      else notes.push("No product of the project has the pallet described: the products ticked were used. Add it in the SKU Wizard, then draft again.");
    }
    const asked = need.floorPallets === undefined ? undefined : need.floorPallets;
    const brief = briefFromProject(chosen.length ? chosen : skus.slice(0, 1), need.clearHeightIn ?? clearHeightIn, need.requirements.length ? need.requirements : requirements);
    if (asked !== undefined) brief.requirements.floorPallets = asked;
    const variants = designVariants(brief, snapshot.config);
    const drafts = variants.map((v) => ({
      name: `Draft – ${v.pallets} pallet${v.pallets > 1 ? "s" : ""} per level, ${v.levels + (brief.requirements.floorPallets === false ? 0 : 1)} levels`,
      config: v.proposal.config,
      summary: evaluate(v.proposal.config, skus, brief.site).derived,
    }));
    if (drafts.length) {
      if (onDrafts) onDrafts(drafts);
      else engine()?.applyProposal(variants[0].proposal.config);
    } else notes.push("No width of bay passes the checks with this description.");
    const notesOut = { text, made: drafts.map((d) => d.name), understood: by === "ai" ? ["Read by an AI model: check each figure.", ...need.understood] : need.understood, notes, questions: [...(need.questions ?? []), ...brief.openQuestions] };
    setLocal(notesOut);
    remember?.(notesOut);
  };
  const draftWithAi = async () => {
    setReading(true);
    try {
      draft(needFromReading(await api<NeedReading>("/need-reading", json({ text, model }))), "ai");
    } catch (e) {
      // The rules read it instead, and the person is told.
      draft(parseNeed(text), "rules", [`The AI model could not read the text (${(e as Error).message}): the rules read it instead.`]);
    } finally {
      setReading(false);
    }
  };
  const [result, setResult] = useState<(Design & { assumptions: string[]; openQuestions: string[] }) | null>(null);
  const run = () => {
    const chosen = snapshot.skus.filter((k) => snapshot.config.skuIds.includes(k.id));
    const brief = briefFromProject(chosen.length ? chosen : snapshot.skus.slice(0, 1), clearHeightIn, requirements);
    const design = designFromBrief(brief, snapshot.config);
    if (design.proposal) engine()?.applyProposal(design.proposal.config);
    setResult({ ...design, assumptions: brief.assumptions, openQuestions: brief.openQuestions });
  };
  const list = (title: string, lines: string[]) => lines.length > 0 && (<><b>{title}</b><ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul></>);
  return (
    <div className="auto-design">
      <Button type="button" onClick={run}>Propose a design</Button>
      <small>Uses the products ticked, the building height and the confirmed requirements. Undo brings yours back.</small>
      <label className="auto-design-text">
        <b>Describe what you need</b>
        <Textarea aria-label="Describe what you need" rows={3} placeholder="4 levels high, 22 ft clear height, 12 ft aisle, 600 positions, pallets 48x40x60 in, 2500 lb" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <Button type="button" variant="outline" disabled={!text.trim()} onClick={() => draft(parseNeed(text))}>Draft configurations from this text</Button>
      {models.length > 0 && (
        <>
          <Button type="button" variant="outline" disabled={!text.trim() || reading} onClick={() => void draftWithAi()}>{reading ? "Reading…" : "Draft with AI (a language model reads the text)"}</Button>
          {models.length > 1 && (
            <Select aria-label="AI model" value={model} onValueChange={setModel} options={models} />
          )}
          <small>The text goes to {models.find((m) => m.value === model)?.label ?? "your AI model"}. What it reads is shown for you to check.</small>
        </>
      )}
      {drafted && (
        <div className="auto-design-result" role="status" aria-label="Drafts made">
          {drafted.made.length ? list("Drafts made, to check before use", drafted.made) : null}
          {list("Understood", drafted.understood)}
          {list("Not applied", drafted.notes)}
          {list("To ask the client", drafted.questions)}
        </div>
      )}
      {result && (
        <div className="auto-design-result" role="status">
          {result.proposal ? list("Proposed", result.proposal.rationale) : list("No layout passes", result.report.checks.filter((c) => c.s === "bad").map((c) => c.t))}
          {list("Engineering to confirm", result.proposal ? result.report.checks.filter((c) => c.s === "warn").map((c) => c.t) : [])}
          {list("Assumed", result.assumptions)}
          {list("To ask the client", result.openQuestions)}
        </div>
      )}
    </div>
  );
}

export default function SystemConfigurator({ skus, savedConfig, configPanelHeader, onUpdate, sign, exportSlot, onDrafts, draftNotes, onDraftNotes }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ConfiguratorEngine | null>(null);
  const [snapshot, setSnapshot] = useState<ConfiguratorSnapshot | null>(null);
  const [error, setError] = useState("");
  const [pane, setPane] = useState("config");
  const [split, setSplit] = useState(false);
  const [hidden, setHidden] = useState({ config: false, side: false });
  const [bayMenu, setBayMenu] = useState<BayMenuState | null>(null);
  const closeMenu = useCallback(() => setBayMenu(null), []);
  const rightDown = useRef({ x: 0, y: 0 });
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const initialConfigRef = useRef(savedConfig);
  const savedConfigRef = useRef(savedConfig);
  savedConfigRef.current = savedConfig;
  const appliedConfigRef = useRef<string | null>(null);
  // The configuration as it was opened: a new one is saved from its first change, not for being looked at.
  const openedRef = useRef<string | null>(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    try {
      const engine = createConfiguratorEngine(root);
      engineRef.current = engine;
      const applyTheme = () =>
        engine.setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
      applyTheme();
      const observer = new MutationObserver(applyTheme);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      const unsubscribe = engine.subscribe(setSnapshot);
      setSnapshot(engine.getSnapshot());
      if (initialConfigRef.current) {
        engine.setConfig(initialConfigRef.current);
        appliedConfigRef.current = JSON.stringify(initialConfigRef.current);
      }
      return () => {
        unsubscribe();
        observer.disconnect();
        engine.dispose();
        engineRef.current = null;
      };
    } catch (e) {
      console.error("SystemConfigurator init failed", e);
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    const engine = engineRef.current;
    if (!engine || !savedConfig) return;
    const key = JSON.stringify(savedConfig);
    if (appliedConfigRef.current === key) return;
    appliedConfigRef.current = key;
    engine.setConfig(savedConfig);
  }, [savedConfig, snapshot]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!skus?.length) {
      openedRef.current ??= JSON.stringify(engine.getExport().config);
      return;
    }
    engine.setSkus(skus);
    // Re-apply the saved config once the project SKUs are known: level assignments
    // reference those SKU ids and would be discarded before this point.
    const saved = savedConfigRef.current;
    if (saved) {
      engine.setConfig(saved);
      appliedConfigRef.current = JSON.stringify(saved);
    }
    openedRef.current ??= JSON.stringify(engine.getExport().config);
    // by content: every save of the project hands over a new list of the same products
  }, [JSON.stringify(skus)]);

  const clearHeightIn = sign?.prefill.clearHeightIn ?? 0;
  useEffect(() => {
    engineRef.current?.setSite({ clearHeightIn });
  }, [clearHeightIn]);

  useEffect(() => {
    if (!snapshot || openedRef.current === null) return;
    const payload = engineRef.current?.getExport();
    if (!payload) return;
    const now = JSON.stringify(payload.config);
    if (!savedConfigRef.current && now === openedRef.current) return;
    appliedConfigRef.current = now; // what comes back from the project is what is already on screen
    onUpdateRef.current?.(payload);
  }, [snapshot]);

  const groups = useMemo(() => snapshot?.groups ?? [], [snapshot]);
  const setVisibility = (key: "loads" | "dims" | "tags" | "row") => {
    const engine = engineRef.current;
    if (engine && snapshot) engine.setVisibility(key, !snapshot.visibility[key]);
  };

  return (
    <div
      className={`system-configurator pane-${pane}${hidden.config ? " no-config" : ""}${hidden.side ? " no-side" : ""}`}
      ref={containerRef}
      data-theme={document.documentElement.dataset.theme === "dark" ? "dark" : "light"}
    >
      <style>{configuratorStyles}</style>
      {exportSlot &&
        snapshot &&
        createPortal(
          <ElevationReportButton
            source={sign ?? { projectId: "", prefill: reportPrefill(null), activeId: "current", configs: [{ id: "current", name: "Configuration 1", config: snapshot.config }] }}
            describe={(entry) => {
              // The configuration on screen is taken as it is; the others are worked out from what was saved.
              const config = !sign || entry.id === sign.activeId ? snapshot.config : entry.config;
              return config ? { name: entry.name, ...engineRef.current!.describeConfig(config) } : null;
            }}
          />,
          exportSlot,
        )}
      {error && <div className="system-configurator-error">Configurator error: {error}</div>}
      <main>
        <aside id="config">
          {configPanelHeader}
          {snapshot && <AutoDesign snapshot={snapshot} engine={() => engineRef.current} clearHeightIn={clearHeightIn} requirements={sign?.prefill.requirements} onDrafts={onDrafts} memory={draftNotes} remember={onDraftNotes} />}
          {groups.map((group, index) => (
            <Fragment key={group.title}>
              <details className="grp" name="configurator-step" open={index === 0}>
                <summary>
                  {group.title}
                  {group.owner === "engineering" && <Badge variant="secondary" title="Chosen as an assumption until the engineering study">Engineering</Badge>}
                </summary>
                <div className="gb">
                  {group.fields.map((field, i) => {
                    if (field.type === "skus")
                      return snapshot ? <SkuPanel key={i} snapshot={snapshot} engine={engineRef.current!} /> : null;
                    if (field.type === "levels")
                      return snapshot ? <LevelsPanel key={i} snapshot={snapshot} engine={engineRef.current!} /> : null;
                    if (field.type === "tunnels")
                      return snapshot ? <TunnelsPanel key={i} snapshot={snapshot} engine={engineRef.current!} /> : null;
                    return <Field key={`${field.key ?? field.label}-${i}`} field={field} engine={engineRef.current!} />;
                  })}
                </div>
              </details>
            </Fragment>
          ))}
        </aside>
        <section id="stage" className={split ? "split" : undefined}>
          <div
            id="viewport"
            onPointerDownCapture={(e) => { if (e.button === 2) rightDown.current = { x: e.clientX, y: e.clientY }; }}
            onContextMenu={(e) => {
              e.preventDefault();
              // A right drag moves the view: only a right click opens the menu.
              if (Math.hypot(e.clientX - rightDown.current.x, e.clientY - rightDown.current.y) > 5) return;
              const part = engineRef.current?.pickAt(e.clientX, e.clientY);
              if (!part) return setBayMenu(null);
              engineRef.current?.select(null);
              setBayMenu({ x: e.clientX, y: e.clientY, part });
            }}
          />
          {split && snapshot && engineRef.current && <Bay2D snapshot={snapshot} engine={engineRef.current} onMenu={(menu) => { engineRef.current?.select(null); setBayMenu(menu); }} />}
          {bayMenu && snapshot && engineRef.current && <BayMenu menu={bayMenu} snapshot={snapshot} engine={engineRef.current} onClose={closeMenu} />}
          <div id="overlay" />
          <div className="toolbar">
            <div className="tg panels">
              {(["config", "side"] as const).map((name) => (
                <Button key={name} type="button" size="xs" variant={hidden[name] ? "outline" : "default"} aria-pressed={!hidden[name]} onClick={() => setHidden((h) => ({ ...h, [name]: !h[name] }))}>
                  {name === "config" ? "Settings" : "Summary"}
                </Button>
              ))}
            </div>
            <div className="tg">
              <Button type="button" size="xs" variant={split ? "default" : "outline"} aria-pressed={split} onClick={() => setSplit((v) => !v)}>
                2D + 3D
              </Button>
            </div>
            <div className="tg" id="views">
              {(["iso", "front", "side", "top", "fit"] as const).map((view) => (
                <Button key={view} type="button" size="xs" variant="outline" onClick={() => engineRef.current?.view(view)}>
                  {view === "iso" ? "Iso" : view === "front" ? "Front" : view === "side" ? "Side" : view === "top" ? "Top" : "Fit"}
                </Button>
              ))}
            </div>
            <div>
              <Button type="button" size="xs" variant="outline" disabled={!snapshot?.history.undo} title="Undo (Ctrl+Z)" onClick={() => engineRef.current?.undo()}>
                Undo
              </Button>
              <Button type="button" size="xs" variant="outline" disabled={!snapshot?.history.redo} title="Redo (Ctrl+Y)" onClick={() => engineRef.current?.redo()}>
                Redo
              </Button>
            </div>
            <div className="tg">
              <Button
                type="button"
                size="xs"
                variant={snapshot?.measure.active ? "default" : "outline"}
                onClick={() => engineRef.current?.setMeasure(!snapshot?.measure.active)}
              >
                Measure
              </Button>
              <Button
                type="button"
                size="xs"
                variant={snapshot?.measure.snap ? "default" : "outline"}
                onClick={() => engineRef.current?.setSnap(!snapshot?.measure.snap)}
              >
                Snap
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={() => engineRef.current?.clearMeasure()}>
                Clear
              </Button>
            </div>
            <div className="tg">
              {(["loads", "dims", "tags", "row"] as const).map((key) => (
                <Button
                  key={key}
                  type="button"
                  size="xs"
                  variant={snapshot?.visibility[key] ? "default" : "outline"}
                  onClick={() => setVisibility(key)}
                >
                  {{ loads: "Loads", dims: "Dimensions", tags: "Bay tags", row: "Other bays" }[key]}
                </Button>
              ))}
            </div>
          </div>
          {snapshot && engineRef.current && !snapshot.measure.active && <SelectionCard snapshot={snapshot} engine={engineRef.current} />}
          <div id="hud">
            {snapshot?.measure.active && (
              <div className="hudbox" dangerouslySetInnerHTML={{ __html: snapshot.measure.help }} />
            )}
            {snapshot?.measure.list.length ? (
              <div className="hudbox">
                {snapshot.measure.list.map((item) => (
                  <div className="mrow" key={item.i}>
                    <span dangerouslySetInnerHTML={{ __html: item.text }} />
                    <Button type="button" size="xs" variant="ghost" onClick={() => engineRef.current?.removeMeasure(item.i)}>
                      ✕
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="stat" id="stat">{snapshot?.summary.stat}</div>
        </section>
        <aside id="side">{snapshot && <SidePanel snapshot={snapshot} engine={engineRef.current!} configName={sign?.configs.find((c) => c.id === sign.activeId)?.name ?? "Configuration 1"} projectBoms={sign ? { storageKey: "sysconf.bom-bays." + sign.projectId, list: () => sign.configs.flatMap((c) => {
            const config = c.id === sign.activeId ? snapshot.config : c.config;
            return config ? [{ id: c.id, name: c.name, bom: (bays: number) => engineRef.current!.bomOf(config, bays) }] : [];
          }) } : undefined} />}</aside>
      </main>
      <nav id="mnav" aria-label="Panels">
        {(["config", "stage", "side"] as const).map((name) => (
          <Button
            key={name}
            type="button"
            variant={pane === name ? "default" : "ghost"}
            onClick={() => setPane(name)}
          >
            {name === "config" ? "Configure" : name === "stage" ? "3D view" : "Summary & BOM"}
          </Button>
        ))}
      </nav>
    </div>
  );
}
