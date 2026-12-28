import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Copy, Plus, Trash2, Undo2, Redo2, MoveHorizontal, RotateCw, Grid3x3, BoxSelect, SquareX, ArrowDownToLine, Route, CircleX, RefreshCcw, Ruler, SquarePlus, Rows3, Shield, Magnet, Columns2, Axis3d } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import StudyNumber, { UnitSwitch, useLengthUnit } from "./StudyNumber";
import { layout, bayShelves, decked, levelLimit, product, rotateTunnel, levelPitch, rowConflicts, rowName, rowSpec, trucks, tunnelRect, type Bay, type BayEdit, type RackRow, type Shelf, type Study, type Tunnel } from "./warehouse-study";
import { addRow, addTunnel, autoRows, autoSpan, bayTunnel, blockRows, duplicateRows, detach, removeLevel, setFrameFoot, applyProduct, deletePicks, samePick, type Pick, editBay, editCell, editShelf, placeAt, type PlaceKind, moveRows, overBays, removeBay, scopeIds, setSideGap, sideGaps, spanLimits, withRows, type BlockSpec, type Scope, shiftRow, snapGuides, straddleColumn, copyRowsBy, mirrorRows, turnRows, polarRows } from "./warehouse-design";
import type { BaySel, Menu, Rect } from "./warehouse-drag";
import { Accessories, BlockTool, PlanImport, usePlanMeasure, type PlanHost } from "./WarehouseExtras";
import type { useUnderlay } from "./warehouse-underlay";
import { productColors } from "./warehouse-preview";
import WarehouseRowElevation from "./WarehouseRowElevation";

const fmt = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });

/** Tunnels are kept in feet and shown in inches. */
const inches = (feet: number) => Math.round(feet * 1200) / 100;

const money = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

/** The state of the design mode: the rows, the selection, the history and every edit made on them.
 *  `basic` leaves out the keys of the drawing aids (snap, ortho), which Warehouse Wizard Lite does not show. */
