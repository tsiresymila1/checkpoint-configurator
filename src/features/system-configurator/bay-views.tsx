import { useEffect, useRef } from "react";
import type { ConfiguratorEngine, ConfiguratorSnapshot, Part } from "./configurator";

export type BayMenuState = { x: number; y: number; part: Part };

/** The right-click menu of the bay: what stands on the level pointed at, the width of the bay, its levels and the tunnel. */
export function BayMenu({ menu, snapshot, engine, onClose }: { menu: BayMenuState; snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { part } = menu,
    config = snapshot.config,
    level = Math.min(part.level, config.levels),
    frame = part.type === "frame" || part.type === "guard",
    loads = !frame && (level > 0 || config.floorLoad),
    beamLength = snapshot.groups.flatMap((g) => g.fields).find((f) => f.key === "beamLen"),
    tunnel = (config.tunnelBays ?? []).includes(0),
    current: string[] = snapshot.derived.levelSkus?.[level] ?? [];

  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  // The whole menu stays on the screen.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - el.offsetHeight - 8))}px`;
  });
  const act = (fn: () => void) => () => { fn(); onClose(); };

  return (
    <div ref={box} className="bay-menu" role="menu" style={{ left: menu.x, top: menu.y }} onContextMenu={(e) => e.preventDefault()}>
      <header>
        <b>{frame ? `Frame ${(part.pos ?? 0) + 1}` : level === 0 ? "Floor" : `Level ${level}`}</b>
        <span>{Math.round(snapshot.derived.beamLength)}" wide · {config.levels} levels · {snapshot.summary.positions} positions</span>
      </header>
      {loads && (
        <>
          <p>Product on this level</p>
          {snapshot.skus.map((sku) => (
            <button key={sku.id} role="menuitemradio" aria-checked={current.length > 0 && current.every((id) => id === sku.id)} onClick={act(() => engine.setLoadSku(level, null, sku.id))}>
              {sku.name || sku.id}
            </button>
          ))}
        </>
      )}
      {beamLength?.options && (
        <label>
          <span>Bay width (beam length)</span>
          <select
            value={String(config.beamLen)}
            onChange={(e) => {
              const option = beamLength.options!.find(([v]) => String(v) === e.target.value);
              if (option) engine.setField("beamLen", option[0]);
            }}
          >
            {beamLength.options.map(([v, text]) => <option key={String(v)} value={String(v)}>{text}</option>)}
            {!beamLength.options.some(([v]) => String(v) === String(config.beamLen)) && <option value={String(config.beamLen)}>{config.beamLen} in</option>}
          </select>
        </label>
      )}
      <hr />
      <button role="menuitem" disabled={config.levels >= 10} onClick={act(() => engine.insertLevel(level))}>Add a level above</button>
      {!frame && level > 0 && (
        <button role="menuitem" className="danger" disabled={config.levels <= 1} onClick={act(() => engine.deleteLevel(level))}>Delete this level</button>
      )}
      {config.floorLoad && (
        <button role="menuitem" onClick={act(() => engine.toggleTunnel(0))}>{tunnel ? "Close the tunnel" : "Make a tunnel"}</button>
      )}
      <button role="menuitem" onClick={act(() => engine.select(part))}>All settings of this part…</button>
      <button role="menuitem" disabled={!snapshot.history.undo} onClick={act(() => engine.undo())}>Undo <kbd>Ctrl+Z</kbd></button>
    </div>
  );
}

