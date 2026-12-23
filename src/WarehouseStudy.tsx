import {
  skuProductValues,
  syncSkuProducts,
  skuSummary,
  type SkuProduct,
} from "@/features/projects/sku-products";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Maximize2,
  RotateCcw,
  Building2,
  Package,
  Activity,
  Forklift,
  Layers,
  Calculator,
  FileText, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  newStudy,
  buildingResult,
  layout,
  product,
  shift,
  activity,
  fleet,
  trucks,
  systems,
  clientReport,
  type Study,
  type Building,
  type Product,
  type Shift,
} from "./warehouse-study";
import Catalog from "./WarehouseCatalog";
import { BayCard, DesignPanel, DesignToolbar, RowMenu, useRowDesign } from "./WarehouseDesignPanel";
import { useUnderlay } from "./warehouse-underlay";
import { PlanImport, usePlanMeasure, type PlanHost } from "./WarehouseExtras";
import WarehouseStudyView, {
  productColors,
  type View,
} from "./WarehouseStudyView";
import "./warehouse-study.css";
import WarehouseBudget from "./WarehouseBudget";
import { applyBrief, partKey, type Requirement } from "./warehouse-link";
import type { warehouseBom } from "./warehouse-link";
import { buildWarehousePdf } from "./warehouse-report";
import { kindLabel, totalCsv } from "./features/system-configurator/domain/bom-total";
import { budgetResult, newBudget, type Budget } from "./warehouse-budget";
import StudyNumber from "./StudyNumber";
import { storageRules } from "./warehouse-systems";
import { Popover } from "radix-ui";
import { api } from "./api";
import {
  choose,
  useActiveToolInteraction,
} from "@/features/chat/tool-interaction";

const fmt = (n: number) =>
  n.toLocaleString("en-CA", { maximumFractionDigits: 2 });