export function useRowDesign(study: Study, setStudy: Dispatch<SetStateAction<Study>>, active: boolean, rate = 0, basic = false) {
  type Snap = { rows: RackRow[]; tunnels: Tunnel[] };
  const [selected, setSelected] = useState<string[]>([]),
    [tunnelId, setTunnelId] = useState<string | null>(null),
    [bay, setBayOnly] = useState<BaySel | null>(null),
    [shelf, setLevel] = useState<number | null>(null),
    [cell, setCell] = useState<number | null>(null),
    [multi, setMulti] = useState<Pick[]>([]),
    [foot, setFoot] = useState<0 | 1 | null>(null),
    [menu, setMenu] = useState<Menu | null>(null),
    [prices, setPrices] = useState(true),
    [past, setPast] = useState<Snap[]>([]),
    [future, setFuture] = useState<Snap[]>([]),
    [note, setNote] = useState(""),
    [copies, setCopies] = useState(1),
    [block, setBlock] = useState<{ rect: Rect | null; spec: BlockSpec } | null>(null),
    [tape, setTape] = useState<{ points: { x: number; z: number }[] } | null>(null),
    [place, setPlace] = useState<{ kind: PlaceKind; productId: string } | null>(null),
    [at, setAt] = useState<{ x: number; z: number; y?: number } | null>(null),
    [scope, setScope] = useState<Scope>("selected"),
    [snapOn, setSnapOn] = useState(true),
    [orthoOn, setOrthoOn] = useState(false);
  const ruler = usePlanMeasure(),
    { measure, setMeasure, askView } = ruler;
  const rows = study.rows ?? [];
  const setShelf = (level: number | null) => { setLevel(level); setCell(null); };
  const pickCell = (level: number, index: number) => { setLevel(level); setCell(index); };
  // Another bay starts with no level picked.
  const setBay = (next: BaySel | null) => {
    if (!next) setMulti([]);
    setFoot(null);
    if (next?.rowId !== bay?.rowId || next?.z0 !== bay?.z0) setShelf(null);
    setBayOnly(next);
  };
  const picked_ = useRef({ level: null as number | null, pallet: null as number | null });
  picked_.current = { level: shelf, pallet: cell };
  const multiRef = useRef<Pick[]>([]);
  multiRef.current = multi;
  const live = useRef({ study, selected, past, future, copies, tunnelId, bay, tool: false });
  live.current = { study, selected, past, future, copies, tunnelId, bay, tool: !!block || !!measure || !!tape || !!place };
  const preview = useMemo(() => (block?.rect && study.rows ? blockRows(study, block.rect, block.spec) : []), [block, study]);

  // The rows are drawn from the demand when the design opens, and again when the building, system or truck changes.
  useEffect(() => {
    if (!active) return;
    const ready = withRows(study);
    if (ready === study) return;
    if (!study.rows || study.rowsKey !== ready.rowsKey) {
      setPast([]);
      setFuture([]);
      setSelected([]);
      setTunnelId(null);
      setBay(null);
    }
    setStudy(!study.rows || study.rowsKey !== ready.rowsKey ? { ...ready, tunnels: undefined } : ready);
  }, [active, study, setStudy]);

  const ids = new Set(rows.map((r) => r.id));
  const picked = selected.filter((id) => ids.has(id));

  const snap = (s: Study): Snap => ({ rows: s.rows ?? [], tunnels: s.tunnels ?? [] });
  function setRows(next: RackRow[], before?: RackRow[]) {
    setStudy((s) => ({ ...s, rows: next }));
    if (before) {
      setPast((p) => [...p.slice(-49), { rows: before, tunnels: live.current.study.tunnels ?? [] }]);
      setFuture([]);
    }
    setNote("");
  }
  function setTunnels(next: Tunnel[], before?: Tunnel[]) {
    setStudy((s) => ({ ...s, tunnels: next }));
    if (before) {
      setPast((p) => [...p.slice(-49), { rows: live.current.study.rows ?? [], tunnels: before }]);
      setFuture([]);
    }
    setNote("");
  }
  const undo = () => {
    const { past: p, study: s } = live.current,
      last = p[p.length - 1];
    if (!last || !s.rows) return;
    setFuture((f) => [snap(s), ...f]);
    setPast(p.slice(0, -1));
    setStudy((x) => ({ ...x, rows: last.rows, tunnels: last.tunnels }));
    setBay(null);
  };
  const redo = () => {
    const { future: f, study: s } = live.current,
      next = f[0];
    if (!next || !s.rows) return;
    setPast((p) => [...p, snap(s)]);
    setFuture(f.slice(1));
    setStudy((x) => ({ ...x, rows: next.rows, tunnels: next.tunnels }));
    setBay(null);
  };
  const removeSelectedBay = () => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    setRows(s.rows.map((r) => (r.id === b.rowId ? removeBay(r, b.z0, b.z1) : r)), s.rows);
    setBay(null);
  };
  const changeBay = (change: Omit<BayEdit, "z">) => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    const next = editBay(s, b.rowId, b.z0, change);
    if (!next) return setNote("This bay width does not fit here.");
    setRows(next, s.rows);
    const made = layout({ ...s, rows: next }, true).bays.find((x) => x.row === next.findIndex((r) => r.id === b.rowId) + 1 && Math.abs(x.z - b.z0) < 0.01);
    if (made) setBay({ rowId: b.rowId, z0: made.z, z1: made.z + made.depth });
  };
  const detachPart = (what: "bay" | "group") => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    const made = detach(s, b.rowId, b.z0, what);
    if (!made) return setNote(`This ${what} is already a row of its own: drag it.`);
    setRows(made.rows, s.rows);
    setSelected([made.id]);
    setBay(null);
    setNote(`The ${what} is on its own: drag it to move it. Ctrl+Z joins it back.`);
  };
  const changeShelf = (level: number, change: Shelf) => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    const next = editShelf(s, b.rowId, b.z0, level, change);
    if (!next) return;
    setRows(next, s.rows);
    setLevel(level);
  };
  /** Ctrl-click: a pallet, a level or a bay joins the picks, or leaves them. */
  const togglePick = (pick: Pick | null) => {
    if (!pick) return setMulti([]);
    const { bay: b } = live.current,
      now = picked_.current,
      base = multi.length ? multi : b ? [{ rowId: b.rowId, z0: b.z0, level: now.level, cell: now.pallet }] : [];
    setMulti(base.some((x) => samePick(x, pick)) ? base.filter((x) => !samePick(x, pick)) : [...base, pick]);
    setBayOnly({ rowId: pick.rowId, z0: pick.z0, z1: pick.z0 });
    setLevel(pick.level);
    setCell(pick.cell);
  };
  const applyToPicks = (productId: string) => {
    const s = live.current.study;
    const next = s.rows && applyProduct(s, multi, productId);
    if (next && s.rows) setRows(next, s.rows);
  };
  const deleteMulti = () => {
    const s = live.current.study;
    const next = s.rows && deletePicks(s, multi);
    if (next && s.rows) setRows(next, s.rows);
    setMulti([]);
    setBayOnly(null);
    setLevel(null);
    setCell(null);
  };
  /** The feet of the frame at the start (0) or the end (1) of the picked bay. */
  const changeFoot = (sides: 0 | 1 | (0 | 1)[], clear: number) => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    // Both ends in one edit: the second starts from the result of the first.
    let rows: RackRow[] | null = s.rows;
    for (const side of Array.isArray(sides) ? sides : [sides]) rows = rows && setFrameFoot({ ...s, rows }, b.rowId, side === 0 ? b.z0 : b.z1, clear);
    if (rows) setRows(rows, s.rows);
    setFoot(Array.isArray(sides) ? null : sides);
  };
  const changeCell = (level: number, index: number, productId: string) => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    const next = editCell(s, b.rowId, b.z0, level, index, productId);
    if (next) setRows(next, s.rows);
  };
  const newTunnel = () => {
    const { study: s, selected: sel, bay: b } = live.current;
    // With a bay picked, the tunnel goes through that bay only.
    if (b) return tunnelBay();
    const t = addTunnel(s, sel);
    setTunnels([...(s.tunnels ?? []), t], s.tunnels ?? []);
    setSelected([]);
    setBay(null);
    setTunnelId(t.id);
  };
  /** The picked bay becomes a tunnel, through the selected rows. */
  const tunnelBay = () => {
    const { study: s, bay: b, selected: sel } = live.current;
    if (!b) return;
    const t = bayTunnel(s, sel.includes(b.rowId) ? sel : [b.rowId], b);
    if (!t) return;
    setTunnels([...(s.tunnels ?? []), t], s.tunnels ?? []);
    setBay(null);
    setTunnelId(t.id);
    setSelected([]);
  };
  const editTunnel = (change: Partial<Tunnel> | "rotate") => {
    const { study: s, tunnelId: id } = live.current;
    if (!id) return;
    setTunnels((s.tunnels ?? []).map((t) => (t.id === id ? (change === "rotate" ? rotateTunnel(t) : { ...t, ...change }) : t)), s.tunnels ?? []);
  };
  const removeTunnel = () => {
    const { study: s, tunnelId: id } = live.current;
    if (!id) return;
    setTunnels((s.tunnels ?? []).filter((t) => t.id !== id), s.tunnels ?? []);
    setTunnelId(null);
  };
  const dropLevel = (level: number) => {
    const { study: s, bay: b } = live.current;
    if (!b || !s.rows) return;
    const next = removeLevel(s, b.rowId, b.z0, level);
    if (!next) return setNote("A bay keeps at least one level: delete the bay instead.");
    setRows(next, s.rows);
    setShelf(null);
  };
  const deletePicked = () => {
    if (multi.length > 1) return deleteMulti();
    const { level, pallet } = picked_.current;
    if (level === null) return removeSelectedBay();
    if (pallet !== null) return changeCell(level, pallet, "");
    dropLevel(level);
  };
  const remove = (which?: string[]) => {
    // From the toolbar or the keyboard, with a bay picked, only what is picked goes.
    if (!which && live.current.bay) return deletePicked();
    which = which ?? live.current.selected;
    const s = live.current.study;
    if (!s.rows || !which.length) return;
    setRows(s.rows.filter((r) => !which.includes(r.id)), s.rows);
    setSelected([]);
  };
  const duplicate = (which = live.current.selected, count = live.current.copies) => {
    const s = live.current.study;
    if (!s.rows || !which.length) return;
    const result = duplicateRows(s, which, count);
    if (!result) return setNote("There is no free floor large enough for a copy. Delete or shorten a row first.");
    setRows(result.rows, s.rows);
    setSelected(result.added.slice(-which.length));
  };
  const add = (productId: string) => {
    const s = live.current.study,
      next = addRow(s, productId);
    if (!next || !s.rows) return setNote("There is no room for another row.");
    setRows(next, s.rows);
    setSelected([next[next.length - 1].id]);
  };
  const edit = (change: Partial<RackRow>, which = live.current.selected) => {
    const s = live.current.study;
    if (s.rows) setRows(s.rows.map((r) => (which.includes(r.id) ? overBays(r, change) : r)), s.rows);
  };
  const span = () => {
    const s = live.current.study;
    if (s.rows) setRows(autoSpan(s.rows, s), s.rows);
  };
  const hold = (kind: PlaceKind, productId?: string) => {
    setBlock(null);
    setMeasure(null);
    setTape(null);
    setSelected([]);
    setBay(null);
    setTunnelId(null);
    setAt(null);
    setNote("");
    setPlace((now) => (now?.kind === kind && (!productId || now.productId === productId) ? null : { kind, productId: productId ?? now?.productId ?? live.current.study.products[0].id }));
  };
  const productHeld = study.products.find((p) => p.id === place?.productId)?.id ?? study.products[0].id;
  const ghost = useMemo(() => (place && at && study.rows ? placeAt(study, place.kind, productHeld, at) : null), [place, at, study, productHeld]);
  const drop = (p: { x: number; z: number; y?: number }) => {
    const s = live.current.study;
    if (!place || !s.rows) return;
    const made = placeAt(s, place.kind, productHeld, p);
    if (!made.ok) return setNote(made.why ?? "It cannot stand there.");
    if (made.rows) setRows(made.rows, s.rows);
    if (made.tunnels) setTunnels(made.tunnels, s.tunnels ?? []);
  };
  const toggleTape = () => {
    setPlace(null);
    setBlock(null);
    setMeasure(null);
    setTape((t) => (t ? null : { points: [] }));
    if (!tape) askView();
  };
  const startBlock = () => {
    const s = live.current.study;
    setPlace(null);
    setTape(null);
    setMeasure(null);
    setBlock({ rect: null, spec: { productId: s.products[0].id, aisle: trucks.find((t) => t.id === s.truck)?.aisle ?? 9, paired: s.system === "Single Selective", count: 0 } });
    setSelected([]);
    askView();
  };
  const placeBlock = () => {
    const s = live.current.study;
    if (!s.rows || !preview.length) return;
    setRows([...s.rows, ...preview], s.rows);
    setSelected(preview.map((r) => r.id));
    setBlock(null);
  };
  const startMeasure = (next: typeof measure) => {
    setTape(null);
    setMeasure(next);
    if (next) {
      setBlock(null);
      askView();
    }
  };
  const moveSide = (row: RackRow, side: "left" | "right", gap: number) => {
    const s = live.current.study,
      moved = setSideGap(s, row, side, gap);
    if (!s.rows) return;
    if (!moved) return setNote("The row cannot stand at that distance: it would overlap another row or leave the floor.");
    setRows(s.rows.map((r) => (r.id === row.id ? moved : r)), s.rows);
  };
  /** The selected rows moved by a typed distance, towards one of the walls. */
  const moveBy = (dx: number, dz: number) => {
    const { study: s, selected: sel } = live.current;
    if (!s.rows) return;
    const moved = moveRows(s, sel, dx, dz);
    if (!moved) return setNote("Not enough room to move that far: it would overlap another row or leave the floor.");
    setRows(moved, s.rows);
  };
  /** The selected rows copied by typed distances, across and along the building. */
  const copyBy = (dx: number, dz: number) => {
    const { study: s, selected: sel } = live.current;
    if (!s.rows) return;
    const made = copyRowsBy(s, sel, dx, dz);
    if (!made) return setNote("No copy there: it would overlap a row or leave the floor.");
    setRows(made.rows, s.rows);
    setSelected(made.added);
  };
  /** The selected rows mirrored, left to right or front to back. */
  const mirror = (axis: "x" | "z", about: "selection" | "building", keep: boolean) => {
    const { study: s, selected: sel } = live.current;
    if (!s.rows) return;
    const done = mirrorRows(s, sel, axis, about, keep);
    if ("why" in done) return setNote(done.why);
    setRows(done.rows, s.rows);
    setSelected(done.ids);
    setNote(keep ? "Mirrored copies made." : "Mirrored.");
  };
  /** The selected rows turned a quarter round: along the building, across it, and back. */
  const turn = () => {
    const { study: s, selected: sel } = live.current;
    if (!s.rows) return;
    const done = turnRows(s, sel);
    if ("why" in done) return setNote(done.why);
    setRows(done.rows, s.rows);
    setNote("Turned a quarter round. Press R again to turn back.");
  };
  /** Copies of the selected rows turned round a centre, 90° apart. */
  const polar = (about: "selection" | "building", copies: number) => {
    const { study: s, selected: sel } = live.current;
    if (!s.rows) return;
    const done = polarRows(s, sel, about, copies);
    if ("why" in done) return setNote(done.why);
    setRows(done.rows, s.rows);
    setSelected(done.ids);
    setNote(`${done.ids.length} copies made round the ${about === "building" ? "middle of the building" : "middle of the selection"}.`);
  };
  /** Two neighbouring rows set apart so that a column stands between them. */
  const straddle = () => {
    const { study: s, selected: sel } = live.current;
    if (!s.rows) return;
    const next = straddleColumn(s, sel);
    if (!next) return setNote("Select two rows side by side, with room for a column between them.");
    setRows(next, s.rows);
    setNote("The column now stands between the two rows.");
  };
  const toggleSnap = () => setSnapOn((on) => { setNote(on ? "Snap is off: rows go exactly where you drop them." : "Snap is on: rows draw themselves to walls, neighbours, aisles and columns."); return !on; });
  const toggleOrtho = () => setOrthoOn((on) => { setNote(on ? "Ortho is off: a row moves any way." : "Ortho is on: a row moves along one axis only (F8)."); return !on; });
  /** The building read on a plan: its rows are drawn again, around the areas kept free. */
  const applyPlan = (building: Study["building"], zones: Tunnel[]) => {
    setStudy((s) => ({ ...withRows({ ...s, building, rows: undefined }), tunnels: zones }));
    setPast([]);
    setFuture([]);
    setSelected([]);
    setTunnelId(null);
    setBay(null);
  };
  const restart = () => {
    const s = live.current.study;
    setRows(autoRows({ ...s, rows: undefined }), s.rows);
    setSelected([]);
  };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]")) return;
      const { study: s, selected: sel, bay: pickedBay, tunnelId: pickedTunnel } = live.current,
        key = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey;
      if (key === "escape" && live.current.tool) return void (setBlock(null), setTape(null), setPlace(null));
      if (mod && key === "z") (e.preventDefault(), e.shiftKey ? redo() : undo());
      else if (mod && key === "y") (e.preventDefault(), redo());
      else if (mod && key === "a") (e.preventDefault(), setSelected((s.rows ?? []).map((r) => r.id)));
      else if (basic && (key === "f8" || (!mod && key === "s"))) return;
      else if (!mod && key === "s") (e.preventDefault(), toggleSnap());
      else if (key === "f8") (e.preventDefault(), toggleOrtho());
      else if (pickedBay && (key === "delete" || key === "backspace")) (e.preventDefault(), deletePicked());
      else if (pickedTunnel && (key === "delete" || key === "backspace")) (e.preventDefault(), removeTunnel());
      else if (pickedTunnel && key === "r") (e.preventDefault(), editTunnel("rotate"));
      else if (!mod && key === "r" && !pickedBay && !pickedTunnel && sel.length) (e.preventDefault(), turn());
      else if (key === "escape" && multiRef.current.length) setMulti([]);
      else if (key === "escape" && pickedBay && picked_.current.pallet !== null) setCell(null);
      else if (key === "escape" && pickedBay && picked_.current.level !== null) setShelf(null);
      else if (key === "escape" && (pickedBay || pickedTunnel)) (setBay(null), setTunnelId(null));
      else if (!sel.length) return;
      else if (mod && key === "d") (e.preventDefault(), duplicate());
      else if (key === "delete" || key === "backspace") (e.preventDefault(), remove());
      else if (key === "escape") setSelected([]);
      else if (key.startsWith("arrow") && s.rows) {
        e.preventDefault();
        const d = e.shiftKey ? 5 : 0.5,
          dx = key === "arrowleft" ? -d : key === "arrowright" ? d : 0,
          dz = key === "arrowup" ? -d : key === "arrowdown" ? d : 0,
          next = moveRows(s, sel, dx, dz);
        if (next) setRows(next, s.rows);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return {
    selected: picked, setSelected, past, future, note, setNote, copies, setCopies,
    rate, prices, setPrices, menu: active ? menu : null, setMenu,
    tunnelId, bay, detachPart, changeBay, shelf, setShelf, changeShelf, cell, pickCell, changeCell, deletePicked, dropLevel, multi, applyToPicks, deleteMulti, foot, setFoot, changeFoot, removeSelectedBay, newTunnel, tunnelBay, editTunnel, removeTunnel, setBay, setTunnelId,
    setRows, undo, redo, remove, duplicate, add, edit, span, restart,
    block, setBlock, preview, startBlock, placeBlock, scope, setScope, moveSide, moveBy, copyBy, mirror, turn, polar, viewAsked: ruler.asked,
    snap: snapOn, toggleSnap, ortho: orthoOn, toggleOrtho, straddle,
    planHost: { measure, askView, applyScale: ruler.applyScale, setMeasure: startMeasure, applyPlan, keepsZones: true } as PlanHost,
    measureLayer: active && measure ? { points: measure.points, onPoint: ruler.onPoint } : undefined,
    tape, toggleTape, place, hold, setPlaceProduct: (productId: string) => setPlace((now) => (now ? { ...now, productId } : now)), stopPlacing: () => setPlace(null), productHeld,
    view: {
      tape: active && tape ? { points: tape.points, onPoint: (p: { x: number; z: number }) => setTape((t) => (t && t.points.length < 2 ? { points: [...t.points, p] } : { points: [p] })) } : undefined,
      snap: snapOn,
      ortho: orthoOn,
      guides: useMemo(() => (active && snapOn ? snapGuides(study, picked) : []), [active, snapOn, study, picked]),
      onRefused: setNote,
      place: active && place ? { preview: ghost, onMove: setAt, onPoint: drop } : undefined,
      onGuard: (id: string) => edit({ guards: true }, selected.includes(id) ? picked : [id]),
      block: active && block ? { rect: block.rect, preview, onRect: (rect: Rect) => setBlock((t) => (t ? { ...t, rect } : t)) } : undefined,
      selectedIds: picked,
      onSelect: setSelected,
      onRows: setRows,
      tunnelId,
      onTunnel: setTunnelId,
      onTunnels: setTunnels,
      bay,
      onBay: setBay,
      shelf,
      onShelf: setShelf,
      cell,
      onCell: pickCell,
      multi,
      onMulti: togglePick,
      foot,
      onFoot: setFoot,
      onFootHeight: (side: 0 | 1, clear: number) => changeFoot(side, clear),
      onShelfHeight: (level: number, at: number) => changeShelf(level, { at }),
      onMenu: (next: Menu) => { setNote(""); setMenu(next); },
    },
  };
}
export type RowDesigner = ReturnType<typeof useRowDesign>;