/** The bay in 2D, beside the 3D view: front elevation and plan. Click a level to pick it, right-click for its menu. */
export function Bay2D({ snapshot, engine, onMenu }: { snapshot: ConfiguratorSnapshot; engine: ConfiguratorEngine; onMenu: (menu: BayMenuState) => void }) {
  const d = snapshot.derived,
    config = snapshot.config,
    post = d.postWidth,
    span = d.beamLength,
    width = span + 2 * post,
    height = d.overall.height,
    tunnel = (config.tunnelBays ?? []).includes(0),
    selected = snapshot.selection,
    margin = Math.max(18, width * 0.16),
    depth = d.b2b ? d.Dp * 2 + d.flue : d.Dp,
    planTop = height + margin * 1.4,
    font = Math.max(5, width * 0.04);
  const skuOf = (level: number, position: number) => {
    const ids: string[] = d.levelSkus?.[level] ?? [];
    return d.skus.find((k: any) => k.id === ids[position % Math.max(1, ids.length)]);
  };
  const menuAt = (e: React.MouseEvent, part: Part) => {
    e.preventDefault();
    e.stopPropagation();
    onMenu({ x: e.clientX, y: e.clientY, part });
  };
  return (
    <svg className="bay-2d" viewBox={`${-margin} ${-margin} ${width + margin * 2} ${planTop + depth + margin * 1.6}`} role="img" aria-label="Front elevation and plan of the bay">
      <line x1={-margin / 2} x2={width + margin / 2} y1={height} y2={height} className="bay-2d-floor" />
      {/* One zone per level (the floor first): the level, its loads and its beam. */}
      {d.levels.map((l: any, index: number) => {
        const next = d.levels[index + 1],
          base = l.base ?? l.top,
          zoneTop = next ? next.top - d.beamH : height,
          y = height - Math.max(base + 1, zoneTop),
          on = selected && selected.level === l.level && selected.type !== "frame",
          shown = l.level > 0 ? true : config.floorLoad && !tunnel,
          count = config.pallets;
        return (
          <g key={l.level} className={on ? "bay-2d-level on" : "bay-2d-level"} onClick={() => engine.select({ type: l.level > 0 ? "beam" : "load", level: l.level, pos: 0 })} onContextMenu={(e) => menuAt(e, { type: "load", level: l.level })}>
            <rect x={post} y={y} width={span} height={Math.max(0, height - base - y)} className="bay-2d-zone" />
            {shown && Array.from({ length: count }, (_, q) => {
              const sku: any = skuOf(l.level, q);
              if (!sku) return null;
              const w = Math.min(sku.pw ?? sku.w, span / count - 2),
                h = Math.min(sku.h, Math.max(0, l.open - 1)),
                x = post + (span / count) * (q + 0.5) - w / 2;
              return <rect key={q} x={x} y={height - base - h} width={w} height={h} className="bay-2d-load"><title>{sku.name || sku.id}</title></rect>;
            })}
            {l.level > 0 && <rect x={post} y={height - l.top} width={span} height={d.beamH} className="bay-2d-beam" />}
            {l.level > 0 && <text x={width + 3} y={height - l.top + d.beamH / 2} fontSize={font} dominantBaseline="middle">{Math.round(l.top)}"</text>}
          </g>
        );
      })}
      {[0, span + post].map((x, i) => (
        <rect key={i} x={x} y={0} width={post} height={height} className={selected?.type === "frame" && selected.pos === i ? "bay-2d-post on" : "bay-2d-post"}
          onClick={() => engine.select({ type: "frame", level: 0, pos: i })} onContextMenu={(e) => menuAt(e, { type: "frame", level: 0, pos: i })} />
      ))}
      <text x={width / 2} y={height + font * 1.6} fontSize={font} textAnchor="middle">{Math.round(span)}" beam</text>
      <text x={-4} y={height / 2} fontSize={font} textAnchor="middle" transform={`rotate(-90 ${-4} ${height / 2})`}>{Math.round(height)}" high</text>
      {/* Plan: one rack, or two back to back. */}
      {(d.b2b ? [0, d.Dp + d.flue] : [0]).map((z: number) => (
        <g key={z} onContextMenu={(e) => menuAt(e, { type: "frame", level: 0, pos: 0 })}>
          <rect x={post} y={planTop + z} width={span} height={d.Dp} className="bay-2d-footprint" />
          {[0, span + post].flatMap((x) => [0, d.Dp - post].map((dz) => <rect key={`${x}-${dz}`} x={x} y={planTop + z + dz} width={post} height={post} className="bay-2d-post" />))}
        </g>
      ))}
      <text x={width / 2} y={planTop + depth + font * 1.6} fontSize={font} textAnchor="middle">Plan · {Math.round(d.Dp)}" deep{d.b2b ? ` · ${Math.round(d.flue)}" flue` : ""}</text>
    </svg>
  );
}
