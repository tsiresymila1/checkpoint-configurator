import { Select } from "@/components/ui/select";
import {
  choose,
  useActiveToolInteraction,
} from "@/features/chat/tool-interaction";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  RotateCcw,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import PalletScene, { type Packaging } from "./PalletScene";
import {
  example,
  layerBoxes,
  palletPatterns,
  palletTotals,
  validatePallet,
  type PalletInput,
} from "./pallet-engine";

const steps = [
  "Unit information",
  "Pallet data",
  "Layer configuration",
  "Layer alignment",
  "Results",
];

const formats = [
  { name: "Pallet", label: "48 × 40 inch", l: 1219.2, w: 1016 },
  { name: "Pallet", label: "54 × 40 inch", l: 1371.6, w: 1016 },
  { name: "Industrial", label: "47.24 × 39.37 inch", l: 1200, w: 1000 },
  { name: "Europallet", label: "47.24 × 31.5 inch", l: 1200, w: 800 },
];
// Stored values, the packing engine and the 3D scene stay in mm; the interface shows inches.
const MM_PER_INCH = 25.4;
const MAX_OVERHANG_MM = 150;
const inchValue = (mm: number) =>
  Number.isFinite(mm) ? Number((mm / MM_PER_INCH).toFixed(4)) : "";
