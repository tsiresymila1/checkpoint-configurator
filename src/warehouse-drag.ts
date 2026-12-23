import { useEffect, useRef } from "react";
import { moveTunnel, shiftWorld, snapEnd, snapMove, type Guide, type Pick } from "./warehouse-design";
import { rowBox, rowConflicts, rowSpec, type RackRow, type Study, type Tunnel } from "./warehouse-study";

export type BaySel = { rowId: string; z0: number; z1: number };
/** What the 2D and 3D views need to edit the layout: the selection, and how an edit is reported (with the rows before it, for undo). */
export type Design = {
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onRows: (rows: RackRow[], before?: RackRow[]) => void;
  tunnelId: string | null;
  onTunnel: (id: string | null) => void;
  onTunnels: (tunnels: Tunnel[], before?: Tunnel[]) => void;
  bay: BaySel | null;
  onBay: (bay: BaySel | null) => void;
  /** The frame picked at an end of the bay (0 start, 1 end). */
  foot: 0 | 1 | null;
  onFoot: (side: 0 | 1 | null) => void;
  /** A frame foot dragged to a height (feet): its posts start above it. */
  onFootHeight: (side: 0 | 1, clear: number) => void;
  /** Several picks together (Ctrl-click), and the call that adds or takes one off; null empties them. */
  multi: Pick[];
  onMulti: (pick: Pick | null) => void;
  /** The level picked in the bay, and a beam of it dragged to another height. */
  shelf: number | null;
  onShelf: (level: number) => void;
  /** One pallet position picked on a level. */
  cell: number | null;
  onCell: (level: number, cell: number) => void;
  onShelfHeight: (level: number, at: number) => void;
  /** Protectors dropped on a row. */
  onGuard: (rowId: string) => void;
  /** The block being placed: its zone and the rows it would add. Undefined: no block tool. */
  block?: { rect: Rect | null; preview: RackRow[]; onRect: (rect: Rect) => void };
  /** The tape: two points on the 2D plan and the distance between them. Undefined: not measuring. */
  tape?: Measure;
  /** Rows draw themselves to walls, neighbours, aisles and columns (default on); and what the selection is lined up with. */
  snap?: boolean;
  /** Ortho (F8): a move keeps to the axis the pointer has travelled most along, as in AutoCAD. */
  ortho?: boolean;
  guides?: Guide[];
  /** A move that cannot be kept says why. */
  onRefused: (reason: string) => void;
  /** A tool in hand: its preview follows the pointer and a click puts it there. */
  place?: { preview: { rect?: Rect & { y0?: number; y1?: number }; ok: boolean } | null; onMove: (p: (Point & { y?: number }) | null) => void; onPoint: (p: Point & { y?: number }) => void };
  /** Right click on a row, a bay node or a tunnel. */
  onMenu: (menu: Menu) => void;
};
/** Where the context menu opens (screen pixels) and what it is about. */
export type Menu = { x: number; y: number; rowId?: string; tunnelId?: string; bay?: BaySel };
type Point = { x: number; z: number };
/** The data type of a protector dragged from the panel onto a row. */
export const GUARD_DRAG = "application/x-row-guard";
/** The two points of the plan scale being picked on the 2D plan. */
export type Measure = { points: Point[]; onPoint: (p: Point) => void };
export type Rect = { x0: number; z0: number; x1: number; z1: number };
type Drag =
  | { type: "row"; kind: "move" | "start" | "end"; id: string; ids: string[]; before: RackRow[]; dx: number; dz: number }
  | { type: "tunnel"; id: string; before: Tunnel[]; dx: number; dz: number };
type Grab = { shiftKey: boolean; nativeEvent: MouseEvent };
type Click = { nativeEvent: MouseEvent; preventDefault?: () => void; stopPropagation: () => void };

/** Ortho: of the two distances travelled from where the row was, only the larger one is kept. */
const along = (ortho: boolean | undefined, base: { x0: number; z0: number }, x: number, z: number): [number, number] =>
  !ortho ? [x, z] : Math.abs(x - base.x0) >= Math.abs(z - base.z0) ? [x, base.z0] : [base.x0, z];

/** A press that travels less than this (pixels) is a click: nothing moves. */
const SLACK = 4;

/** The gestures of the design mode, the same in the 2D plan and in 3D: move a row or a tunnel, drag the end of a row.
 *  `toPoint` turns a pointer into a place on the floor (feet); `grab` tells the view that a drag is on. */
