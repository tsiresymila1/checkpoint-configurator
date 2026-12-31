import { lazy, Suspense, useEffect, useState, type ReactNode, type RefObject } from "react";
import { Camera, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import WarehouseStudyView from "@/WarehouseStudyView";
import type { Study, Zone } from "@/warehouse-study";
import type { Design, Measure } from "@/warehouse-drag";
import type { Underlay } from "@/warehouse-underlay";
import type { PlanReadingState } from "@/WarehouseExtras";
import PlanSheet from "./plan-sheet";
import type { SceneView } from "./scene";

const Scene = lazy(() => import("./scene"));
const VIEWS: SceneView[] = ["Inside", "Aisle", "Overview", "Top"];
/** Without the number of doors, enough of them to see where the docks are. */
const USUAL_DOORS = 4;

/** The plan or the 3D view of the study, beside the questions. */
export default function Viewer({ study, name, doors, racks, clash, plan, onPlan, zone, onZone, onMoveZone, design, underlay: page, reading, measure, planLayer }: {
  study: Study;
  name: string;
  doors?: number;
  /** Whether the racking is shown: not before the products are known. */
  racks: boolean;
  /** The columns to show in red, where a rack would be. */
  clash?: { x: number; z: number }[];
  plan: boolean;
  onPlan: (plan: boolean) => void;
  zone?: string | null;
  /** Given when the areas are being worked on: a click in 3D picks one. */
  onZone?: (id: string) => void;
  onMoveZone?: (zone: Zone) => void;
  design?: Design;
  underlay?: Underlay | null;
  /** Given on the step where the building is chosen on the page. */
  reading?: PlanReadingState;
  measure?: Measure;
  planLayer?: (svg: RefObject<SVGSVGElement | null>) => ReactNode;
}) {
  const [view, setView] = useState<SceneView>("Overview"),
    [reset, setReset] = useState(0),
    // A page without a place is shown alone, never under a building it has nothing to do with.
    underlay = page?.placed === false || page?.shown === false ? undefined : page,
    walking = view === "Inside" || view === "Aisle";
  // The areas are placed from above: that is where they are seen together.
  useEffect(() => { if (onZone) setView("Overview"); }, [!!onZone]);
  useEffect(() => { if (!racks) setView((v) => (v === "Aisle" ? "Inside" : v)); }, [racks]);
  const picture = () => {
    const canvas = document.querySelector<HTMLCanvasElement>(".wl-scene canvas");
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `${name || "Warehouse"} - ${view}.png`;
    link.click();
  };
  return (
    <section className="study-visual">
      <div className="study-viewer">
        <div className="study-toolbar">
          <div>
            <button type="button" aria-pressed={plan} onClick={() => onPlan(true)}>Plan</button>
            <button type="button" aria-pressed={!plan} onClick={() => onPlan(false)}>3D</button>
          </div>
          {!plan && (
            <div>
              {VIEWS.filter((v) => racks || v !== "Aisle").map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setReset((n) => n + 1); }}>{v}</button>)}
              <Button variant="ghost" size="icon" aria-label="Reset camera" title="Reset camera" onClick={() => setReset((n) => n + 1)}><RotateCcw size={16} /></Button>
              <Button variant="ghost" size="icon" aria-label="Save a picture" title="Save a picture" onClick={picture}><Camera size={16} /></Button>
            </div>
          )}
        </div>
        <div className="study-canvas">
          {plan && page?.placed === false && reading
            ? <PlanSheet underlay={page} reading={reading} />
            : plan
            ? <WarehouseStudyView {...{ study, plan, reset, design, underlay, measure, planLayer }} view="Isometric" stage={racks ? "storage" : "building"} tracing motion={false} showPallets showClearances={false} margin={Math.max(study.building.width, study.building.length) / 20} />
            : (
              <div className="wl-scene">
                <Suspense fallback={<p className="wl-loading">Building the 3D view…</p>}>
                  <Scene {...{ study, racks, clash, view, reset, zone, onZone, onMoveZone, design, underlay }} doors={doors ?? USUAL_DOORS} />
                </Suspense>
                <p className="wl-hint">{walking ? "Drag to look around. Walk with the arrow keys, or click the floor to go there." : racks && design ? "Drag a row or an area to move it. Drag the floor to turn the view." : study.zones?.length ? "Drag an area to move it. Drag beside it to turn the view." : "Drag to turn, scroll to zoom, right-drag to move."}</p>
              </div>
            )}
        </div>
      </div>
    </section>
  );
}