export const palletDefaults = {
  p: example,
  packaging: "box" as Packaging,
  alignment: "parallel",
  quantityMode: "auto",
  quantity: 10,
  overhang: false,
  allowance: 25,
  selected: 0,
  units: {} as Record<string, string>,
  heightMode: "layers",
};
function read(
  storageKey: string,
  initialSettings?: typeof palletDefaults,
): typeof palletDefaults {
  try {
    const saved =
      initialSettings ?? JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (
      saved &&
      Object.keys(example).every((k) => typeof saved.p?.[k] === "number") &&
      !validatePallet(saved.p)
    )
      return {
        ...palletDefaults,
        ...saved,
        packaging: ["bag", "tote"].includes(saved.packaging)
          ? saved.packaging
          : "box",
      };
  } catch {}
  if (storageKey === "checkpoint.pallet.v2")
    try {
      const p = JSON.parse(
        localStorage.getItem("checkpoint.pallet.v1") ?? "null",
      );
      if (p && !validatePallet(p)) return { ...palletDefaults, p };
    } catch {}
  return palletDefaults;
}
function PackagingIcon({
  bag = false,
  tote = false,
}: {
  bag?: boolean;
  tote?: boolean;
}) {
  return tote ? (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M5 12 43 12 38 40 10 40 Z M5 12 12 6 36 6 43 12 M15 20 33 20 M15 25 33 25" />
    </svg>
  ) : bag ? (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M13 7 Q24 3 35 7 L38 38 Q24 45 10 38 Z" />
      <path d="M13 10 Q24 7 35 10 M11 35 Q24 40 37 35 M16 9 L15 35" />
    </svg>
  ) : (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M5 14 24 4 43 14 43 35 24 45 5 35 Z M5 14 24 25 43 14 M24 25 24 45 M15 9 34 20 34 29" />
    </svg>
  );
}
export default function PalletCalculator({
  storageKey = "checkpoint.pallet.v2",
  initialSettings,
  onSettingsChange,
  headerActions,
}: {
  headerActions?: ReactNode;
  storageKey?: string;
  initialSettings?: typeof palletDefaults;
  onSettingsChange?: (value: typeof palletDefaults) => void;
}) {
  const [state, setState] = useState(() => read(storageKey, initialSettings)),
    [step, setStep] = useState(0),
    [mode, setMode] = useState("3d"),
    [reset, setReset] = useState(0),
    [metric, setMetric] = useState(true),
    [reportHtml, setReportHtml] = useState(""),
    [custom, setCustom] = useState(false);
  const {
    p,
    packaging,
    alignment,
    quantityMode,
    quantity,
    overhang,
    allowance,
    selected,
    units,
    heightMode,
  } = state;
  const patch = (values: Partial<typeof palletDefaults>) =>
    setState((s) => ({ ...s, ...values }));
  const update = (key: keyof PalletInput, value: number) =>
    setState((s) => ({ ...s, p: { ...s.p, [key]: value }, selected: 0 }));
  const patterns = useMemo(
    () =>
      palletPatterns(p, {
        quantity: quantityMode === "manual" ? quantity : undefined,
        overhang: overhang ? allowance : 0,
      }),
    [p, quantityMode, quantity, overhang, allowance],
  );
  const pattern = patterns[Math.min(selected, patterns.length - 1)],
    totals = palletTotals(p, pattern),
    error = validatePallet(p);
  useActiveToolInteraction((action) => {
    const stepIds = ["unit", "pallet", "layer", "alignment", "results"];
    switch (action.action) {
      case "inspect":
        return {
          step: stepIds[step],
          steps: stepIds,
          view: mode === "2d" ? "plan" : "3d",
          views: ["3d", "plan"],
          actions: [
            "set_step",
            "set_view",
            "reset_camera",
            "calculate",
            "open_report",
          ],
          saved_selections: {
            packaging: ["box", "tote", "bag"],
            alignment: ["parallel", "mirror-x", "mirror-y", "rotate"],
            patterns: patterns.map((v, index) => ({
              index,
              name: v.name,
              units_per_layer: v.boxes.length,
            })),
            selected_pattern: selected,
            pallet_formats: formats,
            note: "Use update_active_tool with approval to change saved selections. Stored pallet dimensions are in mm (the interface displays inches); weights in kg.",
          },
        };
      case "set_step": {
        const next = choose(action.value, stepIds);
        changeStep(stepIds.indexOf(next));
        return { step: next };
      }
      case "set_view": {
        const next = choose(action.value, ["3d", "plan"]);
        setMode(next === "plan" ? "2d" : "3d");
        return { view: next };
      }
      case "reset_camera":
        setReset((v) => v + 1);
        return { camera_reset: true };
      case "calculate":
        if (error || configError || !pattern)
          throw new Error(
            error || configError || "No valid pallet layout is available.",
          );
        changeStep(4);
        return { ...totals, dimensions: "mm", weight_unit: "kg" };
      case "open_report":
        if (error || configError || !pattern)
          throw new Error(
            error || configError || "No valid pallet layout is available.",
          );
        exportReport();
        return { report_open: true };
      default:
        throw new Error(
          "This interface action is not supported by SKU Wizard. Use inspect first.",
        );
    }
  });
  const configError =
    quantityMode === "manual" &&
    (!Number.isInteger(quantity) || quantity < 1 || quantity > 500)
      ? "Enter a whole quantity between 1 and 500."
      : overhang &&
          (!Number.isFinite(allowance) ||
            allowance < 0 ||
            allowance > MAX_OVERHANG_MM)
        ? "Overhang allowance must be between 0 and 5.9 inch per side."
        : "";
  useEffect(() => {
    if (!error && !configError) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {}
      onSettingsChange?.(state);
    }
  }, [state, error, configError]);
  const lengthUnit = "inch" as const;
  const dimension = (key: keyof PalletInput, label: string, weight = false) => {
    // Lengths are always entered in inches; only weights keep a kg/lbs choice.
    const u = weight ? (units[key] ?? "kg") : "inch",
      factor = u === "inch" ? MM_PER_INCH : u === "lbs" ? 0.45359237 : 1;
    return (
      <label className="pallet-field" key={key}>
        <span>{label}</span>
        <div className="pallet-unit-input">
          <Input
            aria-label={label}
            type="number"
            min={0.01}
            step="any"
            value={
              Number.isFinite(p[key])
                ? Number((p[key] / factor).toFixed(4))
                : ""
            }
            onChange={(e) =>
              update(
                key,
                e.target.value === "" ? NaN : Number(e.target.value) * factor,
              )
            }
          />
          {weight ? (
            <Select
              aria-label={label + " unit"}
              className="pallet-unit-select"
              value={u}
              onValueChange={(value) =>
                patch({ units: { ...units, [key]: value } })
              }
              options={["kg", "lbs"].map((value) => ({
                value,
                label: value,
              }))}
            />
          ) : (
            <span className="pallet-unit-fixed">inch</span>
          )}
        </div>
      </label>
    );
  };
  const toggle = (
    label: string,
    options: { value: string; label: string }[],
    value: string,
    onChange: (v: string) => void,
  ) => (
    <div className="pallet-toggle-row">
      <h3>{label}</h3>
      <div className="pallet-segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <Button
            key={o.value}
            variant="ghost"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  );
  const number = (n: number) =>
    Number.isFinite(n)
      ? n.toLocaleString("en", { maximumFractionDigits: 1 })
      : "—";
  const inches = (mm: number) =>
    Number.isFinite(mm)
      ? (mm / MM_PER_INCH).toLocaleString("en", { maximumFractionDigits: 2 })
      : "—";
  const len = (n: number) => `${inches(n)} inch`;
  const wt = (n: number) =>
    `${number(metric ? n : n / 0.45359237)} ${metric ? "kg" : "lbs"}`;
  const results = [
    [
      "Unit packaging",
      packaging === "bag" ? "Bag" : packaging === "tote" ? "Tote" : "Box",
    ],
    [
      "Unit dimensions",
      `${len(p.length)} × ${len(p.width)} × ${len(p.height)}`,
    ],
    ["Unit weight", wt(p.weight)],
    [
      "Pallet dimensions",
      `${len(p.palletLength)} × ${len(p.palletWidth)} × ${len(p.palletHeight)}`,
    ],
    [
      "Load dimensions",
      `${len(totals.loadLength)} × ${len(totals.loadWidth)} × ${len(p.layers * p.height)}`,
    ],
    [
      "Total dimensions",
      `${len(Math.max(p.palletLength, totals.loadLength))} × ${len(Math.max(p.palletWidth, totals.loadWidth))} × ${len(totals.height)}`,
    ],
    ["Total weight (including pallet)", wt(totals.weight)],
    ["Total height", len(totals.height)],
    ["Units per layer", number(totals.perLayer)],
    ["Number of layers", number(p.layers)],
    ["Total number of packages", number(totals.units)],
    ["Surface usage", `${number(totals.coverage)}%`],
    [
      "Overhang per side",
      `L: ${len(totals.overhangLength)} · W: ${len(totals.overhangWidth)}`,
    ],
  ];
  function exportReport() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 ${p.palletLength + 320} ${p.palletWidth + 320}"><rect width="${p.palletLength}" height="${p.palletWidth}" fill="#b5966c"/>${boxes.map((b) => `<rect x="${b.x + 2}" y="${b.y + 2}" width="${b.length - 4}" height="${b.width - 4}" rx="${packaging === "bag" ? Math.min(b.length, b.width) * 0.15 : 0}" fill="#d7bd8e" stroke="#99764a" stroke-width="2"/>`).join("")}</svg>`;
    setReportHtml(
      `<html><head><title>Checkpoint — Pallet report</title><style>body{font:14px Arial;padding:36px;color:#003144}h1{font-size:24px}table{border-collapse:collapse;width:100%}td{padding:9px 15px 9px 0;border-bottom:1px solid #ddd}svg{height:220px;width:100%}p{line-height:1.6}@media print{button{display:none}}</style></head><body><h1>Checkpoint Group — Pallet load specifications</h1><button onclick="window.print()">Print / Save PDF</button>${svg}<table>${results.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</table><p>Alignment: ${alignment}. Maximum height: ${len(p.maxHeight)}. Maximum gross weight: ${wt(p.maxWeight)}.<br>Height check: ${totals.heightOK ? "Passed" : "Exceeded"}. Weight check: ${totals.weightOK ? "Passed" : "Exceeded"}.</p><p>Geometric calculation. Stability, compression and handling conditions require engineering validation.</p></body></html>`,
    );
  }
  const changeStep = (i: number) => {
    setStep(i);
    setReset((v) => v + 1);
    setMode(i === 2 ? "2d" : "3d");
  };
  const unitOptions = [
    { value: "auto", label: "Auto" },
    { value: "manual", label: "Manual" },
  ];
  const boxes = pattern ? layerBoxes(pattern, p, 0, alignment) : [];
  return (
    <div className="main-content pallet-page">
      <div className="page-heading">
        <div>
          <h1>SKU Wizard</h1>
          <p>Configure your unit, pallet and stacking pattern.</p>
        </div>
        <div className="pallet-heading-actions">
          {headerActions}
          <Button
            variant="outline"
            onClick={() => {
              if (
                window.confirm(
                  "Reset this pallet calculation to the example values?",
                )
              ) {
                setState(palletDefaults);
                changeStep(0);
                setCustom(false);
              }
            }}
          >
            <RotateCcw size={15} />
            <span>Reset</span>
          </Button>
        </div>
      </div>
      <nav className="pallet-steps" aria-label="Calculation steps">
        {steps.map((name, i) => (
          <button
            key={name}
            aria-current={step === i ? "step" : undefined}
            disabled={!!error && i > step}
            onClick={() => changeStep(i)}
          >
            <span>{i + 1}</span>
            {name}
          </button>
        ))}
      </nav>
      <div className="pallet-workspace">
        <section className="pallet-inputs">
          <h2>{step === 4 ? "Pallet load specifications" : steps[step]}</h2>
          {step === 0 && (
            <>
              <p>Enter the dimensions and weight of each unit.</p>
              <h3>Unit Packaging</h3>
              <div className="packaging-options">
                {(["box", "tote", "bag"] as const).map((kind) => (
                  <button
                    key={kind}
                    aria-pressed={packaging === kind}
                    onClick={() => patch({ packaging: kind })}
                  >
                    <PackagingIcon
                      bag={kind === "bag"}
                      tote={kind === "tote"}
                    />
                    <span>
                      {kind === "bag"
                        ? "Bag"
                        : kind === "tote"
                          ? "Tote"
                          : "Box"}
                    </span>
                    {packaging === kind && <Check size={15} />}
                  </button>
                ))}
              </div>
              <h3>Unit Dimensions</h3>
              <div className="pallet-dimensions-grid">
                {dimension("width", "Width")}
                {dimension("length", "Length")}
                {dimension("height", "Height")}
              </div>
              <h3>Unit Weight</h3>
              {dimension("weight", "Weight per unit", true)}
              {packaging === "bag" && (
                <p>Use the filled bag dimensions in its laid-flat position.</p>
              )}
            </>
          )}
          {step === 1 && (
            <>
              <p>
                Select a pallet format or enter custom dimensions. Default
                pallet height: 6 inch.
              </p>
              <h3>Pallet Type</h3>
              <div className="pallet-format-options">
                {formats.map((f) => (
                  <button
                    key={f.label}
                    aria-pressed={
                      !custom && p.palletLength === f.l && p.palletWidth === f.w
                    }
                    onClick={() => {
                      patch({
                        p: { ...p, palletLength: f.l, palletWidth: f.w },
                        selected: 0,
                      });
                      setCustom(false);
                    }}
                  >
                    <strong>{f.label}</strong>
                    <span>{f.name}</span>
                  </button>
                ))}
                <button
                  aria-pressed={
                    custom ||
                    !formats.some(
                      (f) => p.palletLength === f.l && p.palletWidth === f.w,
                    )
                  }
                  onClick={() => setCustom(true)}
                >
                  <strong>Custom</strong>
                  <span>Own dimensions</span>
                </button>
              </div>
              {(custom ||
                !formats.some(
                  (f) => p.palletLength === f.l && p.palletWidth === f.w,
                )) && (
                <div className="pallet-dimensions-grid">
                  {dimension("palletWidth", "Pallet width")}
                  {dimension("palletLength", "Pallet length")}
                </div>
              )}
              {dimension("palletHeight", "Pallet height")}
              <details className="pallet-constraints">
                <summary>Load limits & pallet weight</summary>
                {dimension("palletWeight", "Empty pallet weight", true)}
                {dimension("maxHeight", "Maximum total height")}
                {dimension("maxWeight", "Maximum gross weight", true)}
              </details>
            </>
          )}
          {step === 2 && (
            <>
              <p>Choose a quantity and a layer pattern for your pallet.</p>
              {toggle("# Units per layer", unitOptions, quantityMode, (v) =>
                patch({ quantityMode: v, selected: 0 }),
              )}
              {quantityMode === "manual" && (
                <label className="pallet-field">
                  <span>Units per layer</span>
                  <Input
                    aria-label="Units per layer"
                    type="number"
                    min={1}
                    max={500}
                    step={1}
                    value={Number.isFinite(quantity) ? quantity : ""}
                    onChange={(e) =>
                      patch({
                        quantity:
                          e.target.value === "" ? NaN : Number(e.target.value),
                        selected: 0,
                      })
                    }
                  />
                </label>
              )}
              {toggle(
                "Layer Pattern",
                [
                  { value: "aligned", label: "Aligned" },
                  { value: "overhang", label: "Overhang" },
                ],
                overhang ? "overhang" : "aligned",
                (v) => patch({ overhang: v === "overhang", selected: 0 }),
              )}
              {overhang && (
                <label className="pallet-field">
                  <span>
                    Maximum overhang per side<small>inch</small>
                  </span>
                  <Input
                    aria-label="Maximum overhang per side"
                    type="number"
                    min={0}
                    max={5.9}
                    step="any"
                    value={inchValue(allowance)}
                    onChange={(e) =>
                      patch({
                        allowance:
                          e.target.value === ""
                            ? NaN
                            : Number(e.target.value) * MM_PER_INCH,
                        selected: 0,
                      })
                    }
                  />
                </label>
              )}
              <div className="pallet-patterns">
                {patterns.map((pat, i) => (
                  <button
                    key={i}
                    aria-pressed={pattern === pat}
                    onClick={() => patch({ selected: i })}
                  >
                    <svg
                      viewBox={`-160 -160 ${p.palletLength + 320} ${p.palletWidth + 320}`}
                      aria-hidden="true"
                    >
                      <rect
                        className="pattern-base"
                        width={p.palletLength}
                        height={p.palletWidth}
                      />
                      {pat.boxes.map((b, j) => (
                        <rect
                          key={j}
                          x={b.x}
                          y={b.y}
                          width={b.length}
                          height={b.width}
                        />
                      ))}
                    </svg>
                    <strong>
                      {i === 0 && quantityMode === "auto" ? "Auto · " : ""}
                      {pat.boxes.length} units
                    </strong>
                    <span>{pat.name}</span>
                  </button>
                ))}
              </div>
              {!patterns.length && (
                <p role="alert">
                  No matching layout. Check the unit size, quantity and overhang
                  allowance. Limit: 500 units per layer.
                </p>
              )}
              {packaging === "bag" && (
                <p>
                  Bags use their filled envelope. Compression and overlap are
                  not simulated.
                </p>
              )}
            </>
          )}
          {step === 3 && (
            <>
              <p>
                Set the load height or number of layers, then choose how
                alternating layers are aligned.
              </p>
              {toggle(
                "Load height",
                [
                  { value: "height", label: "Height" },
                  { value: "layers", label: "# Layers" },
                ],
                heightMode,
                (v) => patch({ heightMode: v }),
              )}
              {heightMode === "layers" ? (
                <label className="pallet-field">
                  <span>
                    Number of layers<small>1–100</small>
                  </span>
                  <Input
                    aria-label="Number of layers"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={Number.isFinite(p.layers) ? p.layers : ""}
                    onChange={(e) =>
                      update(
                        "layers",
                        e.target.value === "" ? NaN : Number(e.target.value),
                      )
                    }
                  />
                </label>
              ) : (
                <label className="pallet-field">
                  <span>
                    Maximum load height, including pallet<small>inch</small>
                  </span>
                  <Input
                    aria-label="Maximum load height including pallet"
                    type="number"
                    min={inchValue(p.palletHeight + p.height)}
                    step="any"
                    value={inchValue(p.maxHeight)}
                    onChange={(e) => {
                      const maxHeight =
                        e.target.value === ""
                          ? NaN
                          : Number(e.target.value) * MM_PER_INCH;
                      patch({
                        p: {
                          ...p,
                          maxHeight,
                          layers: Math.min(
                            100,
                            Math.max(
                              1,
                              Math.floor(
                                (maxHeight - p.palletHeight) / p.height,
                              ),
                            ),
                          ),
                        },
                      });
                    }}
                  />
                </label>
              )}
              <p>
                Total height including pallet:{" "}
                <strong>{len(totals.height)}</strong>
              </p>
              <h3>Alignment</h3>
              <div className="pallet-alignment-options">
                {[
                  { value: "mirror-x", label: "H-mirrored", symbol: "↔" },
                  { value: "mirror-y", label: "V-mirrored", symbol: "↕" },
                  { value: "rotate", label: "Rotated", symbol: "↻" },
                  { value: "parallel", label: "Parallel", symbol: "⇈" },
                ].map((o) => (
                  <button
                    key={o.value}
                    aria-pressed={alignment === o.value}
                    onClick={() => patch({ alignment: o.value })}
                  >
                    <span aria-hidden="true">{o.symbol}</span>
                    {o.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 4 && (
            <>
              {toggle(
                "Weight unit",
                [
                  { value: "imperial", label: "lbs" },
                  { value: "metric", label: "kg" },
                ],
                metric ? "metric" : "imperial",
                (v) => setMetric(v === "metric"),
              )}
              <dl className="pallet-results">
                {results.map(([a, b]) => (
                  <div key={a}>
                    <dt>{a}</dt>
                    <dd>{b}</dd>
                  </div>
                ))}
              </dl>
              <Button
                variant="outline"
                disabled={!!error || !!configError || !pattern}
                onClick={exportReport}
              >
                <Download size={15} /> Download / Print report
              </Button>
            </>
          )}
          {(error || configError) && (
            <p className="pallet-warning" role="alert">
              {error || configError}
            </p>
          )}
          {!error && step >= 3 && (!totals.heightOK || !totals.weightOK) && (
            <p className="pallet-warning" role="alert">
              {!totals.heightOK && `Total height exceeds ${len(p.maxHeight)}. `}
              {!totals.weightOK && `Gross weight exceeds ${wt(p.maxWeight)}.`}
            </p>
          )}
          <div className="pallet-navigation">
            <Button
              variant="outline"
              disabled={step === 0}
              onClick={() => changeStep(step - 1)}
            >
              <ArrowLeft size={15} />
              Previous Step
            </Button>
            {step < 4 && (
              <Button
                disabled={!!error || !!configError || (step >= 2 && !pattern)}
                onClick={() => changeStep(step + 1)}
              >
                Next Step
                <ArrowRight size={15} />
              </Button>
            )}
          </div>
        </section>
        <section className="pallet-preview" aria-label="Pallet load preview">
          <div className="pallet-preview-toolbar">
            <div className="view-toggle">
              {["3d", "2d"].map((v) => (
                <Button
                  key={v}
                  variant="ghost"
                  disabled={step < 2 && v === "2d"}
                  className={mode === v ? "selected" : ""}
                  aria-pressed={mode === v}
                  onClick={() => setMode(v)}
                >
                  {v === "3d" ? "3D view" : "Layer plan"}
                </Button>
              ))}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Reset pallet camera"
              onClick={() => setReset((v) => v + 1)}
            >
              <RotateCcw size={16} />
            </Button>
          </div>
          <div className="pallet-canvas">
            {!error && !configError && (step < 2 || pattern) ? (
              mode === "2d" ? (
                <svg
                  className="pallet-plan"
                  viewBox={`-180 -180 ${p.palletLength + 360} ${p.palletWidth + 360}`}
                  role="img"
                  aria-label={`${packaging === "bag" ? "Bag" : packaging === "tote" ? "Tote" : "Box"} layer plan`}
                >
                  <defs>
                    <pattern
                      id="pallet-slats"
                      width={p.palletLength}
                      height={p.palletWidth / 7}
                      patternUnits="userSpaceOnUse"
                    >
                      <rect
                        width={p.palletLength}
                        height={(p.palletWidth / 7) * 0.82}
                        fill="#b5966c"
                      />
                    </pattern>
                  </defs>
                  <rect
                    width={p.palletLength}
                    height={p.palletWidth}
                    fill="url(#pallet-slats)"
                  />
                  {boxes.map((b, i) => (
                    <g key={i}>
                      <rect
                        x={b.x + 2}
                        y={b.y + 2}
                        rx={
                          packaging === "bag"
                            ? Math.min(b.length, b.width) * 0.15
                            : 0
                        }
                        width={Math.max(1, b.length - 4)}
                        height={Math.max(1, b.width - 4)}
                        fill={
                          packaging === "tote"
                            ? "#597f87"
                            : packaging === "bag"
                              ? "#d7bd8e"
                              : "#cba16f"
                        }
                        stroke="#99764a"
                        strokeWidth={2}
                      />
                      {packaging === "box" && (
                        <path
                          d={`M${b.x + b.length / 2} ${b.y + 2}v${b.width - 4}`}
                          stroke="#e5c69d"
                          strokeWidth={Math.min(b.length, b.width) * 0.09}
                        />
                      )}
                    </g>
                  ))}
                </svg>
              ) : step < 2 ||
                boxes.length * (step < 3 ? 1 : p.layers) <= 3000 ? (
                <PalletScene
                  p={p}
                  pattern={pattern}
                  step={step}
                  packaging={packaging}
                  alignment={alignment}
                  reset={reset}
                  unit={lengthUnit}
                />
              ) : (
                <div className="scene-fallback">
                  Use the layer plan for loads above 3,000 units.
                </div>
              )
            ) : (
              <div className="scene-fallback">
                Enter valid inputs to preview your{" "}
                {step === 0 ? "unit" : "load"}.
              </div>
            )}
          </div>
          {step >= 2 && (
            <div className="pallet-summary">
              <span>
                <strong>{totals.perLayer}</strong> units / layer
              </span>
              <span>
                <strong>{error ? "—" : totals.units}</strong> total units
              </span>
              <span>
                <strong>{error ? "—" : inches(totals.height)}</strong> inch high
              </span>
            </div>
          )}
          <p className="pallet-preview-note">
            {step === 0
              ? packaging === "bag"
                ? "Filled bag"
                : packaging === "tote"
                  ? "Plastic tote"
                  : "Carton"
              : step === 1
                ? "Wooden pallet"
                : step === 2
                  ? "Single layer"
                  : "Full pallet load"}{" "}
            ·{" "}
            {mode === "3d"
              ? "Drag to rotate. Scroll to zoom."
              : "Top view of the selected layer."}
            {step >= 2 && " Geometric concept; stability requires validation."}
          </p>
        </section>
      </div>
      <Dialog
        open={!!reportHtml}
        onOpenChange={(open) => {
          if (!open) setReportHtml("");
        }}
      >
        <DialogContent
          className="pallet-report-dialog"
          aria-describedby={undefined}
        >
          <DialogHeader>
            <DialogTitle>Pallet load report</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <iframe title="Printable pallet report" srcDoc={reportHtml} />
          </DialogBody>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
    </div>
  );
}