export function useRowDrag(study: Study, design: Design, toPoint: (e: PointerEvent) => Point | null, grab: (on: boolean) => void) {
  const drag = useRef<Drag | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const latest = useRef({ study, design, toPoint, grab });
  latest.current = { study, design, toPoint, grab };

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const d = drag.current,
        { study: s, design: ds, toPoint: at } = latest.current,
        p = d && at(event);
      if (!d || !p) return;
      if (press.current) {
        if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) < SLACK) return;
        press.current = null;
      }
      if (d.type === "tunnel") {
        const base = d.before.find((t) => t.id === d.id);
        if (base) ds.onTunnels(d.before.map((t) => (t.id === d.id ? moveTunnel(s, base, p.x - d.dx, p.z - d.dz) : t)));
        return;
      }
      const base = d.before.find((r) => r.id === d.id);
      if (!base) return;
      // Snap against the rows that stay; the others of the selection follow by the same shift.
      const rest = { ...s, rows: d.before.filter((r) => r.id === d.id || !d.ids.includes(r.id)) },
        was = rowBox(base, rowSpec(s, base.productId).width),
        next = d.kind === "move" ? snapMove(rest, base, ...along(ds.ortho, was, p.x - d.dx, p.z - d.dz), ds.snap !== false) : snapEnd(rest, base, d.kind, base.turned ? p.x : p.z, ds.snap !== false),
        now = rowBox(next, rowSpec(s, next.productId).width),
        shiftX = now.x0 - was.x0,
        shiftZ = now.z0 - was.z0;
      ds.onRows(
        d.before.map((r) =>
          r.id === d.id
            ? next
            : d.kind === "move" && d.ids.includes(r.id)
              ? shiftWorld(r, shiftX, shiftZ)
              : r,
        ),
      );
    };
    const up = () => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      const { study: s, design: ds, grab: g } = latest.current;
      g(false);
      if (d.type === "tunnel") {
        if (JSON.stringify(d.before) !== JSON.stringify(s.tunnels)) ds.onTunnels(s.tunnels ?? [], d.before);
        return;
      }
      // A drop that overlaps another row or leaves the floor goes back where it was.
      const bad = rowConflicts(s);
      const refused = d.ids.find((id) => bad.has(id));
      if (refused) {
        ds.onRows(d.before);
        ds.onRefused(`Not moved. ${bad.get(refused)}`);
      } else if (JSON.stringify(d.before) !== JSON.stringify(s.rows)) ds.onRows(s.rows ?? [], d.before);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      latest.current.grab(false);
    };
  }, []);

  return {
    dragging: () => !!drag.current,
    menu(e: Click, about: Omit<Menu, "x" | "y">) {
      e.stopPropagation();
      e.nativeEvent.preventDefault();
      const { design: ds } = latest.current;
      if (about.rowId && !ds.selectedIds.includes(about.rowId)) ds.onSelect([about.rowId]);
      ds.onBay(about.bay ?? null);
      ds.onTunnel(about.tunnelId ?? null);
      if (about.tunnelId) ds.onSelect([]);
      ds.onMenu({ x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, ...about });
    },
    /** `direct`: the press that selects also drags (the 2D plan, where nothing else is dragged from a row). */
    row(kind: "move" | "start" | "end", row: RackRow, e: Grab, direct = false) {
      // Only the main button drags; the right one opens the menu.
      if (e.nativeEvent.button !== 0) return;
      const { design: ds, study: s } = latest.current;
      ds.onTunnel(null);
      ds.onBay(null);
      // Shift adds a row to the selection or takes it off, without dragging.
      if (e.shiftKey) {
        ds.onSelect(ds.selectedIds.includes(row.id) ? ds.selectedIds.filter((id) => id !== row.id) : [...ds.selectedIds, row.id]);
        return;
      }
      const picked = ds.selectedIds.includes(row.id) && ds.bay?.rowId !== row.id;
      if (kind === "move" && !picked && !direct) return ds.onSelect([row.id]);
      const ids = kind === "move" && picked ? ds.selectedIds : [row.id];
      ds.onSelect(ids);
      const p = latest.current.toPoint(e.nativeEvent as PointerEvent);
      press.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
      const at = rowBox(row, rowSpec(s, row.productId).width);
      drag.current = { type: "row", kind, id: row.id, ids, before: s.rows ?? [], dx: p ? p.x - at.x0 : 0, dz: p ? p.z - at.z0 : 0 };
      latest.current.grab(true);
    },
    tunnel(t: Tunnel, e: Grab) {
      if (e.nativeEvent.button !== 0) return;
      const { design: ds, study: s } = latest.current;
      const picked = ds.tunnelId === t.id;
      ds.onSelect([]);
      ds.onBay(null);
      ds.onTunnel(t.id);
      if (!picked) return;
      const p = latest.current.toPoint(e.nativeEvent as PointerEvent);
      press.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
      drag.current = { type: "tunnel", id: t.id, before: s.tunnels ?? [], dx: p ? p.x - t.x : 0, dz: p ? p.z - t.z : 0 };
      latest.current.grab(true);
    },
    bay(sel: BaySel) {
      const { design: ds } = latest.current;
      ds.onTunnel(null);
      ds.onBay(sel);
    },
  };
}
