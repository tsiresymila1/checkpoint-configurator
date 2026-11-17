import { useRef, type ReactNode } from "react";
import {
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  Crosshair,
  List,
  Route as RouteIcon,
  X,
} from "lucide-react";

export type Tool = "nearby" | "route" | "visits";
export type Panel = "records" | Tool;

const ITEMS: { id: Panel; label: string; icon: ReactNode }[] = [
  { id: "records", label: "Records", icon: <List size={16} /> },
  { id: "nearby", label: "Nearby", icon: <Crosshair size={16} /> },
  { id: "route", label: "Route", icon: <RouteIcon size={16} /> },
  { id: "visits", label: "Visits", icon: <CalendarCheck size={16} /> },
];

/** The buttons that open the panels over the map: a bar under the map on a phone, a strip on the map otherwise. */
export function Dock({
  panel,
  routeCount,
  onChoose,
}: {
  panel: Panel | null;
  routeCount: number;
  onChoose: (next: Panel | null) => void;
}) {
  return (
    <nav className="geoview-dock" aria-label="GeoView panels">
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={panel === item.id}
          onClick={() => onChoose(panel === item.id ? null : item.id)}
        >
          {item.icon}
          <span>{item.label}</span>
          {item.id === "route" && routeCount > 0 && <b>{routeCount}</b>}
        </button>
      ))}
    </nav>
  );
}

const SWIPE = 40;

/** Title bar of a panel: close it, and (on a phone) make the sheet taller or shorter, with the buttons or by
 * dragging the bar up or down. */
export function PanelHead({
  title,
  tall,
  onTall,
  onClose,
  onSwipe,
}: {
  title: string;
  tall: boolean;
  onTall: () => void;
  onClose: () => void;
  onSwipe: (direction: "up" | "down") => void;
}) {
  const from = useRef<number | null>(null);
  return (
    <div
      className="geoview-panel-head"
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        from.current = event.clientY;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={(event) => {
        if (from.current === null) return;
        const moved = event.clientY - from.current;
        from.current = null;
        if (moved <= -SWIPE) onSwipe("up");
        else if (moved >= SWIPE) onSwipe("down");
      }}
      onPointerCancel={() => {
        from.current = null;
      }}
    >
      <strong>{title}</strong>
      <button
        type="button"
        className="geoview-panel-tall"
        aria-label={tall ? "Make the panel smaller" : "Make the panel taller"}
        onClick={onTall}
      >
        {tall ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
      </button>
      <button type="button" aria-label={`Close ${title}`} onClick={onClose}>
        <X size={17} />
      </button>
    </div>
  );
}

export type PanelHeadRender = (title: string) => ReactNode;