/** Each step of the wizard: its label and icon. */
const stepViews = {
  building: ["Building", Building2],
  product: ["Product", Package],
  operation: ["Operation Data", Activity],
  mhe: ["MHE", Forklift],
  storage: ["Storage System", Layers],
  budget: ["Budget", Calculator],
  report: ["Report", FileText],
} as const;
type StepId = keyof typeof stepViews;
export default function WarehouseStudy({
  initialSettings,
  name,
  onChange,
  canBudget = false,
  initialBudget,
  onBudgetChange,
  initialStep,
  productDefaults,
  skuProducts = [],
  design = false,
  layoutFirst = false,
  useRack,
  onRackUsed,
  title = "WH Wizard",
  planKey,
  link,
  requirements,
  dealNumber = "",
}: {
  /** The System Configurator of the project: its bays, and the parts of a layout built with them. */
  link?: { racks: NonNullable<Product["rack"]>[]; bom: (study: Study) => ReturnType<typeof warehouseBom> };
  /** The figures read from the client's brief. */
  requirements?: Requirement[];
  /** The Zoho deal number of the project: where the client portal finds the project. */
  dealNumber?: string;
  /** Design mode: the storage step is edited in the 3D view, row by row. */
  design?: boolean;
  /** The racking is designed before the operation data (Warehouse Wizard Lite). */
  layoutFirst?: boolean;
  /** A System Configurator configuration to store every product in, asked from there. */
  useRack?: string;
  onRackUsed?: () => void;
  title?: string;
  /** Where the imported plan is kept in this browser: one per project. */
  planKey?: string;
  initialSettings?: Study;
  name: string;
  onChange: (s: Study) => void;
  canBudget?: boolean;
  initialBudget?: Budget;
  onBudgetChange?: (b: Budget) => void;
  /** Step id to open on (e.g. "budget" from the Budget Hub deep link). */
  initialStep?: string;
  productDefaults?: Partial<Product>;
  skuProducts?: SkuProduct[];
}) {
  const [portal, setPortal] = useState<{ linked: boolean; busy: boolean; message: string }>({ linked: false, busy: false, message: "" });
  useEffect(() => {
    api<{ configured: boolean }>("/portal/status")
      .then((s) => setPortal((p) => ({ ...p, linked: s.configured })))
      .catch(() => {});
  }, []);
  const sendToPortal = async () => {
    const deal = (dealNumber || window.prompt("Deal number of the project in the client portal (for example D-0570)") || "").trim();
    if (!deal) return;
    setPortal((p) => ({ ...p, busy: true, message: "" }));
    try {
      const { warehouseGlb } = await import("./warehouse-export");
      const form = new FormData();
      form.set("deal", deal);
      form.set("name", `${name || "Warehouse"} 3D model`);
      form.set("file", new Blob([await warehouseGlb(study)], { type: "model/gltf-binary" }), "warehouse.glb");
      const sent = await api<{ status?: string; replaced: boolean }>("/portal/models", { method: "POST", body: form });
      setPortal((p) => ({
        ...p,
        busy: false,
        message: `Sent to the client portal${sent.replaced ? " (replaces the previous one)" : ""}. ${sent.status === "pending" ? "It waits for approval before the client sees it." : "The client can see it."}`,
      }));
    } catch (error) {
      setPortal((p) => ({ ...p, busy: false, message: error instanceof Error ? error.message : "The model could not be sent." }));
    }
  };
  const [study, setStudy] = useState<Study>(() => {
    if (initialSettings?.version === 1) {
      // Rows placed by hand belong to the design mode only; without it the layout is always generated.
      const { rows, rowsKey, tunnels, ...generated } = initialSettings;
      return {
        ...(design ? initialSettings : (generated as Study)),
        products: syncSkuProducts(
          initialSettings.products,
          { version: 2, activeProductId: "", products: skuProducts },
          initialSettings.dismissedSkuIds,
        ),
      };
    }
    const study = newStudy();
    const started: Study = {
      ...study,
      products: skuProducts.some((p) => skuProductValues(p))
        ? skuProducts.flatMap((item) => {
            const values = skuProductValues(item);
            return values ? [{ ...product(), ...values }] : [];
          })
        : study.products.map((p) => ({ ...p, ...productDefaults })),
    };
    return applyBrief(started, requirements).study;
  });
  // A linked bay follows its configuration; one that was deleted keeps its last figures.
  useEffect(() => {
    if (!link) return;
    setStudy((s) => {
      const products = s.products.map((p) => {
        const now = p.rack && link.racks.find((r) => r.configId === p.rack!.configId);
        return now && JSON.stringify(now) !== JSON.stringify(p.rack) ? { ...p, rack: now } : p;
      });
      return products.every((p, i) => p === s.products[i]) ? s : { ...s, products };
    });
  }, [link]);
  useEffect(() => {
    const rack = useRack && link?.racks.find((r) => r.configId === useRack);
    if (!rack) return;
    setStudy((s) => ({ ...s, system: "Single Selective", products: s.products.map((p) => ({ ...p, rack })) }));
    onRackUsed?.();
  }, [useRack, link, onRackUsed]);
  useEffect(() => {
    setStudy((s) => {
      const products = syncSkuProducts(
        s.products,
        { version: 2, activeProductId: "", products: skuProducts },
        s.dismissedSkuIds,
      );
      return JSON.stringify(products) === JSON.stringify(s.products)
        ? s
        : { ...s, products };
    });
  }, [skuProducts]);
  // With the layout first, the operation data comes just before the budget.
  const stepIds: StepId[] = [
    "building",
    "product",
    ...((layoutFirst ? ["mhe", "storage", "operation"] : ["operation", "mhe", "storage"]) as StepId[]),
    ...(canBudget ? (["budget"] as const) : []),
    "report",
  ];
  const [step, setStep] = useState(() => {
      const index = initialStep ? (stepIds as string[]).indexOf(initialStep) : -1;
      return index >= 0 ? index : 0;
    }),
    [plan, setPlan] = useState(false),
    [split, setSplit] = useState(false),
    [view, setView] = useState<View>("Isometric"),
    [reset, setReset] = useState(0),
    [showPallets, setShowPallets] = useState(true),
    [showClearances, setShowClearances] = useState(true),
    [showColumns, setShowColumns] = useState(true),
    [showAisles, setShowAisles] = useState(true),
    [showWalls, setShowWalls] = useState(true),
    [showInfo, setShowInfo] = useState(false),
    [motion, setMotion] = useState(
      () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [panelScrolling, setPanelScrolling] = useState(false),
    [error, setError] = useState(""),
    [summaryOpen, setSummaryOpen] = useState(false),
    [details, setDetails] = useState<"summary" | "storage" | "review">(
      "summary",
    );
  // Follow a deep-linked step (Budget Hub -> ?step=budget) without resetting
  // the study when the user later moves through the wizard themselves.
  useEffect(() => {
    if (!initialStep) return;
    const index = (stepIds as string[]).indexOf(initialStep);
    if (index >= 0) setStep(index);
  }, [initialStep, canBudget]);
  const summaryTrigger = useRef<HTMLButtonElement>(null);
  const panelScrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(panelScrollTimer.current), []);
  const viewer = useRef<HTMLDivElement>(null),
    b = study.building,
    g = useMemo(() => buildingResult(b), [b]),
    result = useMemo(() => layout(study), [study]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    onChangeRef.current(study);
  }, [study]);
  const [budget, setBudget] = useState<Budget | undefined>(initialBudget);
  const designing = design && stepIds[step] === "storage";
  const designer = useRowDesign(study, setStudy, designing, (budget ?? newBudget()).positionRates[study.system] ?? 0);
  const plan2d = useUnderlay(planKey);
  // Without the design mode, the plan import works on the generated layout: it sizes the building only.
  const ruler = usePlanMeasure();
  // The split view: the 2D plan on top and the 3D view below, each with its own height in pixels.
  const [heights, setHeights] = useState<{ plan: number; scene: number }>(() => {
    try {
      const kept = JSON.parse(localStorage.getItem("study-split-heights") || "null");
      if (kept?.plan && kept?.scene) return kept;
    } catch { /* The usual heights. */ }
    return { plan: 420, scene: 420 };
  });
  const resize = (which: "plan" | "scene", height: number) =>
    setHeights((now) => {
      const next = { ...now, [which]: Math.round(Math.min(2000, Math.max(160, height))) };
      try { localStorage.setItem("study-split-heights", JSON.stringify(next)); } catch { /* Kept for this visit only. */ }
      return next;
    });
  /** The bar under a view: drag it to make that view taller or shorter. */
  const heightBar = (which: "plan" | "scene", name: string) => (
    <button type="button" className="study-divider" aria-label={`Height of the ${name}`} title={`Drag to change the height of the ${name}`}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        resize(which, e.clientY - e.currentTarget.previousElementSibling!.getBoundingClientRect().top);
      }}
      onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); resize(which, heights[which] + (e.key === "ArrowUp" ? -40 : 40)); } }}
    />
  );
  const planHost: PlanHost = {
    measure: ruler.measure,
    setMeasure: (next) => { ruler.setMeasure(next); if (next) ruler.askView(); },
    askView: ruler.askView,
    applyScale: ruler.applyScale,
    applyPlan: (building) => setStudy((s) => ({ ...s, building })),
    keepsZones: false,
  };
  // A tool drawn on the plan (block, scale) shows it.
  useEffect(() => {
    if ((designer.viewAsked || ruler.asked) && !(split && designing)) setPlan(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designer.viewAsked, ruler.asked]);
  function building(key: keyof Building, value: number) {
    setStudy((s) => ({ ...s, building: { ...s.building, [key]: value } }));
  }
  const [focusedProduct, setFocusedProduct] = useState<string | null>(null);
  const productNodes = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (step === 1 && focusedProduct) {
      const node = productNodes.current.get(focusedProduct);
      node?.scrollIntoView({ block: "nearest" });
      node?.querySelector("input")?.focus({ preventScroll: true });
    }
  }, [focusedProduct, step]);
  const steps: string[] = stepIds.map((id) => stepViews[id][0]),
    at = stepIds[step],
    /** The steps about the layout itself, once building, products, trucks and operations are given. */
    onLayout = at === "storage" || at === "budget" || at === "report";
  const brief = applyBrief(study, requirements);
  const parts = useMemo(() => (link && (step === stepIds.indexOf("budget") || step === stepIds.indexOf("report")) ? link.bom(study) : undefined), [link, study, step]);
  const orderParts = parts && !parts.unlinked.length ? parts.rows.filter((r) => !r.kind).map((r) => ({ key: partKey(r), label: r.item, spec: r.spec, qty: r.qty })) : [];
  const operations = activity(study),
    truck = trucks.find((t) => t.id === study.truck)!,
    handling = fleet(operations.peak, truck);
  useActiveToolInteraction((action) => {
    switch (action.action) {
      case "inspect":
        return {
          step: stepIds[step],
          steps: stepIds,
          view: plan ? "plan" : "3d",
          views: ["3d", "plan"],
          camera: view,
          cameras: ["Isometric", "Top", "Front", "Side"],
          selected_product: focusedProduct,
          products: study.products.map(({ id, name }) => ({ id, name })),
          visibility: {
            pallets: showPallets,
            columns: showColumns,
            clearances: showClearances,
            motion,
          },
          actions: [
            "set_step",
            "set_view",
            "set_camera",
            "reset_camera",
            "select_product",
            "set_visibility",
            "open_report",
            "calculate",
          ],
          saved_selections: {
            truck: trucks.map(({ id, name }) => ({ id, name })),
            system: systems,
            note: "Use update_active_tool with approval to change these saved selections.",
          },
        };
      case "set_step": {
        const next = choose(action.value, stepIds);
        setStep(stepIds.indexOf(next));
        return { step: next };
      }
      case "set_view": {
        const next = choose(action.value, ["3d", "plan"]);
        setPlan(next === "plan");
        return { view: next };
      }
      case "set_camera": {
        const next = choose(action.value, [
          "Isometric",
          "Top",
          "Front",
          "Side",
        ] as const);
        setPlan(false);
        setView(next);
        setReset((v) => v + 1);
        return { camera: next };
      }
      case "reset_camera":
        setReset((v) => v + 1);
        return { camera_reset: true };
      case "select_product": {
        const id = choose(
          action.value,
          study.products.map((p) => p.id),
        );
        setFocusedProduct(id);
        setStep(1);
        return { selected_product: id };
      }
      case "set_visibility": {
        const target = choose(action.target, [
          "pallets",
          "columns",
          "clearances",
          "motion",
        ]);
        if (typeof action.visible !== "boolean")
          throw new Error("Visibility requires a boolean.");
        ({
          pallets: setShowPallets,
          columns: setShowColumns,
          clearances: setShowClearances,
          motion: setMotion,
        })[target](action.visible);
        return { target, visible: action.visible };
      }
      case "open_report":
        setDetails("summary");
        setSummaryOpen(true);
        return { report_open: true };
      case "calculate":
        setStep(stepIds.indexOf("report"));
        return {
          capacity: result.capacity,
          demand: result.demand,
          allocated: result.allocated,
          deficit: result.deficit,
          warnings: result.warnings,
        };
      default:
        throw new Error(
          "This interface action is not supported by WH Wizard. Use inspect first.",
        );
    }
  });
  function openDetails(kind: typeof details, trigger: HTMLButtonElement) {
    summaryTrigger.current = trigger;
    setDetails(kind);
    setSummaryOpen(true);
  }
  function updateProduct(id: string, values: Partial<Product>) {
    setStudy((s) => ({
      ...s,
      products: s.products.map((p) => (p.id === id ? { ...p, ...values } : p)),
    }));
  }
  function updateShift(id: string, values: Partial<Shift>) {
    setStudy((s) => ({
      ...s,
      shifts: s.shifts.map((p) => (p.id === id ? { ...p, ...values } : p)),
    }));
  }
  function download(internal = false) {
    const report = clientReport(study, name);
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            internal && canBudget && budget
              ? {
                  ...report,
                  budget: {
                    inputs: budget,
                    results: budgetResult(study, budget, orderParts),
                  },
                }
              : report,
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `checkpoint-warehouse-${internal ? "internal" : "client"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function field(key: keyof Building, label: string, min: number, max: number) {
    return (
      <StudyNumber
        key={key}
        label={label}
        value={b[key]}
        min={min}
        max={max}
        unit="ft"
        onChange={(v) => building(key, v)}
      />
    );
  }
  function columnField(
    key: "spacingX" | "spacingY" | "columnWidth" | "columnDepth" | "columnGap",
    label: string,
    minFt: number,
    maxFt: number,
  ) {
    return (
      <StudyNumber
        key={key}
        label={label}
        value={b[key] * 12}
        min={minFt * 12}
        max={maxFt * 12}
        step={0.25}
        unit="in"
        onChange={(value) => building(key, value / 12)}
      />
    );
  }
  return (
    <div className="warehouse-study">
      <header className="study-heading">
        <div>
          <h1>{title}</h1>
          <p>
            {name} · {study.system} · Concept · ft / in
          </p>
        </div>
        <div className="study-header-actions">
          <Button
            ref={summaryTrigger}
            variant="outline"
            onClick={(e) => openDetails("summary", e.currentTarget)}
          >
            Study summary
          </Button>
          <Button variant="outline" onClick={() => download()}>
            <Download size={15} /> Client JSON
          </Button>
        </div>
      </header>
      <nav className="study-steps" aria-label="WH Wizard steps">
        {steps.map((label, i) => {
          const Icon = stepViews[stepIds[i]][1];
          return (
            <button
              key={label}
              aria-current={step === i ? "step" : undefined}
              onClick={() => setStep(i)}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </nav>
      <div className="study-statusbar">
        <div className="study-metrics" aria-live="polite">
          <div>
            <span>Demand</span>
            <strong>{fmt(result.demand)}</strong>
          </div>
          <div>
            <span>Capacity</span>
            <strong>{fmt(result.capacity)}</strong>
          </div>
          <div>
            <span>Allocated</span>
            <strong>{fmt(result.allocated)}</strong>
          </div>
          <div data-warning={result.deficit > 0}>
            <span>Missing positions</span>
            <strong>{fmt(result.deficit)}</strong>
          </div>
        </div>
        <Button
          variant="outline"
          className="study-review-button"
          data-warning={result.warnings.length > 0}
          onClick={(e) => openDetails("review", e.currentTarget)}
        >
          {result.warnings.length
            ? `${result.warnings.length} points to review`
            : "Assumptions"}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="study-workspace">
        <section className="study-visual">
          <div className={split && designing ? "study-viewer is-split" : "study-viewer"} ref={viewer} onContextMenu={designing ? (e) => e.preventDefault() : undefined}>
            {designing && <RowMenu designer={designer} study={study} />}
            {designing && <DesignToolbar designer={designer} study={study} />}
            {designing && <Catalog designer={designer} study={study} />}
            {designing && <BayCard designer={designer} study={study} />}
            <div className="study-toolbar">
              <div>
                <button aria-pressed={!plan && !(split && designing)} onClick={() => { setPlan(false); setSplit(false); }}>
                  3D
                </button>
                <button aria-pressed={plan && !(split && designing)} onClick={() => { setPlan(true); setSplit(false); }}>
                  Plan
                </button>
                {designing && (
                  <button aria-pressed={split} onClick={() => setSplit(true)}>
                    2D + 3D
                  </button>
                )}
              </div>
              <div>
                {at === "mhe" && !plan && (
                  <Button
                    variant="ghost"
                    aria-pressed={motion}
                    onClick={() => setMotion((v) => !v)}
                  >
                    {motion ? "Pause motion" : "Start motion"}
                  </Button>
                )}
                {stepIds[step] === "storage" && (
                  <Button variant="ghost" aria-pressed={showInfo} onClick={() => setShowInfo((v) => !v)}>
                    <Info size={15} /> Info: {showInfo ? "on" : "off"}
                  </Button>
                )}
                <Popover.Root>
                  <Popover.Trigger asChild>
                    <Button variant="ghost">Display</Button>
                  </Popover.Trigger>
                  <Popover.Content
                    className="study-display-options"
                    align="end"
                    sideOffset={8}
                    aria-label="Display options"
                  >
                    <div className="study-view-options">
                      <label>
                        <input
                          type="checkbox"
                          checked={showPallets}
                          onChange={(e) => setShowPallets(e.target.checked)}
                        />{" "}
                        Pallets
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={showClearances}
                          onChange={(e) => setShowClearances(e.target.checked)}
                        />{" "}
                        Clearances
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={showColumns}
                          onChange={(e) => setShowColumns(e.target.checked)}
                        />{" "}
                        Columns
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={showAisles}
                          onChange={(e) => setShowAisles(e.target.checked)}
                        />{" "}
                        Forklift aisles
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={showWalls}
                          onChange={(ev) => setShowWalls(ev.target.checked)}
                        />{" "}
                        Walls
                      </label>
                    </div>
                    <p>
                      {fmt(b.width)} × {fmt(b.length)} × {fmt(b.height)} ft
                    </p>
                    <div className="study-legend">
                      {study.products.map((p, i) => (
                        <span key={p.id}>
                          <i style={{ background: productColors[i % 4] }} />
                          {p.name}
                        </span>
                      ))}
                      <span>
                        <i style={{ background: "#78878d" }} />
                        Columns
                      </span>
                    </div>
                    {!plan && showPallets && result.allocated > 20000 && (
                      <p className="study-note">
                        Pallet detail hidden above 20,000 allocated positions.
                        All generated racks remain visible.
                      </p>
                    )}
                  </Popover.Content>
                </Popover.Root>
                <Select
                  aria-label="Camera view"
                  value={view}
                  onValueChange={(v) => {
                    setPlan(false);
                    setView(v as View);
                  }}
                  options={["Isometric", "Top", "Front", "Side"].map((v) => ({
                    value: v,
                    label: v,
                  }))}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Reset camera"
                  onClick={() => setReset((v) => v + 1)}
                >
                  <RotateCcw size={16} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Fullscreen view"
                  onClick={() => {
                    const action = document.fullscreenElement
                      ? document.exitFullscreen()
                      : viewer.current?.requestFullscreen();
                    action?.catch(() => setError("Fullscreen is unavailable."));
                  }}
                >
                  <Maximize2 size={16} />
                </Button>
              </div>
            </div>
            <div className="study-canvas">
              {(() => {
                const viewer3d2d = (asPlan: boolean) => (
                  <WarehouseStudyView
                    stage={
                      at === "building" || at === "product" || at === "operation" || at === "mhe"
                        ? at
                        : "storage"
                    }
                    skuProducts={skuProducts}
                    design={designing ? designer.view : undefined}
                    underlay={plan2d.underlay}
                    measure={design ? designer.measureLayer : stepIds[step] === "storage" && ruler.measure ? { points: ruler.measure.points, onPoint: ruler.onPoint } : undefined}
                    {...{
                      study,
                      motion,
                      plan: asPlan,
                      view,
                      reset,
                      showPallets,
                      showClearances,
                      showColumns,
                      showAisles,
                      showWalls,
                      showInfo,
                    }}
                  />
    
                );
                return split && designing ? (
                  <div className="study-split" style={{ gridTemplateRows: `${heights.plan}px 10px ${heights.scene}px 10px` }}>
                    <div>{viewer3d2d(true)}</div>
                    {heightBar("plan", "2D plan")}
                    <div>{viewer3d2d(false)}</div>
                    {heightBar("scene", "3D view")}
                  </div>
                ) : (
                  viewer3d2d(plan)
                );
              })()}
              {onLayout && result.bays.length === 0 && (
                <div className="study-scene-message" role="status">
                  <strong>No racks can be placed with these inputs.</strong>
                  <p>
                    {result.warnings[0] ??
                      "Add product demand and check the available building space."}
                  </p>
                  <Button
                    variant="outline"
                    onClick={(e) =>
                      !storageRules[study.system]?.trucks.includes(study.truck)
                        ? setStep(stepIds.indexOf("mhe"))
                        : openDetails("review", e.currentTarget)
                    }
                  >
                    {!storageRules[study.system]?.trucks.includes(study.truck)
                      ? "Choose compatible MHE"
                      : "Review inputs"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </section>
        <aside
          className={`study-panel${panelScrolling ? " is-scrolling" : ""}`}
          aria-label="Study inputs"
          tabIndex={0}
          onScroll={() => {
            setPanelScrolling(true);
            clearTimeout(panelScrollTimer.current);
            panelScrollTimer.current = setTimeout(
              () => setPanelScrolling(false),
              800,
            );
          }}
        >
          <h2>{steps[step]}</h2>
          {at === "product" && (
            <p className="study-note">
              SKU products show the configured packaging, pattern and layers
              inside the building. Each sample is one loaded pallet; rack levels
              and total demand are configured separately.
            </p>
          )}
          {at === "operation" && (
            <p className="study-note">
              Illustrative receiving (teal) and dispatch (gold) docks. Each is
              shown when its flow is above zero; trailer quantities and traffic
              are not simulated.
            </p>
          )}
          {onLayout && skuProducts.length > 0 && (
            <p className="study-note">
              Racked pallets use the SKU packaging, pattern and layers. Zoom in
              to see individual units; distant pallets use a simplified outline
              for performance.
            </p>
          )}
          {at === "storage" && (
            <Button
              variant="outline"
              className="study-compare-button"
              onClick={(e) => openDetails("storage", e.currentTarget)}
            >
              Compare storage systems
            </Button>
          )}
          {at === "mhe" && (
            <Button
              variant="outline"
              className="study-compare-button"
              onClick={(e) => openDetails("summary", e.currentTarget)}
            >
              Compare handling
            </Button>
          )}
          {at === "building" && (
            <>
              <p className="study-note">
                Describe the building before placing racks. Changes update the
                view and are saved in this project.
              </p>
              {brief.applied.length > 0 && (
                <p className="study-note">
                  Confirmed in the client's brief: {brief.applied.join(", ")}.{" "}
                  <button type="button" className="catalog-link-button" onClick={() => setStudy(brief.study)}>
                    Use these figures
                  </button>
                </p>
              )}
              <section>
                <h3>Building envelope</h3>
                <div className="study-fields">
                  {field("length", "Length", Math.max(50, b.spacingX), 1000)}
                  {field("width", "Width", Math.max(50, b.spacingY), 1000)}
                  {field("height", "Building height", 10, 80)}
                </div>
                <dl className="study-facts">
                  <dt>Floor area</dt>
                  <dd>{fmt(g.area)} sqft</dd>
                  <dt>Volume</dt>
                  <dd>{fmt(g.volume)} ft³</dd>
                  <dt>Usable floor</dt>
                  <dd>
                    {fmt(Math.max(0, g.usableLength))} ×{" "}
                    {fmt(Math.max(0, g.usableWidth))} ft
                  </dd>
                </dl>
              </section>
              <section>
                <h3>Column grid</h3>
                <div className="study-fields">
                  {columnField("spacingX", "Requested X spacing", 10, b.length)}
                  {columnField("spacingY", "Requested Y spacing", 10, b.width)}
                  {columnField("columnWidth", "Column width", 0.5, 20)}
                  {columnField("columnDepth", "Column depth", 0.5, 20)}
                  {columnField("columnGap", "Column clearance", 0, 50)}
                </div>
                <dl className="study-facts">
                  <dt>Grid lines X × Y</dt>
                  <dd>
                    {g.baysX + 1} × {g.baysY + 1}
                  </dd>
                  <dt>Actual spacing</dt>
                  <dd>
                    {fmt(g.spacingX * 12)} × {fmt(g.spacingY * 12)} in
                  </dd>
                  <dt>All / interior columns</dt>
                  <dd>
                    {g.columns.length} / {g.interior}
                  </dd>
                </dl>
                <div className="study-grid-actions">
                  {(["X", "Y"] as const).map((axis) => {
                    const key = axis === "X" ? "length" : "width",
                      spacing = axis === "X" ? b.spacingX : b.spacingY;
                    return (
                      <div key={axis}>
                        <Button
                          variant="outline"
                          disabled={b[key] - spacing < Math.max(50, spacing)}
                          onClick={() => building(key, b[key] - spacing)}
                        >
                          − {axis}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={b[key] + spacing > 1000}
                          onClick={() => building(key, b[key] + spacing)}
                        >
                          Add {axis}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </section>
              <section>
                <h3>Wall clearances</h3>
                <div className="study-fields">
                  {field("front", "Front", 0, 1000)}
                  {field("back", "Back", 0, 1000)}
                  {field("left", "Left", 0, 1000)}
                  {field("right", "Right", 0, 1000)}
                </div>
                {(g.usableLength <= 0 || g.usableWidth <= 0) && (
                  <p role="alert">
                    Clearances leave no usable floor. Reduce them to generate
                    racks.
                  </p>
                )}
              </section>
            </>
          )}
          {at === "product" && (
            <>
              <p className="study-note">
                Charge dimensions and pallet dimensions are separate. Each
                product gets dedicated rack rows in this concept.
                {productDefaults &&
                  " Link a SKU Wizard product to use its saved load configuration."}
                {storageRules[study.system]?.singleChannel &&
                  " This system uses one SKU per channel; the beam bay mode is not applied."}
              </p>
              {study.products.length >= 30 &&
                skuProducts.some(
                  (x) =>
                    skuProductValues(x) &&
                    !study.products.some((p) => p.sourceSkuId === x.id),
                ) && (
                  <p className="study-note" role="alert">
                    This study has reached its 30-product limit. Remove a manual
                    row to load the remaining SKU products automatically.
                  </p>
                )}
              {(study.dismissedSkuIds ?? []).some((id) =>
                skuProducts.some((x) => x.id === id && skuProductValues(x)),
              ) && (
                <p className="study-note">
                  Some SKU Wizard products are taken off this study.{" "}
                  <button
                    type="button"
                    className="catalog-link-button"
                    onClick={() => setStudy((s) => ({ ...s, dismissedSkuIds: [] }))}
                  >
                    Bring them back
                  </button>
                </p>
              )}
              {study.products.map((p, i) => {
                const allocation = result.allocations[i];
                const source = skuProducts.find((x) => x.id === p.sourceSkuId);
                const linked = !!(source && skuProductValues(source));
                const summary = source && skuSummary(source);
                return (
                  <section
                    className="study-item"
                    key={p.id}
                    data-product-id={p.id}
                    data-focused={focusedProduct === p.id}
                    ref={(node) => {
                      if (node) productNodes.current.set(p.id, node);
                      else productNodes.current.delete(p.id);
                    }}
                  >
                    <div className="study-item-header">
                      <Input
                        disabled={linked}
                        aria-label={`Product ${i + 1} name`}
                        maxLength={80}
                        value={p.name}
                        onChange={(e) => {
                          if (e.target.value.trim())
                            updateProduct(p.id, { name: e.target.value });
                        }}
                      />
                      <Button
                        variant="ghost"
                        disabled={study.products.length === 1}
                        title={
                          linked
                            ? "Take this product off the study. It stays in the SKU Wizard."
                            : undefined
                        }
                        onClick={() =>
                          setStudy((s) => ({
                            ...s,
                            products: s.products.filter((x) => x.id !== p.id),
                            // A product linked to the SKU Wizard is not brought back by the link.
                            dismissedSkuIds: p.sourceSkuId
                              ? [...new Set([...(s.dismissedSkuIds ?? []), p.sourceSkuId])]
                              : s.dismissedSkuIds,
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                    <label className="study-field">
                      <span>SKU Wizard product</span>
                      <Select
                        disabled={linked}
                        aria-label={`${p.name} SKU source`}
                        value={p.sourceSkuId ?? "manual"}
                        options={[
                          { value: "manual", label: "Manual product" },
                          ...skuProducts
                            .filter((x) => skuProductValues(x))
                            .map((x) => ({
                              value: x.id,
                              label: `${x.name} - ${x.sku}`,
                            })),
                          ...(p.sourceSkuId && !source
                            ? [
                                {
                                  value: p.sourceSkuId,
                                  label:
                                    "Removed product (last dimensions retained)",
                                },
                              ]
                            : []),
                        ]}
                        onValueChange={(id) => {
                          const item = skuProducts.find((x) => x.id === id);
                          updateProduct(
                            p.id,
                            item
                              ? skuProductValues(item)!
                              : { sourceSkuId: undefined },
                          );
                        }}
                      />
                    </label>
                    {summary && (
                      <p className="study-note">
                        {source!.sku} - {summary.packaging} - Unit{" "}
                        {Math.round((summary.unit.length / 25.4) * 100) / 100} -{" "}
                        {Math.round((summary.unit.width / 25.4) * 100) / 100} -{" "}
                        {Math.round((summary.unit.height / 25.4) * 100) / 100}{" "}
                        inch - {Math.round((summary.unit.weight / 0.45359237) * 10) / 10} lb/unit
                        - {summary.units} units/pallet - {summary.layers} layers
                        - {Math.round(summary.weight / 0.45359237).toLocaleString("en-US")} lb loaded - {summary.pattern}.
                        Configuration managed in SKU Wizard.
                      </p>
                    )}
                    {link && study.system === "Single Selective" && (
                      <label className="study-field">
                        <span>Rack bay</span>
                        <Select
                          aria-label={`${p.name} rack bay`}
                          value={p.rack?.configId ?? "standard"}
                          options={[
                            { value: "standard", label: link.racks.length ? "Standard bay (automatic)" : "Standard bay - no configuration yet" },
                            ...link.racks.map((r) => ({ value: r.configId, label: `${r.name} - ${r.pallets} pallets, ${fmt(r.beam)} in beam` })),
                            ...(p.rack && !link.racks.some((r) => r.configId === p.rack!.configId) ? [{ value: p.rack.configId, label: `${p.rack.name} (deleted)` }] : []),
                          ]}
                          onValueChange={(id) => updateProduct(p.id, { rack: id === "standard" ? undefined : link.racks.find((r) => r.configId === id) })}
                        />
                      </label>
                    )}
                    <div className="study-fields">
                      {(["width", "length", "height"] as const).map((key) => (
                        <StudyNumber
                          key={key}
                          disabled={linked}
                          label={`Charge ${key}`}
                          value={p[key]}
                          min={1}
                          max={240}
                          unit="in"
                          onChange={(v) => updateProduct(p.id, { [key]: v })}
                        />
                      ))}
                      <StudyNumber
                        label="Positions needed"
                        value={p.demand}
                        min={1}
                        max={1000000}
                        step={1}
                        onChange={(v) => updateProduct(p.id, { demand: v })}
                      />
                      <label className="study-field">
                        <span>Levels</span>
                        <Select
                          aria-label={`${p.name} levels`}
                          value={p.levels === 0 ? "auto" : "fixed"}
                          onValueChange={(v) =>
                            updateProduct(p.id, {
                              levels:
                                v === "auto"
                                  ? 0
                                  : Math.max(1, allocation.levels || 1),
                            })
                          }
                          options={[
                            { value: "auto", label: "Auto: full height" },
                            { value: "fixed", label: "Fixed number" },
                          ]}
                        />
                      </label>
                      {p.levels > 0 && (
                        <StudyNumber
                          label="Requested levels"
                          value={p.levels}
                          min={1}
                          max={40}
                          step={1}
                          onChange={(v) => updateProduct(p.id, { levels: v })}
                        />
                      )}
                      <label className="study-field">
                        <span>Bay mode</span>
                        <Select
                          aria-label={`${p.name} bay mode`}
                          value={p.mode}
                          onValueChange={(v) =>
                            updateProduct(p.id, {
                              mode: v as Product["mode"],
                            })
                          }
                          options={["single", "double", "auto"].map(
                            (value) => ({
                              value,
                              label:
                                value === "auto"
                                  ? "Auto (2 → 1)"
                                  : value === "double"
                                    ? "2 pallets per beam"
                                    : "1 pallet per beam",
                            }),
                          )}
                        />
                      </label>
                      <label className="study-field">
                        <span>Pallet type</span>
                        <Select
                          disabled={linked}
                          aria-label={`${p.name} pallet type`}
                          value={p.pallet}
                          onValueChange={(value) => {
                            const dimensions: Record<string, [number, number]> =
                              {
                                "CHEP GMA": [40, 48],
                                "Chip pallet": [40, 48],
                                Euro: [31.5, 47.2],
                                Plastic: [40, 48],
                                Industrial: [48, 48],
                              };
                            updateProduct(p.id, {
                              pallet: value,
                              ...(dimensions[value]
                                ? {
                                    palletWidth: dimensions[value][0],
                                    palletLength: dimensions[value][1],
                                  }
                                : {}),
                            });
                          }}
                          options={[
                            "CHEP GMA",
                            ...(design ? ["Chip pallet"] : []),
                            "Euro",
                            "Plastic",
                            "Industrial",
                            "Custom",
                          ].map((value) => ({ value, label: value }))}
                        />
                      </label>
                      {p.pallet === "Custom" && (
                        <>
                          <StudyNumber
                            disabled={linked}
                            label="Pallet width"
                            min={1}
                            max={240}
                            value={p.palletWidth}
                            unit="in"
                            onChange={(v) =>
                              updateProduct(p.id, { palletWidth: v })
                            }
                          />
                          <StudyNumber
                            disabled={linked}
                            label="Pallet length"
                            min={1}
                            max={240}
                            value={p.palletLength}
                            unit="in"
                            onChange={(v) =>
                              updateProduct(p.id, { palletLength: v })
                            }
                          />
                        </>
                      )}
                    </div>
                    {design && (
                      <StudyNumber
                        label="Overhang (each side)"
                        unit="in"
                        min={0}
                        max={24}
                        step={0.5}
                        value={Math.max(0, Math.round(((p.width - p.palletWidth) / 2) * 10) / 10)}
                        onChange={(o) => updateProduct(p.id, { width: p.palletWidth + 2 * o, length: p.palletLength + 2 * o })}
                      />
                    )}
                    <p className="study-note">
                      Pallet: {fmt(p.palletWidth)} × {fmt(p.palletLength)} in ·{" "}
                      {p.levels === 0
                        ? `auto: ${allocation.levels} of ${allocation.possible} levels`
                        : `${allocation.possible} levels possible`}{" "}
                      ·{" "}
                      {allocation.allocated} / {p.demand} allocated. Height rule
                      remains provisional.
                    </p>
                  </section>
                );
              })}
              <Button
                variant="outline"
                disabled={study.products.length >= 30}
                onClick={() =>
                  setStudy((s) => ({
                    ...s,
                    products: [
                      ...s.products,
                      {
                        ...product(),
                        ...productDefaults,
                        name: `Product ${s.products.length < 26 ? String.fromCharCode(65 + s.products.length) : s.products.length + 1}`,
                      },
                    ],
                  }))
                }
              >
                Add product
              </Button>
            </>
          )}
          {at === "operation" && (
            <>
              <p className="study-note">
                Successive work periods, up to 24 hours per day. Peak uses the
                largest single inbound or outbound hourly rate.
              </p>
              {study.shifts.map((p, i) => (
                <section className="study-item" key={p.id}>
                  <div className="study-item-header">
                    <Input
                      aria-label={`Shift ${i + 1} name`}
                      maxLength={80}
                      value={p.name}
                      onChange={(e) => {
                        if (e.target.value.trim())
                          updateShift(p.id, { name: e.target.value });
                      }}
                    />
                    <Button
                      variant="ghost"
                      disabled={study.shifts.length === 1}
                      onClick={() =>
                        setStudy((s) => ({
                          ...s,
                          shifts: s.shifts.filter((x) => x.id !== p.id),
                        }))
                      }
                    >
                      Remove
                    </Button>
                  </div>
                  <div className="study-fields">
                    {(
                      ["inbound", "outbound", "operators", "hours"] as const
                    ).map((key) => (
                      <StudyNumber
                        key={key}
                        label={
                          {
                            inbound: "Pallets in / h",
                            outbound: "Pallets out / h",
                            operators: "Operators",
                            hours: "Duration",
                          }[key]
                        }
                        value={p[key]}
                        min={key === "hours" ? 0.5 : 0}
                        max={
                          key === "hours"
                            ? 24 - operations.hours + p.hours
                            : key === "operators"
                              ? 10000
                              : 100000
                        }
                        step={key === "hours" ? 0.5 : 1}
                        unit={key === "hours" ? "h" : ""}
                        onChange={(v) => updateShift(p.id, { [key]: v })}
                      />
                    ))}
                  </div>
                </section>
              ))}
              <Button
                variant="outline"
                disabled={operations.hours >= 24 || study.shifts.length >= 24}
                onClick={() =>
                  setStudy((s) => ({
                    ...s,
                    shifts: [
                      ...s.shifts,
                      {
                        ...shift(s.shifts.length),
                        hours: Math.min(8, 24 - operations.hours),
                      },
                    ],
                  }))
                }
              >
                Add shift
              </Button>
              <section>
                <div className="study-fields">
                  <StudyNumber
                    label="Days / week"
                    value={study.days}
                    min={1}
                    max={7}
                    onChange={(days) => setStudy((s) => ({ ...s, days }))}
                  />
                  <StudyNumber
                    label="Pallets / road truck"
                    value={study.truckCapacity}
                    min={1}
                    max={1000}
                    step={1}
                    onChange={(truckCapacity) =>
                      setStudy((s) => ({ ...s, truckCapacity }))
                    }
                  />
                </div>
                <dl className="study-facts">
                  <dt>Hours / day · week</dt>
                  <dd>
                    {fmt(operations.hours)} · {fmt(operations.weeklyHours)}
                  </dd>
                  <dt>Inbound / day</dt>
                  <dd>{fmt(operations.inbound)}</dd>
                  <dt>Outbound / day</dt>
                  <dd>{fmt(operations.outbound)}</dd>
                  <dt>Peak</dt>
                  <dd>{fmt(operations.peak)} pallets/h</dd>
                  <dt>Estimated inbound trucks</dt>
                  <dd>{operations.trucks} / day</dd>
                  <dt>Operators total · max per shift</dt>
                  <dd>
                    {operations.operators} · {operations.maxOperators}
                  </dd>
                </dl>
              </section>
            </>
          )}
          {at === "mhe" && (
            <>
              <p className="study-note">
                Material Handling Equipment (MHE). Select the forklift used to
                size aisles and estimate the required fleet. Up to six trucks
                move along service aisle lines. This illustrates travel only; it
                does not simulate traffic or handling cycles.
              </p>
              {result.accessAisles.length === 0 && (
                <p className="study-note">
                  Movement needs a compatible storage layout with a usable
                  aisle.
                </p>
              )}
              {storageRules[study.system]?.mechanism.startsWith("shuttle") && (
                <p className="study-note">
                  Fleet and utilization below cover interface feeding forklifts
                  only. Shuttle and lift throughput is not calculated.
                </p>
              )}
              <p className="study-note">
                Catalogue cycle assumptions. Selecting a truck changes aisle
                widths and recalculates the layout.
              </p>
              {trucks.map((t) => {
                const f = fleet(operations.peak, t);
                return (
                  <label className="study-system" key={t.id}>
                    <input
                      type="radio"
                      name="truck"
                      checked={study.truck === t.id}
                      onChange={() => setStudy((s) => ({ ...s, truck: t.id }))}
                    />
                    {t.name}
                    <small>
                      {t.aisle} ft aisle · {f.rate} pallets/h · {f.count} trucks
                      <br />
                      {t.lift} in lift · {fmt(t.load)} lb catalogue limit
                      <br />
                      {t.floor}
                    </small>
                  </label>
                );
              })}
              <dl className="study-facts">
                <dt>Recommended fleet</dt>
                <dd>{handling.count}</dd>
                <dt>Theoretical utilization</dt>
                <dd>
                  {handling.utilization === null
                    ? "Not applicable"
                    : fmt(handling.utilization) + "%"}
                </dd>
              </dl>
              <p className="study-note">
                Lift reach is checked against the conceptual top level. Pallet
                weight is not collected, so load compatibility is not verified.
                Floor requirements need an on-site check.
              </p>
            </>
          )}
          {at === "storage" && designing && <DesignPanel designer={designer} study={study} setStudy={setStudy} plan={plan2d} />}
          {at === "storage" && !design && (
            <section className="study-design" aria-label="Building plan">
              <PlanImport plan={plan2d} host={planHost} study={study} setStudy={setStudy} />
            </section>
          )}
          {at === "storage" && (
            <>
              <p className="study-note">
                Concept geometry only. Depths and equipment restrictions are
                working assumptions; review them before engineering a project.
              </p>
              {systems.map((system) => (
                <label className="study-system" key={system}>
                  <input
                    type="radio"
                    name="system"
                    checked={study.system === system}
                    disabled={!storageRules[system]}
                    onChange={() => setStudy((s) => ({ ...s, system }))}
                  />
                  {system}
                  <small>
                    {storageRules[system]
                      ? `${storageRules[system].palletsDeep} pallets deep · ${storageRules[system].rotation} · ${storageRules[system].accessSides} access side(s)`
                      : "Not yet installed"}
                  </small>
                </label>
              ))}
              <details className="study-warnings">
                <summary>Selected system assumptions</summary>
                <ul>
                  {storageRules[study.system]?.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                <p>
                  Compatible in this concept:{" "}
                  {storageRules[study.system]?.trucks
                    .map((id) => trucks.find((t) => t.id === id)!.name)
                    .join(", ")}
                  .
                </p>
              </details>
              <dl className="study-facts">
                <dt>Occupied rows</dt>
                <dd>{result.rows}</dd>
                <dt>Access aisles</dt>
                <dd>
                  {result.aisles} × {truck.aisle} ft
                </dd>
                <dt>Reserved aisle area</dt>
                <dd>{fmt(result.aisleArea)} sqft</dd>
                <dt>Internal transfer area</dt>
                <dd>{fmt(result.transferArea)} sqft</dd>
                <dt>Blocked bay attempts</dt>
                <dd>{result.blocked}</dd>
                <dt>Auto short bays</dt>
                <dd>{result.allocations.reduce((n, a) => n + a.short, 0)}</dd>
              </dl>
              <p className="study-note">
                {designing
                  ? "Capacity counts the bays of the rows as drawn, around the columns. Span the rows to use more of the building. A double bay"
                  : "Capacity counts generated bays only. Rows stop when demand is met; this is not the maximum capacity of the entire building. A double bay"}
                {" "} means two pallets along the beam, not double-depth
                storage.
              </p>
            </>
          )}
          {steps[step] === "Budget" && canBudget && (
            <WarehouseBudget
              study={study}
              initial={budget}
              onChange={(b) => onBudgetChange?.(b)}
              onValue={setBudget}
              parts={orderParts}
            />
          )}
          {steps[step] === "Report" && (
            <>
              <p className="study-note">
                Review the saved inputs, calculated allocation and unresolved
                assumptions before sharing. The client JSON uses an explicit
                technical field list.
              </p>
              <dl className="study-facts">
                <dt>Project</dt>
                <dd>{name}</dd>
                <dt>Building</dt>
                <dd>
                  {fmt(b.length)} × {fmt(b.width)} ft
                </dd>
                <dt>Storage</dt>
                <dd>{study.system}</dd>
                <dt>Handling</dt>
                <dd>{truck.name}</dd>
                <dt>Recommended fleet</dt>
                <dd>{handling.count}</dd>
                <dt>Missing positions</dt>
                <dd>{fmt(result.deficit)}</dd>
              </dl>
              <div className="study-actions">
                <Button variant="outline" onClick={() => download()}>
                  <Download size={15} /> Client JSON
                </Button>
                {canBudget && budget && (
                  <Button variant="outline" onClick={() => download(true)}>
                    Internal JSON
                  </Button>
                )}
              </div>
              <div className="study-actions">
                <Button onClick={() => buildWarehousePdf(study, name, parts).save("warehouse-study.pdf")}>
                  <Download size={15} /> PDF report
                </Button>
                <Button
                  variant="outline"
                  title="The warehouse as a 3D file for Twinmotion, Blender or any viewer (glTF, metres)"
                  onClick={async () => {
                    const { warehouseGlb } = await import("./warehouse-export");
                    const url = URL.createObjectURL(new Blob([await warehouseGlb(study)], { type: "model/gltf-binary" }));
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "warehouse.glb";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  3D model (GLB)
                </Button>
                {portal.linked && (
                  <Button
                    variant="outline"
                    disabled={portal.busy}
                    title="Sends the 3D model to the project's page in the client portal, where it waits for approval"
                    onClick={sendToPortal}
                  >
                    {portal.busy ? "Sending…" : "Send to client portal"}
                  </Button>
                )}
                {portal.message && <p className="study-note" role="status">{portal.message}</p>}
                {!!parts?.rows.length && (
                  <Button variant="outline" onClick={() => {
                    const url = URL.createObjectURL(new Blob([totalCsv(parts.names, parts.rows)], { type: "text/csv" }));
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "warehouse-racking-parts.csv";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}>
                    Racking parts CSV
                  </Button>
                )}
              </div>
              <p className="study-note">Client reports exclude internal pricing.</p>
              {link && (
                <section>
                  <h3>Racking parts</h3>
                  {parts?.unlinked.length ? (
                    <p className="study-note">
                      Not counted: {parts.unlinked.join(", ")}. Choose a rack bay for each product in the Product step (single selective).
                    </p>
                  ) : null}
                  {!!parts?.rows.length && (
                    <table className="study-table">
                      <thead>
                        <tr><th>Part</th><th>Qty</th></tr>
                      </thead>
                      <tbody>
                        {parts.rows.map((r) => (
                          <tr key={partKey(r)}>
                            <td>{r.item}{r.kind ? ` (${kindLabel(r).toLowerCase()})` : ""}<br /><small>{r.spec}</small></td>
                            <td>{fmt(r.qty)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              )}
            </>
          )}
          <div className="study-step-footer">
            <Button
              variant="ghost"
              disabled={step === 0}
              onClick={() => setStep((i) => i - 1)}
            >
              Back
            </Button>
            <Button
              disabled={step === steps.length - 1}
              onClick={() => setStep((i) => i + 1)}
            >
              {steps[step] === "Budget" ? "Generate report" : "Next"}
            </Button>
          </div>
        </aside>
      </div>
      <Dialog open={summaryOpen} onOpenChange={setSummaryOpen}>
        <DialogContent
          className="study-report study-summary-modal"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            summaryTrigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {details === "storage"
                ? "Storage concept comparison"
                : details === "review"
                  ? "Points to review and assumptions"
                  : "Study summary"}
            </DialogTitle>
            <DialogDescription>
              {name} · {study.system} · Current configuration and concept
              assumptions.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {details === "review" && (
              <>
                <ul className="study-review-list">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
                <h3>Rules and assumptions</h3>
                {clientReport(study, name).assumptions.map((a) => (
                  <p key={a}>{a}</p>
                ))}
              </>
            )}
            {details === "storage" && (
              <section className="study-report">
                <p>
                  Same building, products and selected {truck.name}. An
                  incompatible truck blocks the layout for that system.
                </p>
                <div className="study-table-wrap">
                  <table className="study-table">
                    <thead>
                      <tr>
                        <th>System</th>
                        <th>Depth (pallets)</th>
                        <th>Access</th>
                        <th>Capacity</th>
                        <th>Missing</th>
                        <th>Truck compatibility</th>
                      </tr>
                    </thead>
                    <tbody>
                      {systems.map((system) => {
                        const r = layout({ ...study, system }),
                          rules = storageRules[system],
                          compatible = rules?.trucks.includes(study.truck);
                        return (
                          <tr
                            key={system}
                            data-selected={system === study.system}
                          >
                            <td>
                              <button
                                onClick={() =>
                                  setStudy((s) => ({ ...s, system }))
                                }
                              >
                                {system}
                              </button>
                            </td>
                            <td>{rules?.palletsDeep}</td>
                            <td>{rules?.rotation}</td>
                            <td>{compatible ? fmt(r.capacity) : "—"}</td>
                            <td>{compatible ? fmt(r.deficit) : "—"}</td>
                            <td>
                              {compatible
                                ? "Concept compatible"
                                : `Requires ${rules?.trucks.map((id) => trucks.find((t) => t.id === id)!.name).join(" / ")}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {details === "summary" && (
              <>
                <h3>Handling comparison</h3>
                <div className="study-table-wrap">
                  <table className="study-table">
                    <thead>
                      <tr>
                        <th>Truck</th>
                        <th>Aisle (ft)</th>
                        <th>Cycle (s)</th>
                        <th>Pallets/h</th>
                        <th>Fleet</th>
                        <th>Utilization</th>
                        <th>Layout capacity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trucks.map((t) => {
                        const f = fleet(operations.peak, t);
                        return (
                          <tr key={t.id} data-selected={t.id === study.truck}>
                            <td>{t.name}</td>
                            <td>{t.aisle}</td>
                            <td>{t.cycle}</td>
                            <td>{f.rate}</td>
                            <td>{f.count}</td>
                            <td>
                              {f.utilization === null
                                ? "—"
                                : fmt(f.utilization) + "%"}
                            </td>
                            <td>
                              {fmt(layout({ ...study, truck: t.id }).capacity)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <>
                  <h3>Product allocation</h3>
                  <div className="study-table-wrap">
                    <table className="study-table">
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Demand</th>
                          <th>Allocated</th>
                          <th>Missing</th>
                          <th>Available levels</th>
                          <th>Bays</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.allocations.map((a) => (
                          <tr key={a.id}>
                            <td>{a.name}</td>
                            <td>{fmt(a.demand)}</td>
                            <td>{fmt(a.allocated)}</td>
                            <td>{fmt(a.demand - a.allocated)}</td>
                            <td>{a.possible}</td>
                            <td>
                              {
                                result.bays.filter(
                                  (bay) => bay.productId === a.id,
                                ).length
                              }
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <h3>Rules and assumptions</h3>
                  {clientReport(study, name).assumptions.map((a) => (
                    <p key={a}>{a}</p>
                  ))}
                </>
              </>
            )}
          </DialogBody>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
    </div>
  );
}
