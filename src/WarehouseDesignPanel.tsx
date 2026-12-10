import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Copy, Plus, Trash2, Undo2, Redo2, MoveHorizontal, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import StudyNumber from "./StudyNumber";
import { layout, product, rotateTunnel, levelPitch, rowConflicts, rowSpec, trucks, tunnelRect, type BayEdit, type RackRow, type Study, type Tunnel } from "./warehouse-study";
import { addRow, addTunnel, autoRows, autoSpan, bayTunnel, blockRows, duplicateRows, editBay, overBays, removeBay, scopeIds, setSideGap, shiftRow, sideGaps, spanLimits, withRows, type BlockSpec, type Scope } from "./warehouse-design";
import type { BaySel, Menu, Rect } from "./warehouse-drag";
import { Accessories, BlockTool, PlanImport, usePlanMeasure, type PlanHost } from "./WarehouseExtras";
import type { useUnderlay } from "./warehouse-underlay";
import { productColors } from "./warehouse-preview";

const fmt = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });

const money = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

/** The state of the design mode: the rows, the selection, the history and every edit made on them. */
export function useRowDesign(study: Study, setStudy: Dispatch<SetStateAction<Study>>, active: boolean, rate = 0) {
  type Snap = { rows: RackRow[]; tunnels: Tunnel[] };
  const [selected, setSelected] = useState<string[]>([]),
    [tunnelId, setTunnelId] = useState<string | null>(null),
    [bay, setBay] = useState<BaySel | null>(null),
    [menu, setMenu] = useState<Menu | null>(null),
    [prices, setPrices] = useState(true),
    [past, setPast] = useState<Snap[]>([]),
    [future, setFuture] = useState<Snap[]>([]),
    [note, setNote] = useState(""),
    [copies, setCopies] = useState(1),
    [block, setBlock] = useState<{ rect: Rect | null; spec: BlockSpec } | null>(null),
    [scope, setScope] = useState<Scope>("selected");
  const ruler = usePlanMeasure(),
    { measure, setMeasure, askView } = ruler;
  const rows = study.rows ?? [];
  const live = useRef({ study, selected, past, future, copies, tunnelId, bay, tool: false });
  live.current = { study, selected, past, future, copies, tunnelId, bay, tool: !!block || !!measure };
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
    const made = layout({ ...s, rows: next }).bays.find((x) => x.row === next.findIndex((r) => r.id === b.rowId) + 1 && Math.abs(x.z - b.z0) < 0.01);
    if (made) setBay({ rowId: b.rowId, z0: made.z, z1: made.z + made.depth });
  };
  const newTunnel = () => {
    const { study: s, selected: sel } = live.current,
      t = addTunnel(s, sel);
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
  const remove = (which = live.current.selected) => {
    const s = live.current.study;
    if (!s.rows || !which.length) return;
    setRows(s.rows.filter((r) => !which.includes(r.id)), s.rows);
    setSelected([]);
  };
  const duplicate = (which = live.current.selected, count = live.current.copies) => {
    const s = live.current.study;
    if (!s.rows || !which.length) return;
    const result = duplicateRows(s, which, count);
    if (!result) return setNote("There is no room to copy here: move the rows or free some floor first.");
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
  const startBlock = () => {
    const s = live.current.study;
    setMeasure(null);
    setBlock({ rect: null, spec: { productId: s.products[0].id, aisle: trucks.find((t) => t.id === s.truck)?.aisle ?? 9, paired: s.system === "Selective Racking", count: 0 } });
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
      if (key === "escape" && live.current.tool) return void setBlock(null);
      if (mod && key === "z") (e.preventDefault(), e.shiftKey ? redo() : undo());
      else if (mod && key === "y") (e.preventDefault(), redo());
      else if (mod && key === "a") (e.preventDefault(), setSelected((s.rows ?? []).map((r) => r.id)));
      else if (pickedBay && (key === "delete" || key === "backspace")) (e.preventDefault(), removeSelectedBay());
      else if (pickedTunnel && (key === "delete" || key === "backspace")) (e.preventDefault(), removeTunnel());
      else if (pickedTunnel && key === "r") (e.preventDefault(), editTunnel("rotate"));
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
          next = s.rows.map((r) => (sel.includes(r.id) ? { ...shiftRow(r, dz), x: r.x + dx } : r)),
          bad = rowConflicts({ ...s, rows: next });
        if (!sel.some((id) => bad.has(id))) setRows(next, s.rows);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return {
    selected: picked, setSelected, past, future, note, setNote, copies, setCopies,
    rate, prices, setPrices, menu: active ? menu : null, setMenu,
    tunnelId, bay, changeBay, removeSelectedBay, newTunnel, tunnelBay, editTunnel, removeTunnel, setBay, setTunnelId,
    setRows, undo, redo, remove, duplicate, add, edit, span, restart,
    block, setBlock, preview, startBlock, placeBlock, scope, setScope, moveSide, viewAsked: ruler.asked,
    planHost: { measure, askView, applyScale: ruler.applyScale, setMeasure: startMeasure, applyPlan, keepsZones: true } as PlanHost,
    measureLayer: active && measure ? { points: measure.points, onPoint: ruler.onPoint } : undefined,
    view: {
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
      onMenu: setMenu,
    },
  };
}
export type RowDesigner = ReturnType<typeof useRowDesign>;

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
        Click a row in the 3D view; Shift-click to select several. Drag to move, drag the end handles to span. Ctrl+D copies, Delete removes,
        Ctrl+Z undoes, arrows nudge. Rows snap to the walls, to neighbours and an aisle away.
      </p>
      <div className="study-design-actions">
        <Button variant="outline" onClick={d.span}><MoveHorizontal size={14} /> Auto span</Button>
        <Button variant="outline" onClick={() => d.add(lead?.productId ?? study.products[0].id)}><Plus size={14} /> Add row</Button>
        <Button variant="outline" disabled={!d.selected.length} onClick={() => d.duplicate()}><Copy size={14} /> Duplicate</Button>
        <Button variant="outline" disabled={!d.selected.length} onClick={() => d.remove()}><Trash2 size={14} /> Delete</Button>
        <Button variant="outline" disabled={!d.past.length} onClick={d.undo}><Undo2 size={14} /> Undo</Button>
        <Button variant="outline" disabled={!d.future.length} onClick={d.redo}><Redo2 size={14} /> Redo</Button>
        <Button variant="outline" disabled={!rows.length} onClick={() => d.setSelected(rows.map((r) => r.id))}>Select all</Button>
        <Button variant="outline" onClick={d.restart}>Start again from demand</Button>
      </div>
      <StudyNumber label="Copies per Duplicate" value={d.copies} min={1} max={30} step={1} onChange={d.setCopies} />
      {d.note && <p role="status" className="study-note">{d.note}</p>}
      <BlockTool designer={d} study={study} />

      {d.selected.length === 0 && <p className="study-note">No row selected · {rows.length} rows in the layout.</p>}
      {d.bay && lead?.id === d.bay.rowId && (
        <div className="study-design-row study-bay-card">
          <BayControls designer={d} study={study} />
          {d.note && <p role="status" className="study-note">{d.note}</p>}
          <Button variant="outline" onClick={() => d.setBay(null)}>Whole row settings</Button>
        </div>
      )}
      {lead && d.bay?.rowId !== lead.id && (
        <div className="study-design-row">
          <h4>{mixed ? `${d.selected.length} rows selected` : `Row ${rows.indexOf(lead) + 1}`}</h4>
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
          {one && (
            <>
              <div className="study-fields">
                <StudyNumber label="Across the building" unit="ft" value={Math.round(one.x * 100) / 100} min={0} max={study.building.width} onChange={(x) => d.edit({ x })} />
                <StudyNumber label="Starts at" unit="ft" value={Math.round(one.z0 * 100) / 100} min={0} max={study.building.length} onChange={(z0) => d.edit({ z0, z1: Math.max(one.z1, z0 + rowSpec(study, one.productId).unit) })} />
                <StudyNumber label="Length" unit="ft" value={Math.round((one.z1 - one.z0) * 100) / 100} min={rowSpec(study, one.productId).unit} max={study.building.length} onChange={(len) => d.edit({ z1: one.z0 + len })} />
              </div>
              {(() => {
                const mine = result.bays.filter((b) => b.row === rows.indexOf(one) + 1),
                  levels = Math.max(0, ...mine.map((b) => b.levels));
                return (
                  <div className="study-fields">
                    <StudyNumber label="Rack levels" value={levels} min={1} max={40} step={1} onChange={(v) => d.edit({ levels: v })} />
                    <label className="study-field">
                      <span>Pallets per beam</span>
                      <Select aria-label="Pallets per beam" value={String(one.bay ?? 0)} onValueChange={(v) => d.edit({ bay: (Number(v) || undefined) as RackRow["bay"] })} options={[{ value: "0", label: "Automatic" }, { value: "1", label: "1 pallet" }, { value: "2", label: "2 pallets" }, { value: "3", label: "3 pallets" }]} />
                    </label>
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
      <div className="study-design-actions">
        <Button variant="outline" disabled={!d.bay} onClick={d.removeSelectedBay}><Trash2 size={14} /> Delete bay</Button>
        <Button variant="outline" disabled={!d.bay} onClick={d.tunnelBay}><Plus size={14} /> Tunnel in this bay</Button>
        <Button variant="outline" onClick={d.newTunnel}><Plus size={14} /> Add tunnel</Button>
        <Button variant="outline" disabled={!d.tunnelId} onClick={() => d.editTunnel("rotate")}><RotateCw size={14} /> Rotate tunnel</Button>
        <Button variant="outline" disabled={!d.tunnelId} onClick={d.removeTunnel}><Trash2 size={14} /> Delete tunnel</Button>
      </div>
      <p className="study-note">
        {d.bay ? "Bay selected: Delete takes it out of the row." : "Select one row to see a yellow node on each of its bays; click a node to pick that bay."}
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

/** The settings of the selected bay: they change this bay only. */
function BayControls({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const result = useMemo(() => layout(study), [study]),
    index = (study.rows ?? []).findIndex((r) => r.id === d.bay?.rowId),
    mine = result.bays.filter((b) => b.row === index + 1),
    at = mine.findIndex((b) => Math.abs(b.z - (d.bay?.z0 ?? -1)) < 0.01),
    bay = mine[at];
  if (!bay) return null;
  const possible = result.allocations.find((a) => a.id === bay.productId)?.possible ?? 0,
    channel = ["Pallet Flow", "Push Back", "Drive In", "2 Way Shuttle", "4 Way Shuttle"].includes(study.system);
  return (
    <>
      <header><strong>Row {index + 1} · bay {at + 1}</strong> <span>{fmt(bay.positions)} positions{d.prices ? ` · ${money(bay.positions * d.rate)}` : ""}</span></header>
      {!channel && (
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
        <StudyNumber label="Tunnel height" unit="ft" value={t.clear ?? 0} min={0} max={study.building.height} step={0.5} onChange={(clear) => d.editTunnel({ clear: clear || undefined })} />
        <StudyNumber label="Tunnel width" unit="ft" value={Math.round(t.width * 100) / 100} min={2} max={100} step={0.5} onChange={(v) => d.editTunnel({ width: v })} />
        <StudyNumber label="Tunnel length" unit="ft" value={Math.round(t.length * 100) / 100} min={2} max={1000} onChange={(length) => d.editTunnel({ length })} />
      </div>
      <p className="study-note">
        {!rows.length || !crossed.length
          ? t.clear ? "No rack bay under this tunnel, or the tunnel is higher than the rack." : "Nothing is stored in this area."
          : `Real opening, in whole bays and levels: ${fmt(width)} ft wide × ${fmt(height)} ft high. ${above} level${above === 1 ? "" : "s"} of pallets above.`}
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

/** The right-click menu of a rack row (or of the selected rows), a bay or a tunnel. */
export function RowMenu({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const box = useRef<HTMLDivElement>(null);
  const menu = d.menu,
    rows = study.rows ?? [],
    row = rows.find((r) => r.id === menu?.rowId),
    tunnel = (study.tunnels ?? []).find((t) => t.id === menu?.tunnelId);
  const result = useMemo(() => layout(study), [study]);
  const close = () => d.setMenu(null);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest("[data-radix-popper-content-wrapper]")) d.setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") d.setMenu(null); };
    // Registered after the right click that opened the menu.
    const timer = setTimeout(() => window.addEventListener("pointerdown", outside, true), 0);
    window.addEventListener("keydown", key);
    return () => { clearTimeout(timer); window.removeEventListener("pointerdown", outside, true); window.removeEventListener("keydown", key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);
  // Keep the whole menu on the screen.
  useEffect(() => {
    const el = box.current;
    if (!el || !menu) return;
    el.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - el.offsetHeight - 8))}px`;
  });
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
  const act = (fn: () => void) => () => { fn(); close(); };
  const setLengthTo = (value: number) => {
    if (row && spec && Number.isFinite(value) && value >= spec.unit) d.edit({ z1: Math.min(row.z0 + value, study.building.length - study.building.back) }, [row.id]);
  };
  return (
    <div ref={box} className="study-menu" role="menu" style={{ left: menu.x, top: menu.y }} onContextMenu={(e) => e.preventDefault()}>
      {tunnel ? (
        <>
          <header><strong>Tunnel</strong><span>{Math.round(tunnel.length)} × {Math.round(tunnel.width)} ft</span></header>
          {([["clear", "Height (ft)", tunnel.clear ?? 0], ["width", "Width (ft)", tunnel.width]] as const).map(([key, text, value]) => (
            <div key={key} className="study-menu-row">
              <label>{text}</label>
              <LiveNumber label={text} value={value} onValue={(v) => { if (key === "clear") d.editTunnel({ clear: v || undefined }); else if (v >= 2) d.editTunnel({ width: v }); }} />
            </div>
          ))}
          <button role="menuitem" onClick={act(() => d.editTunnel("rotate"))}>Rotate 90°</button>
          <button role="menuitem" className="danger" onClick={act(d.removeTunnel)}>Delete tunnel</button>
        </>
      ) : row && oneBay ? (
        <div className="study-bay-card">
          <BayControls designer={d} study={study} />
          {d.note && <p role="alert">{d.note}</p>}
          <hr />
          <button role="menuitem" onClick={() => d.setBay(null)}>Whole row settings</button>
          <button role="menuitem" className="danger" onClick={act(d.removeSelectedBay)}>Delete this bay<kbd>Del</kbd></button>
        </div>
      ) : row && spec ? (
        <>
          <header>
            <strong>{many ? `${targets.length} rows` : `Row ${rows.indexOf(row) + 1}`}</strong>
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
            <button key={p.id} role="menuitemradio" aria-checked={!many && row.productId === p.id} onClick={act(() => d.edit({ productId: p.id }, spread))}>
              <i style={{ background: productColors[i % 4] }} />{p.name}
            </button>
          ))}
          {!channel && (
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
          <button role="menuitemcheckbox" aria-checked={row.floor !== false} onClick={() => d.edit({ floor: row.floor === false ? undefined : false }, spread)}>{row.floor === false ? "☐" : "☑"} Pallets on the floor</button>
          <button role="menuitemcheckbox" aria-checked={!!row.guards} onClick={() => d.edit({ guards: !row.guards }, spread)}>{row.guards ? "☑" : "☐"} Row protectors</button>
          {!many && (
            <>
              <p>Distance (ft)</p>
              {(["left", "right"] as const).map((side) => (
                <div key={`${side}-${row.id}`} className="study-menu-row">
                  <label>{side === "left" ? "Left" : "Right"}</label>
                  <LiveNumber label={`Distance on the ${side}`} value={sideGaps(study, row)[side].gap} onValue={(v) => d.moveSide(row, side, v)} />
                </div>
              ))}
              {d.note && <p role="alert">{d.note}</p>}
            </>
          )}
          {!many && (
            <>
              <p>Rack length (ft)</p>
              <div className="study-menu-row">
                <LiveNumber label="Rack length in feet" value={row.z1 - row.z0} onValue={setLengthTo} />
              </div>
              <div className="study-menu-row">
                <button onClick={() => setLengthTo(row.z1 - row.z0 - spec.unit)}>− 1 bay</button>
                <button onClick={() => setLengthTo(row.z1 - row.z0 + spec.unit)}>+ 1 bay</button>
                <button onClick={() => { const { min, max } = spanLimits(study, row); d.edit({ z0: min, z1: max }, [row.id]); }}>Full span</button>
              </div>
            </>
          )}
          <hr />
          {menu.bay && <button role="menuitem" onClick={act(d.tunnelBay)}>Tunnel in this bay</button>}
          <button role="menuitem" onClick={act(() => d.duplicate(targets, 1))}>Duplicate<kbd>Ctrl+D</kbd></button>
          <button role="menuitem" onClick={act(d.newTunnel)}>Add tunnel here</button>
          <button role="menuitem" className="danger" onClick={act(() => d.remove(targets))}>Delete {many ? "rows" : "row"}<kbd>Del</kbd></button>
        </>
      ) : null}
    </div>
  );
}