const PLACE_HINTS: Record<PlaceKind, string> = {
  bay: "Click on the floor to place a bay.",
  row: "Click on the floor to place a rack row.",
  tunnel: "Click a rack bay to open a tunnel, or the floor to put one there.",
  guard: "Click a rack row to protect it.",
  product: "Click a level in 3D to put this product on it. On the 2D plan: the whole bay.",
  "deck-mesh": "Click a level in 3D for a wire mesh deck. On the 2D plan: the whole bay.",
  "deck-solid": "Click a level in 3D for a solid deck. On the 2D plan: the whole bay.",
  "deck-bars": "Click a level in 3D for pallet supports. On the 2D plan: the whole bay.",
  "deck-none": "Click a level in 3D to leave the beams only. On the 2D plan: the whole bay.",
  "level-add": "Click a bay to add one level.",
  "level-remove": "Click a bay to take its top level off.",
  "bay-remove": "Click a bay to take it out.",
};

/** The commands of the design mode, floating on the left of the view: an icon each, named by its tooltip. */
export function DesignToolbar({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const rows = study.rows ?? [],
    picked = d.selected.length,
    lead = rows.find((r) => r.id === d.selected[picked - 1]);
  const groups: [string, typeof Plus, () => void, boolean?, boolean?][][] = [
    [
      ["Auto span", MoveHorizontal, d.span],
      ["Measure a distance", Ruler, d.toggleTape, false, !!d.tape],
      ["Select all rows", BoxSelect, () => d.setSelected(rows.map((r) => r.id)), !rows.length],
      [d.snap ? "Snap is on (S)" : "Snap is off (S)", Magnet, d.toggleSnap, false, d.snap],
      [d.ortho ? "Ortho is on (F8)" : "Ortho is off (F8)", Axis3d, d.toggleOrtho, false, d.ortho],
      ["Column between two rows", Columns2, d.straddle, picked !== 2],
    ],
    [
      ["Duplicate (Ctrl+D)", Copy, () => d.duplicate(), !picked],
      ["Rotate rows 90° (R)", RotateCw, () => d.turn(), !picked],
      [d.bay ? (d.cell !== null ? "Delete this pallet (Del)" : d.shelf !== null ? "Delete this level (Del)" : "Delete this bay (Del)") : "Delete rows (Del)", Trash2, () => d.remove(), !picked],
      ["Undo (Ctrl+Z)", Undo2, d.undo, !d.past.length],
      ["Redo (Ctrl+Y)", Redo2, d.redo, !d.future.length],
    ],
    [
      ["Delete bay", SquareX, d.removeSelectedBay, !d.bay],
      ["Tunnel in this bay", ArrowDownToLine, d.tunnelBay, !d.bay],
      ["Rotate tunnel (R)", RotateCw, () => d.editTunnel("rotate"), !d.tunnelId],
      ["Delete tunnel", CircleX, d.removeTunnel, !d.tunnelId],
    ],
    [["Start again from demand", RefreshCcw, d.restart]],
  ];
  return (
    <TooltipProvider delayDuration={150}>
      <div className="study-tools" role="toolbar" aria-label="Design commands" aria-orientation="vertical">
        {groups.map((group, i) => (
          <div key={i}>
            {group.map(([name, Icon, run, off, pressed]) => (
              <Tooltip key={name}>
                {/* The span keeps the tooltip of a command that is not available yet. */}
                <TooltipTrigger asChild>
                  <span>
                    <button type="button" aria-label={name} aria-pressed={pressed} disabled={off} onClick={run}><Icon size={17} /></button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={6}>{name}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        ))}
      </div>
      {d.place ? (
        <div className="study-view-note study-placing" role="status">
          <span>
            {d.note || PLACE_HINTS[d.place.kind]}
          </span>
          {(d.place.kind === "bay" || d.place.kind === "row") &&
            study.products.map((p, i) => (
              <button key={p.id} type="button" aria-pressed={d.productHeld === p.id} onClick={() => d.setPlaceProduct(p.id)}>
                <i style={{ background: productColors[i % 4] }} />{p.name}
              </button>
            ))}
          <button type="button" onClick={d.stopPlacing}>Done (Esc)</button>
        </div>
      ) : (
        d.note && <p role="status" className="study-view-note">{d.note}</p>
      )}
    </TooltipProvider>
  );
}

/** The panel of the design mode: row tools, the selected rows, the products on the racking and the totals. */
export function DesignPanel({ designer: d, study, setStudy, plan }: { designer: RowDesigner; study: Study; setStudy: Dispatch<SetStateAction<Study>>; plan: ReturnType<typeof useUnderlay> }) {
  const result = useMemo(() => layout(study), [study]),
    rows = study.rows ?? [],
    conflicts = useMemo(() => rowConflicts(study), [study]),
    one = d.selected.length === 1 ? rows.find((r) => r.id === d.selected[0]) : undefined,
    mixed = d.selected.length > 1;
  const lead = rows.find((r) => r.id === d.selected[d.selected.length - 1]);
  const colorOf = (id: string) => productColors[Math.max(0, study.products.findIndex((p) => p.id === id)) % 4];
  const updateProduct = (id: string, values: Partial<Study["products"][number]>) =>
    setStudy((s) => ({ ...s, products: s.products.map((p) => (p.id === id ? { ...p, ...values } : p)) }));
  const stats = study.products.map((p, i) => {
    const mine = rows.filter((r) => r.productId === p.id),
      bays = result.bays.filter((b) => b.productId === p.id);
    return { p, i, rows: mine.length, positions: bays.reduce((n, b) => n + b.positions, 0), allocated: result.allocations[i]?.allocated ?? 0 };
  });
  return (
    <section className="study-design" aria-label="Design tools">
      <PlanImport plan={plan} host={d.planHost} study={study} setStudy={setStudy} />
      <TunnelCard designer={d} study={study} />
      <h3>Design the layout</h3>
      <p className="study-note">
        Click a rack to see its elevation, move it by a distance or change it. On the 2D plan, drag a row to move it, or drag a rectangle to select several (from the left: rows inside it; from the right: every row it touches); in 3D, double-click it first. S turns the snap on and off, F8 the ortho (a move keeps to one axis); the wheel zooms and the middle button pans. Drag the end handles to span. Ctrl+D copies, Delete removes,
        Ctrl+Z undoes, arrows nudge. Rows snap to the walls, to neighbours and an aisle away.
      </p>
      <StudyNumber label="Copies per Duplicate" value={d.copies} min={1} max={30} step={1} onChange={d.setCopies} />
      {d.note && <p role="status" className="study-note">{d.note}</p>}
      {d.block && <BlockTool designer={d} study={study} />}

      {d.selected.length === 0 && <p className="study-note">No row selected · {rows.length} rows in the layout.</p>}
      {d.bay && lead?.id === d.bay.rowId && (
        <div className="study-design-row study-bay-card">
          <label className="study-field">
            <span>Row name</span>
            <Input aria-label="Row name" placeholder={`Row ${rows.indexOf(lead) + 1}`} maxLength={40} value={lead.name ?? ""} onChange={(e) => d.edit({ name: e.target.value })} />
          </label>
          <MoveBy designer={d} />
          <BayControls designer={d} study={study} />
          {d.note && <p role="status" className="study-note">{d.note}</p>}
          <Button variant="outline" onClick={d.tunnelBay}><Plus size={14} /> Add tunnel here</Button>
          <Button variant="outline" onClick={() => d.detachPart("bay")}>Move this bay alone</Button>
          <Button variant="outline" onClick={() => d.detachPart("group")}>Move this group alone</Button>
          <Button variant="outline" onClick={() => d.setBay(null)}>Whole row settings</Button>
        </div>
      )}
      {lead && d.bay?.rowId !== lead.id && (
        <div className="study-design-row">
          <h4>{mixed ? `${d.selected.length} rows selected` : rowName(rows, rows.indexOf(lead))}</h4>
          <label className="study-field">
            <span>Product on {mixed ? "these rows" : "this racking"}</span>
            <Select
              aria-label="Product on the racking"
              value={mixed && d.selected.some((id) => rows.find((r) => r.id === id)?.productId !== lead.productId) ? "" : lead.productId}
              placeholder="Mixed"
              onValueChange={(productId) => d.edit({ productId })}
              options={study.products.map((p) => ({ value: p.id, label: p.name }))}
            />
          </label>
          <MoveBy designer={d} />
          {one && (
            <>
              <label className="study-field">
                <span>Row name</span>
                <Input aria-label="Row name" placeholder={`Row ${rows.indexOf(one) + 1}`} maxLength={40} value={one.name ?? ""} onChange={(e) => d.edit({ name: e.target.value })} />
              </label>
              <div className="study-fields">
                {(() => {
                  // Along the row is a distance from one wall, across it from the other: a turned row has them the other way round.
                  const alongMax = one.turned ? study.building.width : study.building.length;
                  const along = (wall: string, onWall: number) => (
                    <StudyNumber label={wall} unit="ft" value={Math.round(onWall * 100) / 100} min={0} max={alongMax} onChange={(z0) => {
                      // The row moves and keeps its length.
                      const by = Math.min(z0 - one.z0, alongMax - one.z1);
                      d.setRows(rows.map((r) => (r.id === one.id ? shiftRow(r, by) : r)), rows);
                    }} />
                  );
                  const across = (wall: string) => (
                    <StudyNumber label={wall} unit="ft" value={Math.round(one.x * 100) / 100} min={0} max={one.turned ? study.building.length : study.building.width} onChange={(x) => d.edit({ x })} />
                  );
                  return (
                    <>
                      {one.turned ? along("Distance from the left wall", one.z0) : across("Distance from the left wall")}
                      {one.turned ? across("Distance from the front wall") : along("Distance from the front wall", one.z0)}
                      <StudyNumber label="Length" unit="ft" value={Math.round((one.z1 - one.z0) * 100) / 100} min={rowSpec(study, one.productId).unit} max={alongMax} onChange={(len) => d.edit({ z1: one.z0 + len })} />
                    </>
                  );
                })()}
              </div>
              {(() => {
                const mine = result.bays.filter((b) => b.row === rows.indexOf(one) + 1),
                  levels = Math.max(0, ...mine.map((b) => b.levels));
                return (
                  <div className="study-fields">
                    <StudyNumber label="Rack levels" value={levels} min={1} max={Math.max(1, levelLimit(study, one.productId).max)} step={1} onChange={(v) => d.edit({ levels: v })} />
                    {rackOf(study, one.productId) ? <p className="study-note">{RACK_NOTE}</p> : (
                    <label className="study-field">
                      <span>Pallets per beam</span>
                      <Select aria-label="Pallets per beam" value={String(one.bay ?? 0)} onValueChange={(v) => d.edit({ bay: (Number(v) || undefined) as RackRow["bay"] })} options={[{ value: "0", label: "Automatic" }, { value: "1", label: "1 pallet" }, { value: "2", label: "2 pallets" }, { value: "3", label: "3 pallets" }]} />
                    </label>
                    )}
                    <LevelLimit study={study} productId={one.productId} />
                    <p className="study-note">Rack height: about {fmt(levels * levelPitch(study.products.find((p) => p.id === one.productId) ?? study.products[0], study.system))} ft</p>
                  </div>
                );
              })()}
              <SideGaps designer={d} study={study} row={one} />
              {(() => {
                const bays = result.bays.filter((b) => b.row === rows.indexOf(one) + 1);
                const positions = bays.reduce((n, b) => n + b.positions, 0);
                return <p className="study-note">{bays.length} bays · {fmt(positions)} positions · {bays[0]?.levels ?? 0} levels{d.prices ? ` · ${money(positions * d.rate)}` : ""}</p>;
              })()}
            </>
          )}
          {d.selected.map((id) => conflicts.get(id)).filter(Boolean).map((m) => <p key={m} role="alert" className="study-note study-bad">{m}</p>)}
        </div>
      )}

      <h4>Bays and tunnels</h4>
      <p className="study-note">
        {d.bay ? "Bay selected: Delete takes it out of the row." : "Click a pallet or a beam to pick it. Shift-click selects whole rows, which you can then drag."}
        {" "}A tunnel is a passage under the racking: the lower levels are left free, the levels above stay. Pick a bay by its yellow node, or add a tunnel and drag it. R rotates it.
      </p>
      <Accessories study={study} />

      <h4>Products on the racking</h4>
      <div className="study-design-products">
        {study.products.map((p) => (
          <details key={p.id} className="study-design-product">
            <summary>
              <i style={{ background: colorOf(p.id) }} />
              <span>{p.name}</span>
              <small>{stats.find((x) => x.p.id === p.id)?.rows ?? 0} rows</small>
            </summary>
            <Input aria-label="Product name" value={p.name} onChange={(e) => updateProduct(p.id, { name: e.target.value })} />
            <div className="study-fields">
              <StudyNumber label="Positions needed" value={p.demand} min={0} max={1000000} step={1} onChange={(demand) => updateProduct(p.id, { demand })} />
              <StudyNumber label="Pallet width" unit="in" value={p.palletWidth} min={10} max={120} onChange={(v) => updateProduct(p.id, { palletWidth: v, width: v })} />
              <StudyNumber label="Pallet length" unit="in" value={p.palletLength} min={10} max={120} onChange={(v) => updateProduct(p.id, { palletLength: v, length: v })} />
              <StudyNumber label="Loaded height" unit="in" value={p.height} min={6} max={200} onChange={(height) => updateProduct(p.id, { height })} />
            </div>
            <div className="study-design-actions">
              <Button variant="outline" disabled={!rows.some((r) => r.productId === p.id)} onClick={() => d.setSelected(rows.filter((r) => r.productId === p.id).map((r) => r.id))}>Select its rows</Button>
              <Button variant="outline" disabled={study.products.length < 2} onClick={() => {
                const rest = study.products.filter((x) => x.id !== p.id);
                d.setRows(rows.filter((r) => r.productId !== p.id), rows);
                setStudy((s) => ({ ...s, products: rest }));
                d.setSelected([]);
              }}><Trash2 size={14} /> Remove</Button>
            </div>
          </details>
        ))}
        <Button variant="outline" onClick={() => setStudy((s) => ({ ...s, products: [...s.products, { ...product(), name: `Product ${String.fromCharCode(65 + s.products.length)}` }] }))}>
          <Plus size={14} /> Add a product
        </Button>
      </div>

      <h4>Totals</h4>
      <label className="study-design-check"><input type="checkbox" checked={d.prices} onChange={(e) => d.setPrices(e.target.checked)} /> Show prices ({money(d.rate)} per position)</label>
      <table className="study-design-totals">
        <thead><tr><th>Product</th><th>Rows</th><th>Positions</th><th>Needed</th>{d.prices && <th>Price</th>}</tr></thead>
        <tbody>
          {stats.map(({ p, rows: n, positions }) => (
            <tr key={p.id}>
              <td><i style={{ background: colorOf(p.id) }} />{p.name}</td>
              <td>{n}</td>
              <td>{fmt(positions)}</td>
              <td className={positions < p.demand ? "study-bad" : ""}>{fmt(p.demand)}{positions < p.demand ? ` (${fmt(p.demand - positions)} missing)` : ""}</td>
              {d.prices && <td>{money(positions * d.rate)}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td>Total</td><td>{rows.length}</td><td>{fmt(result.capacity)}</td><td>{fmt(result.demand)}</td>{d.prices && <td>{money(result.capacity * d.rate)}</td>}</tr></tfoot>
      </table>
    </section>
  );
}

const DECKS = [["", "Pallet supports"], ["mesh", "Wire mesh deck"], ["solid", "Solid deck"], ["none", "Beams only"]] as const;

/** The card on the view: where the selection stands (row, bay, level, pallet), each step clickable, and what can be
 *  done there. */
export function BayCard({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const result = useMemo(() => layout(study, true), [study]),
    rows = study.rows ?? [],
    rowId = d.bay?.rowId ?? (d.selected.length === 1 ? d.selected[0] : undefined),
    index = rows.findIndex((r) => r.id === rowId),
    row = rows[index];
  if (d.multi.length > 1) {
    const count = (f: (p: Pick) => boolean) => d.multi.filter(f).length,
      parts = [[count((p) => p.cell !== null), "pallet"], [count((p) => p.cell === null && p.level !== null), "level"], [count((p) => p.level === null), "bay"]]
        .filter(([n]) => n)
        .map(([n, name]) => `${n} ${name}${n === 1 ? "" : "s"}`)
        .join(" · ");
    return (
      <div className="study-baycard" role="dialog" aria-label="Several things selected">
        <header>
          <strong>{d.multi.length} selected</strong>
          <button type="button" aria-label="Clear the selection" onClick={() => d.multi.length && d.setBay(null)}>✕</button>
        </header>
        <p className="study-note">{parts}. Ctrl-click adds or removes one.</p>
        <p>Put on all of them</p>
        <div className="study-shelf">
          {[...study.products.map((p, i) => ({ id: p.id, text: p.name, color: productColors[i % 4] })), { id: "", text: "Empty", color: "transparent" }].map((x) => (
            <button key={x.id} type="button" onClick={() => d.applyToPicks(x.id)}><i style={{ background: x.color }} />{x.text}</button>
          ))}
        </div>
        <button type="button" className="study-card-row danger" onClick={d.deleteMulti}>Delete the selection (Del)</button>
        <button type="button" className="study-card-row" onClick={() => d.setBay(null)}>Clear the selection (Esc)</button>
      </div>
    );
  }
  if (!row) return null;
  const mine = result.bays.filter((b) => b.row === index + 1),
    at = d.bay ? mine.findIndex((b) => Math.abs(b.z - d.bay!.z0) < 0.01) : -1,
    bay = mine[at];
  const steps: [string, (() => void) | undefined][] = [[rowName(rows, index), () => d.setBay(null)]];
  if (bay) steps.push([`Bay ${at + 1}`, () => d.setShelf(null)]);
  if (bay && d.shelf !== null) steps.push([d.shelf === 0 ? "Floor" : `Level ${d.shelf + 1}`, () => d.setShelf(d.shelf)]);
  if (bay && d.shelf !== null && d.cell !== null) steps.push([`Pallet ${d.cell + 1}`, undefined]);
  return (
    <div className="study-baycard" role="dialog" aria-label="What is selected">
      <header>
        <nav aria-label="Selection">
          {steps.map(([text, go], i) => (
            <button key={text} type="button" aria-current={i === steps.length - 1 ? "true" : undefined} onClick={go}>
              {text}
            </button>
          ))}
        </nav>
        <button type="button" aria-label="Close" onClick={() => { d.setBay(null); d.setSelected([]); }}>✕</button>
      </header>
      <WarehouseRowElevation study={study} name={rowName(rows, index)} bays={bay ? [bay] : mine} />
      {bay ? (
        <>
          <Shelves designer={d} study={study} bay={bay} />
          <div className="study-frames">
            <p>Frames: the posts at each end</p>
            {([0, 1] as const).map((side) => (
              <div key={side} className={d.foot === side ? "study-frame is-picked" : "study-frame"}>
                <StudyNumber label={side === 0 ? "Start frame: free under" : "End frame: free under"} unit="in" value={inches(bay.feet?.[side] ?? 0)} min={0} max={study.building.height * 12} step={0.5} onChange={(v) => d.changeFoot(side, v / 12)} />
              </div>
            ))}
            <div className="study-menu-row">
              <button type="button" onClick={() => d.changeFoot([0, 1], 100 / 12)}>Cut both feet (100 in)</button>
              <button type="button" onClick={() => d.changeFoot([0, 1], 0)}>Put them back</button>
            </div>
            <p className="study-note">0 means the frame stands on the floor. Free the floor level too, for a tunnel.</p>
          </div>
          {d.shelf !== null && d.cell !== null && (
            <button type="button" className="study-card-row danger" onClick={d.deletePicked}>Delete this pallet (Del)</button>
          )}
          {d.shelf !== null && (
            <button type="button" className="study-card-row danger" onClick={() => d.dropLevel(d.shelf!)}>Delete this level</button>
          )}
          <button type="button" className="study-card-row danger" onClick={d.removeSelectedBay}>Delete the whole bay</button>
          <button type="button" className="study-card-row" onClick={() => d.setBay(null)}>Select the whole row</button>
        </>
      ) : (
        <>
          <p>Whole row · {mine.length} bays</p>
          <p className="study-note">Drag it to move it, drag its ends to lengthen it. Click one of its pallets to go into a bay.</p>
          <p>Product of the row</p>
          <div className="study-shelf">
            {study.products.map((p, i) => (
              <button key={p.id} type="button" role="menuitemradio" aria-checked={row.productId === p.id} onClick={() => d.edit({ productId: p.id })}>
                <i style={{ background: productColors[i % 4] }} />{p.name}
              </button>
            ))}
          </div>
          <button type="button" className="study-card-row" onClick={() => d.duplicate()}>Duplicate the row</button>
          <button type="button" className="study-card-row danger" onClick={() => d.remove()}>Delete the row (Del)</button>
        </>
      )}
      {d.note && <p role="status" className="study-note">{d.note}</p>}
    </div>
  );
}

function Shelves({ designer: d, study, bay }: { designer: RowDesigner; study: Study; bay: Bay }) {
  const shelves = bayShelves(bay, study.products, study.system),
    level = d.shelf !== null && d.shelf < shelves.length ? d.shelf : null,
    picked = level === null ? null : shelves[level],
    name = (id: string) => study.products.find((p) => p.id === id)?.name ?? "";
  return (
    <>
      <div className="study-shelves">
        {shelves.map((x, i) => (
          <button key={i} type="button" aria-pressed={level === i} onClick={() => d.setShelf(level === i ? null : i)}>
            <i style={{ background: productColors[Math.max(0, study.products.findIndex((p) => p.id === x.productId)) % 4] }} />
            {i === 0 ? "Floor" : `Level ${i + 1}`} · {name(x.productId)}<span>{i === 0 ? "" : `${fmt(x.y * 12)} in`}</span>
          </button>
        )).reverse()}
      </div>
      {picked && level !== null && d.cell !== null && d.cell < bay.palletsAcross * bay.palletsDeep && (
        <div className="study-shelf">
          <p>{level === 0 ? "Floor" : `Level ${level + 1}`}, pallet {d.cell + 1} of {bay.palletsAcross * bay.palletsDeep}</p>
          {[...study.products.map((p, i) => ({ id: p.id, text: p.name, color: productColors[i % 4] })), { id: "", text: "Empty", color: "transparent" }].map((x) => (
            <button key={x.id} type="button" role="menuitemradio" aria-checked={(picked.cells?.[d.cell!] ?? picked.productId) === x.id} onClick={() => d.changeCell(level, d.cell!, x.id)}>
              <i style={{ background: x.color }} />{x.text}
            </button>
          ))}
          <button type="button" onClick={() => d.setShelf(level)}>Settings of the whole level</button>
        </div>
      )}
      {picked && level !== null && (d.cell === null || d.cell >= bay.palletsAcross * bay.palletsDeep) && (
        <div className="study-shelf">
          <p>{level === 0 ? "Floor" : `Level ${level + 1}`}: product</p>
          {study.products.map((p, i) => (
            <button key={p.id} type="button" role="menuitemradio" aria-checked={picked.productId === p.id} onClick={() => d.changeShelf(level, { productId: p.id, cells: undefined })}>
              <i style={{ background: productColors[i % 4] }} />{p.name}
            </button>
          ))}
          {level > 0 && (
            <>
              <StudyNumber label="Beam height" unit="in" value={Math.round(picked.y * 120) / 10} min={0} max={study.building.height * 12} step={0.1} onChange={(v) => d.changeShelf(level, { at: v / 12 })} />
              {decked(study.system) && (
                <>
                  <p>Deck</p>
                  {DECKS.map(([value, text]) => (
                    <button key={value} type="button" role="menuitemradio" aria-checked={(picked.deck ?? "") === value} onClick={() => d.changeShelf(level, { deck: value || undefined })}>{text}</button>
                  ))}
                </>
              )}
              <p className="study-note">A beam cannot go lower than the load under it. Drag the blue arrows in 3D to move it.</p>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** With a configured rack bay the beam has its length: there is no width to choose. */
const rackOf = (study: Study, productId: string) => (study.system === "Single Selective" ? study.products.find((p) => p.id === productId)?.rack : undefined);
const RACK_NOTE = "The bay width comes from the rack bay chosen in the Product step.";

/** Said beside the levels, so a number that will not go higher is not a mystery: what to change, in plain words. */
function LevelLimit({ study, productId }: { study: Study; productId: string }) {
  const limit = levelLimit(study, productId);
  return (
    <div className="study-limit">
      <strong>Maximum: {limit.max} level{limit.max === 1 ? "" : "s"}</strong>
      <span>One level of {limit.product} is {fmt(limit.pitch)} ft high.</span>
      <span>To get {limit.max + 1} levels:</span>
      <ul>
        {limit.height && <li>Make the building <b>{limit.height.needed} ft high</b> (now {fmt(limit.height.now)} ft). Go to step <b>Building</b>, field "Building height".</li>}
        {limit.truck && <li>Use a truck that lifts <b>{limit.truck.needed} ft</b> ({limit.truck.name} stops at {fmt(limit.truck.now)} ft). Go to step <b>MHE</b>.</li>}
      </ul>
    </div>
  );
}

/** The settings of the selected bay: they change this bay only. */
function BayControls({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const result = useMemo(() => layout(study, true), [study]),
    index = (study.rows ?? []).findIndex((r) => r.id === d.bay?.rowId),
    mine = result.bays.filter((b) => b.row === index + 1),
    at = mine.findIndex((b) => Math.abs(b.z - (d.bay?.z0 ?? -1)) < 0.01),
    bay = mine[at];
  if (!bay) return null;
  const possible = result.allocations.find((a) => a.id === bay.productId)?.possible ?? 0,
    channel = ["Pallet Flow", "Push Back", "Drive In", "2 Way Shuttle", "4 Way Shuttle"].includes(study.system);
  return (
    <>
      <header><strong>{rowName(study.rows ?? [], index)} · bay {at + 1}</strong> <span>{fmt(bay.positions)} positions{d.prices ? ` · ${money(bay.positions * d.rate)}` : ""}</span></header>
      {rackOf(study, bay.productId) && <p className="study-note">{RACK_NOTE}</p>}
      {!channel && !rackOf(study, bay.productId) && (
        <>
          <p>Bay width</p>
          <div className="study-menu-row">
            {([1, 2, 3] as const).map((n) => (
              <button key={n} aria-pressed={bay.palletsAcross === n} onClick={() => d.changeBay({ bay: n })}>{n} plt</button>
            ))}
          </div>
        </>
      )}
      <p>Levels</p>
      <div className="study-menu-row">
        <button aria-label="One level less" disabled={bay.levels <= 1} onClick={() => d.changeBay({ levels: bay.levels - 1 })}>−</button>
        <output>{bay.levels}</output>
        <button aria-label="One level more" disabled={!!possible && bay.levels >= possible} onClick={() => d.changeBay({ levels: bay.levels + 1 })}>+</button>
      </div>
      <LevelLimit study={study} productId={bay.productId} />
      <button role="menuitemcheckbox" aria-checked={!bay.from} onClick={() => d.changeBay({ floor: !!bay.from })}>{bay.from ? "☐" : "☑"} Pallets on the floor</button>
    </>
  );
}

/** The picked tunnel, in plain terms: how high, how wide, and what it costs in storage. */
function TunnelCard({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const t = (study.tunnels ?? []).find((x) => x.id === d.tunnelId);
  const result = useMemo(() => layout(study), [study]);
  if (!t) return null;
  const area = tunnelRect(t),
    rows = study.rows ?? [],
    crossed = result.bays.filter((b) => b.x < area.x1 - 1e-6 && b.x + b.width > area.x0 + 1e-6 && b.z < area.z1 - 1e-6 && b.z + b.depth > area.z0 + 1e-6),
    height = Math.max(0, ...crossed.map((b) => (b.from ?? 0) * levelPitch(study.products.find((p) => p.id === b.productId) ?? study.products[0], study.system))),
    first = crossed.filter((b) => b.row === crossed[0]?.row),
    width = first.length ? Math.max(...first.map((b) => b.z + b.depth)) - Math.min(...first.map((b) => b.z)) : t.width,
    above = first[0] ? first[0].levels - (first[0].from ?? 0) : 0;
  return (
    <div className="study-design-card" aria-label="Tunnel settings">
      <h4>Tunnel</h4>
      <div className="study-fields">
        <StudyNumber label="Tunnel height" unit="in" value={inches(t.clear ?? 0)} min={0} max={study.building.height * 12} step={0.5} onChange={(v) => d.editTunnel({ clear: v / 12 || undefined })} />
        <StudyNumber label="Tunnel width" unit="in" value={inches(t.width)} min={24} max={1200} step={0.5} onChange={(v) => d.editTunnel({ width: v / 12 })} />
        <StudyNumber label="Tunnel length" unit="in" value={inches(t.length)} min={24} max={12000} onChange={(v) => d.editTunnel({ length: v / 12 })} />
      </div>
      <p className="study-note">
        {!rows.length || !crossed.length
          ? t.clear ? "No rack bay under this tunnel, or the tunnel is higher than the rack." : "Nothing is stored in this area."
          : `Real opening, in whole bays and levels: ${fmt(width * 12)} in wide × ${fmt(height * 12)} in high. ${above} level${above === 1 ? "" : "s"} of pallets above.`}
      </p>
      <p className="study-note">Set the height to 0 to leave the whole height empty.</p>
      <div className="study-design-actions">
        <Button variant="outline" onClick={() => d.editTunnel("rotate")}><RotateCw size={14} /> Rotate</Button>
        <Button variant="outline" onClick={d.removeTunnel}><Trash2 size={14} /> Delete tunnel</Button>
      </div>
    </div>
  );
}

/** A number of the menu, applied while it is typed. It follows the layout when it is not being typed in. */
function LiveNumber({ label, value, onValue }: { label: string; value: number; onValue: (v: number) => void }) {
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown),
    [typing, setTyping] = useState(false);
  return (
    <input type="number" step="any" min="0" aria-label={label} value={typing ? draft : shown}
      onFocus={() => { setDraft(shown); setTyping(true); }}
      onBlur={() => setTyping(false)}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = Number(e.target.value);
        if (e.target.value.trim() && Number.isFinite(v) && v >= 0) onValue(v);
      }} />
  );
}

/** A line of the menu: a length with its unit to switch. `value` and `onValue` are in `unit`. */
function MenuLength({ label, unit, value, onValue }: { label: string; unit: "ft" | "in"; value: number; onValue: (v: number) => void }) {
  const { shown, factor, toggle } = useLengthUnit(`menu ${label}`, unit);
  return (
    <div className="study-menu-row">
      <label>{label}</label>
      <LiveNumber key={shown} label={`${label} in ${shown === "ft" ? "feet" : "inches"}`} value={value * factor} onValue={(v) => onValue(v / factor)} />
      <UnitSwitch unit={shown} onClick={toggle} />
    </div>
  );
}

/** The free distance on both sides of a row, to type. */
function SideGaps({ designer: d, study, row }: { designer: RowDesigner; study: Study; row: RackRow }) {
  const gaps = sideGaps(study, row);
  return (
    <div className="study-fields">
      {(["left", "right"] as const).map((side) => (
        <StudyNumber key={side} label={`${side === "left" ? "Left" : "Right"}: to ${gaps[side].id ? "next row" : "wall clearance"}`} unit="ft" value={Math.round(gaps[side].gap * 100) / 100} min={0} max={study.building.width} step={0.5} onChange={(gap) => d.moveSide(row, side, gap)} />
      ))}
    </div>
  );
}

/** A distance to type and a wall to move towards. */
function MoveBy({ designer: d }: { designer: RowDesigner }) {
  const [feet, setFeet] = useState(4);
  const ways: [string, number, number][] = [["← Left", -1, 0], ["Right →", 1, 0], ["↑ Front", 0, -1], ["Back ↓", 0, 1]];
  // Exact displacement, as typed in AutoCAD: across the building (towards the right wall when positive) and along it (towards the back wall).
  const [dx, setDx] = useState(0), [dz, setDz] = useState(0);
  const [about, setAbout] = useState<"selection" | "building">("selection"), [keep, setKeep] = useState(false);
  const [round, setRound] = useState<"selection" | "building">("building"), [copies, setCopies] = useState(3);
  return (
    <>
    <div className="study-move">
      <StudyNumber label={d.selected.length > 1 ? "Move these rows by" : "Move this row by"} unit="ft" value={feet} min={0.5} max={1000} step={0.5} onChange={setFeet} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "6px 0" }}>
        {ways.map(([label, x, z]) => (
          <Button key={label} variant="outline" size="sm" onClick={() => d.moveBy(x * feet, z * feet)}>{label}</Button>
        ))}
      </div>
    </div>
      <fieldset className="study-exact" aria-label="Move or copy by exact values">
        <legend>Exact displacement</legend>
        <StudyNumber label="Across (X, + to the right wall)" unit="ft" value={dx} min={-1000} max={1000} step={0.5} onChange={setDx} />
        <StudyNumber label="Along (Z, + to the back wall)" unit="ft" value={dz} min={-1000} max={1000} step={0.5} onChange={setDz} />
        <div style={{ display: "flex", gap: 6, margin: "6px 0" }}>
          <Button variant="outline" size="sm" onClick={() => d.moveBy(dx, dz)}>Move by these values</Button>
          <Button variant="outline" size="sm" onClick={() => d.copyBy(dx, dz)}>Copy by these values</Button>
        </div>
      </fieldset>
      <fieldset className="study-exact" aria-label="Mirror">
        <legend>Mirror</legend>
        <label style={{ display: "block", fontSize: 12 }}>
          Mirror line{" "}
          <select value={about} onChange={(e) => setAbout(e.target.value as typeof about)} aria-label="Mirror line">
            <option value="selection">{keep ? "Edge of the selection" : "Middle of the selection"}</option>
            <option value="building">Middle of the building</option>
          </select>
        </label>
        <label style={{ display: "flex", gap: 6, fontSize: 12, alignItems: "center" }}>
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep the original rows
        </label>
        <div style={{ display: "flex", gap: 6, margin: "6px 0" }}>
          <Button variant="outline" size="sm" onClick={() => d.mirror("x", about, keep)}>Mirror left ↔ right</Button>
          <Button variant="outline" size="sm" onClick={() => d.mirror("z", about, keep)}>Mirror front ↕ back</Button>
        </div>
      </fieldset>
      <fieldset className="study-exact" aria-label="Polar array">
        <legend>Polar array</legend>
        <label style={{ display: "block", fontSize: 12 }}>
          Centre{" "}
          <select value={round} onChange={(e) => setRound(e.target.value as typeof round)} aria-label="Polar centre">
            <option value="building">Middle of the building</option>
            <option value="selection">Middle of the selection</option>
          </select>
        </label>
        <label style={{ display: "block", fontSize: 12 }}>
          Copies, 90° apart{" "}
          <select value={copies} onChange={(e) => setCopies(Number(e.target.value))} aria-label="Polar copies">
            <option value={1}>1 (90°)</option>
            <option value={2}>2 (90°, 180°)</option>
            <option value={3}>3 (90°, 180°, 270°)</option>
          </select>
        </label>
        <div style={{ display: "flex", gap: 6, margin: "6px 0" }}>
          <Button variant="outline" size="sm" onClick={() => d.polar(round, copies)}>Make the polar copies</Button>
        </div>
      </fieldset>
    </>
  );
}

/** The right-click menu of a rack row (or of the selected rows), a bay or a tunnel. */
export function RowMenu({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const box = useRef<HTMLDivElement>(null);
  const menu = d.menu,
    rows = study.rows ?? [],
    row = rows.find((r) => r.id === d.selected[d.selected.length - 1]) ?? rows.find((r) => r.id === menu?.rowId),
    tunnel = menu ? (study.tunnels ?? []).find((t) => t.id === d.tunnelId) : undefined;
  const result = useMemo(() => layout(study), [study]);
  const close = () => d.setMenu(null);
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") d.setMenu(null); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);
  // Where the window was dragged to; before that it opens at the pointer. It always stays on the screen.
  const moved = useRef<{ x: number; y: number } | null>(null),
    grip = useRef<{ dx: number; dy: number } | null>(null);
  const place = () => {
    const el = box.current,
      at = moved.current ?? menu;
    if (!el || !at) return;
    el.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(at.y, window.innerHeight - el.offsetHeight - 8))}px`;
  };
  useEffect(place);
  if (!menu || (!row && !tunnel)) return null;
  const oneBay = !!row && d.bay?.rowId === row.id;
  const many = d.selected.length > 1 && !!row && d.selected.includes(row.id),
    // Product, bay, levels, floor and protectors apply to the chosen scope; duplicate and delete to the selection.
    targets = many ? d.selected : row ? [row.id] : [],
    spread = row ? scopeIds(study, row.id, d.selected, d.scope) : [],
    possible = row ? (result.allocations.find((a) => a.id === row.productId)?.possible ?? 0) : 0,
    bays = result.bays.filter((b) => targets.includes(rows[b.row - 1]?.id)),
    positions = bays.reduce((n, b) => n + b.positions, 0),
    spec = row ? rowSpec(study, row.productId) : undefined,
    channel = ["Pallet Flow", "Push Back", "Drive In", "2 Way Shuttle", "4 Way Shuttle"].includes(study.system);
  /** What is deleted takes its window with it. */
  const gone = (fn: () => void) => () => { fn(); close(); };
  const setLengthTo = (value: number) => {
    if (row && spec && Number.isFinite(value) && value >= spec.unit) d.edit({ z1: Math.min(row.z0 + value, row.turned ? study.building.width - study.building.right : study.building.length - study.building.back) }, [row.id]);
  };
  return (
    <div ref={box} className="study-menu" role="menu" style={{ left: menu.x, top: menu.y }} onContextMenu={(e) => e.preventDefault()}>
      <div className="study-menu-bar"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button") || !box.current) return;
          const at = box.current.getBoundingClientRect();
          grip.current = { dx: e.clientX - at.left, dy: e.clientY - at.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!grip.current) return;
          moved.current = { x: e.clientX - grip.current.dx, y: e.clientY - grip.current.dy };
          place();
        }}
        onPointerUp={() => (grip.current = null)}
        onPointerCancel={() => (grip.current = null)}
      >
        <span>⠿ Settings</span>
        <button type="button" aria-label="Close" title="Close (Esc)" onClick={close}>✕</button>
      </div>
      {tunnel ? (
        <>
          <header><strong>Tunnel</strong><span>{fmt(tunnel.length * 12)} × {fmt(tunnel.width * 12)} in</span></header>
          {([["clear", "Height", tunnel.clear ?? 0], ["width", "Width", tunnel.width], ["length", "Length", tunnel.length]] as const).map(([key, text, feet]) => (
            <MenuLength key={key} label={text} unit="in" value={inches(feet)} onValue={(v) => { if (key === "clear") d.editTunnel({ clear: v / 12 || undefined }); else if (v >= 24) d.editTunnel({ [key]: v / 12 }); }} />
          ))}
          <button role="menuitem" onClick={() => d.editTunnel("rotate")}>Rotate 90°</button>
          <button role="menuitem" className="danger" onClick={gone(d.removeTunnel)}>Delete tunnel</button>
        </>
      ) : row && oneBay ? (
        <div className="study-bay-card">
          <BayControls designer={d} study={study} />
          {d.note && <p role="alert">{d.note}</p>}
          <hr />
          <button role="menuitem" onClick={d.tunnelBay}>Add tunnel here</button>
          <button role="menuitem" onClick={() => d.detachPart("bay")}>Move this bay alone</button>
          <button role="menuitem" onClick={() => d.detachPart("group")}>Move this group alone</button>
          <button role="menuitem" onClick={() => d.setBay(null)}>Whole row settings</button>
          <button role="menuitem" className="danger" onClick={d.removeSelectedBay}>Delete this bay<kbd>Del</kbd></button>
        </div>
      ) : row && spec ? (
        <>
          <header>
            <strong>{many ? `${targets.length} rows` : rowName(rows, rows.indexOf(row))}</strong>
            <span>{bays.length} bays · {fmt(positions)} positions</span>
            {d.prices && <b>{money(positions * d.rate)}</b>}
          </header>
          <p>Changes apply to</p>
          <div className="study-menu-row">
            {([["selected", many ? "Selection" : "This row"], ["product", "Same product"], ["all", "All rows"]] as const).map(([value, text]) => (
              <button key={value} aria-pressed={d.scope === value || (value === "selected" && d.scope === "row")} onClick={() => d.setScope(value)}>{text}</button>
            ))}
          </div>
          <p>Product</p>
          {study.products.map((p, i) => (
            <button key={p.id} role="menuitemradio" aria-checked={!many && row.productId === p.id} onClick={() => d.edit({ productId: p.id }, spread)}>
              <i style={{ background: productColors[i % 4] }} />{p.name}
            </button>
          ))}
          {rackOf(study, row.productId) && <p className="study-note">{RACK_NOTE}</p>}
          {!channel && !rackOf(study, row.productId) && (
            <>
              <p>Bay width</p>
              <div className="study-menu-row">
                {([undefined, 1, 2, 3] as const).map((n) => (
                  <button key={n ?? 0} aria-pressed={row.bay === n} onClick={() => d.edit({ bay: n }, spread)}>
                    {n ? `${n} plt` : "Auto"}
                  </button>
                ))}
              </div>
            </>
          )}
          <p>Levels</p>
          <div className="study-menu-row">
            <button aria-pressed={row.levels === undefined} onClick={() => d.edit({ levels: undefined }, spread)}>Auto</button>
            <button aria-label="One level less" onClick={() => d.edit({ levels: Math.max(1, (bays[0]?.levels ?? 1) - 1) }, spread)}>−</button>
            <output>{bays[0]?.levels ?? 0}</output>
            <button aria-label="One level more" disabled={!!possible && (bays[0]?.levels ?? 0) >= possible} onClick={() => d.edit({ levels: (bays[0]?.levels ?? 0) + 1 }, spread)}>+</button>
          </div>
          <LevelLimit study={study} productId={row.productId} />
          <button role="menuitemcheckbox" aria-checked={row.floor !== false} onClick={() => d.edit({ floor: row.floor === false ? undefined : false }, spread)}>{row.floor === false ? "☐" : "☑"} Pallets on the floor</button>
          <button role="menuitemcheckbox" aria-checked={!!row.guards} onClick={() => d.edit({ guards: !row.guards }, spread)}>{row.guards ? "☑" : "☐"} Row protectors</button>
          {!many && (
            <>
              <p>Distance</p>
              {(["left", "right"] as const).map((side) => (
                <MenuLength key={`${side}-${row.id}`} label={side === "left" ? "Left" : "Right"} unit="ft" value={sideGaps(study, row)[side].gap} onValue={(v) => d.moveSide(row, side, v)} />
              ))}
              {d.note && <p role="alert">{d.note}</p>}
            </>
          )}
          {!many && (
            <>
              <p>Rack length</p>
              <MenuLength label="Length" unit="ft" value={row.z1 - row.z0} onValue={setLengthTo} />
              <div className="study-menu-row">
                <button onClick={() => setLengthTo(row.z1 - row.z0 - spec.unit)}>− 1 bay</button>
                <button onClick={() => setLengthTo(row.z1 - row.z0 + spec.unit)}>+ 1 bay</button>
                <button onClick={() => { const { min, max } = spanLimits(study, row); d.edit({ z0: min, z1: max }, [row.id]); }}>Full span</button>
              </div>
            </>
          )}
          <hr />
          {menu.bay && <button role="menuitem" onClick={d.tunnelBay}>Tunnel in this bay</button>}
          <button role="menuitem" onClick={() => d.duplicate(targets, 1)}>Duplicate<kbd>Ctrl+D</kbd></button>
          <button role="menuitem" onClick={d.newTunnel}>Add tunnel here</button>
          <button role="menuitem" className="danger" onClick={gone(() => d.remove(targets))}>Delete {many ? "rows" : "row"}<kbd>Del</kbd></button>
        </>
      ) : null}
    </div>
  );
}
