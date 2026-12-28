import { useState, type ReactNode, type RefObject } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import WarehouseStudyView, { type View } from "@/WarehouseStudyView";
import type { Study } from "@/warehouse-study";
import type { Design, Measure } from "@/warehouse-drag";
import type { Underlay } from "@/warehouse-underlay";

const VIEWS: View[] = ["Isometric", "Top", "Front", "Side"];

/** The plan or the 3D view of the study, beside the questions. */
export default function Viewer({ study, racks, plan, onPlan, design, underlay, measure, planLayer }: {
  study: Study;
  /** Whether the racking is shown: not before the products are known. */
  racks: boolean;
  plan: boolean;
  onPlan: (plan: boolean) => void;
  design?: Design;
  underlay?: Underlay | null;
  measure?: Measure;
  planLayer?: (svg: RefObject<SVGSVGElement | null>) => ReactNode;
}) {
  const [view, setView] = useState<View>("Isometric"),
    [reset, setReset] = useState(0);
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
              {VIEWS.map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setReset((n) => n + 1); }}>{v}</button>)}
              <Button variant="ghost" size="icon" aria-label="Reset camera" onClick={() => setReset((n) => n + 1)}><RotateCcw size={16} /></Button>
            </div>
          )}
        </div>
        <div className="study-canvas">
          <WarehouseStudyView {...{ study, plan, view, reset, design, underlay, measure, planLayer }} stage={racks ? "storage" : "building"} tracing motion={false} showPallets showClearances={!racks} />
        </div>
      </div>
    </section>
  );
}
