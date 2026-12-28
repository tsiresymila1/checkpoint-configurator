import { Plus, Redo2, RefreshCcw, Shield, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import StudyNumber from "@/StudyNumber";
import type { RowDesigner } from "@/WarehouseDesignPanel";
import { layout, tunnelRect } from "@/warehouse-study";
import { fmt, type StepProps } from "./step";

/** All that Lite lets a person change on the racking: rows, tunnels, protections and the product of a row. */
export default function RowTools({ saved, designer: d, result }: StepProps & { designer: RowDesigner; result: ReturnType<typeof layout> }) {
  const { study } = saved,
    picked = (study.rows ?? []).filter((r) => d.selected.includes(r.id)),
    tunnel = study.tunnels?.find((t) => t.id === d.tunnelId),
    products = study.products.map((p) => ({ value: p.id, label: p.name })),
    guarded = !!picked.length && picked.every((r) => r.guards),
    box = tunnel && tunnelRect(tunnel);
  return (
    <section className="study-design" aria-label="Rows">
      <h3>Rows and tunnels</h3>
      <p className="study-note">Drag a row or a tunnel on the plan to move it. Click one to change it.</p>
      <div className="study-design-actions">
        {study.products.map((p) => <Button key={p.id} variant="outline" onClick={() => d.add(p.id)}><Plus size={14} /> Row{study.products.length > 1 ? ` of ${p.name}` : ""}</Button>)}
        <Button variant="outline" onClick={d.newTunnel}><Plus size={14} /> Tunnel</Button>
      </div>
      <div className="study-design-actions">
        <Button variant="outline" size="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!d.past.length} onClick={d.undo}><Undo2 size={15} /></Button>
        <Button variant="outline" size="icon" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!d.future.length} onClick={d.redo}><Redo2 size={15} /></Button>
        <Button variant="outline" onClick={d.restart}><RefreshCcw size={14} /> Start again</Button>
      </div>
      {d.note && <p role="status" className="study-note">{d.note}</p>}
      {!!picked.length && (
        <div className="study-design-card" aria-label="Selected rows">
          <h4>{picked.length > 1 ? `${picked.length} rows selected` : "Row selected"}</h4>
          {products.length > 1 && (
            <label className="study-field"><span>Product</span>
              <Select aria-label="Product of the row" value={picked[0].productId} onValueChange={(productId) => d.edit({ productId })} options={products} />
            </label>
          )}
          <div className="study-design-actions">
            <Button variant="outline" aria-pressed={guarded} onClick={() => d.edit({ guards: !guarded })}><Shield size={14} /> {guarded ? "Remove protection" : "Protect the ends"}</Button>
            <Button variant="outline" onClick={() => d.remove()}><Trash2 size={14} /> Remove</Button>
          </div>
        </div>
      )}
      {tunnel && box && (
        <div className="study-design-card" aria-label="Selected tunnel">
          <h4>Tunnel selected</h4>
          <StudyNumber label="Tunnel width" unit="ft" value={tunnel.width} min={4} max={60} onChange={(width) => d.editTunnel({ width })} />
          <Button variant="outline" onClick={d.removeTunnel}><Trash2 size={14} /> Remove</Button>
        </div>
      )}
      <table className="study-table wl-areas">
        <thead><tr><th>Product</th><th>Asked</th><th>Placed</th></tr></thead>
        <tbody>{result.allocations.map((a) => <tr key={a.id}><td>{a.name}</td><td>{fmt(a.demand)}</td><td>{fmt(a.allocated)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}
