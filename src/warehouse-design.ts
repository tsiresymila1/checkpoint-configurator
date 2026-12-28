import { autoLayout, truckOf, zoneEnd, rowName, buildingResult, bayHeight, bayShelves, collider, layout as floorLayout, floorBay, floorRect, rowBox, decked, levelLimit, nearestCell, palletCells, rowConflicts, rowSpec, rowsKey, tunnelRect, type Bay, type BayEdit, type RackRow, type Shelf, type Study, type Tunnel } from "./warehouse-study.ts";

/** The bays of a layout in the frame of their rows (a turned row's bays keep x across, z along): the frame these rules edit in. */
const layout = (s: Study) => floorLayout(s, true);
/** The floor a row covers (x across the width, z along the length). */
const boxOf = (s: Study, r: RackRow) => rowBox(r, widthOf(s, r));
/** A row moved on the floor: dx towards the right wall, dz towards the back wall, whichever way it runs. */
export const shiftWorld = (row: RackRow, dx: number, dz: number): RackRow =>
  row.turned ? { ...shiftRow(row, dx), x: row.x + dz } : { ...shiftRow(row, dz), x: row.x + dx };

/** Pure rules of the design mode of the 3D view: where rows start, how they snap, how far they can span. */
const STEP = 0.5;
const SNAP = 2;
const round = (n: number, to = STEP) => Math.round(n / to) * to;
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `row-${Math.random().toString(36).slice(2)}`);
const widthOf = (s: Study, r: RackRow) => rowSpec(s, r.productId).width;
const aisleOf = (s: Study) => truckOf(s)?.aisle ?? 9;

/** The generated layout, as rows to edit. */
export function autoRows(s: Study): RackRow[] {
  const bays = autoLayout({ ...s, rows: undefined, rowsKey: undefined }).bays,
    byRow = new Map<number, typeof bays>();
  for (const bay of bays) byRow.set(bay.row, [...(byRow.get(bay.row) ?? []), bay]);
  return [...byRow.values()].map((group) => ({
    id: newId(),
    productId: group[0].productId,
    x: Math.min(...group.map((x) => x.x)),
    z0: Math.min(...group.map((x) => x.z)),
    z1: Math.max(...group.map((x) => x.z + x.depth)),
    ...zoneGaps(s, group),
  }));
}
/** Where a row goes past a zone, the aisle around the zone stays free too. */
function zoneGaps(s: Study, group: Bay[]): { gaps?: NonNullable<RackRow["gaps"]> } {
  if (!s.zones?.length) return {};
  const sorted = [...group].sort((a, b) => a.z - b.z),
    gaps = sorted.slice(1).flatMap((bay, i) => {
      const from = sorted[i].z + sorted[i].depth;
      return zoneEnd(s, bay.x, from, bay.width, bay.z - from, aisleOf(s)) !== undefined ? [{ z0: from, z1: bay.z }] : [];
    });
  return gaps.length ? { gaps } : {};
}

/** Rows ready to edit for this study, drawn again when the inputs behind them changed. */
export function withRows(s: Study): Study {
  if (!s.rows || s.rowsKey !== rowsKey(s)) return { ...s, rows: autoRows(s), rowsKey: rowsKey(s) };
  // A product taken off the study leaves its rows to the first product.
  const known = new Set(s.products.map((p) => p.id));
  return s.products.length && s.rows.some((r) => !known.has(r.productId))
    ? { ...s, rows: s.rows.map((r) => (known.has(r.productId) ? r : { ...r, productId: s.products[0].id })) }
    : s;
}

/** How far a row can extend before a wall or another row: the free span around it. Columns do not stop it: the bays go around them. */
export function spanLimits(s: Study, row: RackRow) {
  const b = s.building,
    w = widthOf(s, row),
    t = !!row.turned,
    // across the row, then along it, on the floor's axes
    across = (r: ReturnType<typeof boxOf>) => (t ? [r.z0, r.z1] : [r.x0, r.x1]),
    along = (r: ReturnType<typeof boxOf>) => (t ? [r.x0, r.x1] : [r.z0, r.z1]),
    others = (s.rows ?? []).filter((o) => o.id !== row.id).map((o) => boxOf(s, o)).filter((o) => across(o)[0] < row.x + w - 1e-6 && across(o)[1] > row.x + 1e-6),
    lo = t ? b.left : b.front,
    hi = t ? b.width - b.right : b.length - b.back,
    blocked = (a: number, c: number) => others.some((o) => a < along(o)[1] - 1e-6 && c > along(o)[0] + 1e-6);
  let max = row.z1,
    min = row.z0;
  while (max + STEP <= hi + 1e-6 && !blocked(max, max + STEP)) max += STEP;
  while (min - STEP >= lo - 1e-6 && !blocked(min - STEP, min)) min -= STEP;
  return { min, max };
}

/** A row dragged to (x, z0): clamped to the floor, and drawn to the neighbours' edges, an aisle away from them, or the walls. */
export function snapMove(s: Study, row: RackRow, x: number, z0: number, snap = true) {
  // x and z0 are the corner of the floor the row covers, nearest the left wall and the front wall.
  const b = s.building,
    here = boxOf(s, row),
    w = here.x1 - here.x0,
    length = here.z1 - here.z0,
    aisle = aisleOf(s),
    others = (s.rows ?? []).filter((o) => o.id !== row.id).map((o) => boxOf(s, o)),
    xMax = b.width - b.right - w,
    zMax = b.length - b.back - length;
  const near = (value: number, candidates: number[]) => {
    if (!snap) return Math.round(value * 100) / 100;
    const best = candidates.reduce((a, c) => (Math.abs(c - value) < Math.abs(a - value) ? c : a), Infinity);
    return Math.abs(best - value) <= SNAP ? best : round(value);
  };
  // A column line: the row stands against its clearance, on either side, so the column can sit between two rows.
  const half = b.columnWidth / 2 + b.columnGap,
    lines = buildingResult(b).columns.filter((c) => c.z === 0).map((c) => c.x),
    xs = [b.left, xMax, ...lines.flatMap((c) => [c - half - w, c + half]), ...others.flatMap((o) => [o.x1, o.x1 + aisle, o.x0 - w, o.x0 - w - aisle])],
    zs = [b.front, zMax, ...others.flatMap((o) => [o.z1, o.z0 - length, o.z0, o.z1 - length])];
  const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));
  const nx = clamp(near(x, xs), b.left, xMax),
    nz = clamp(near(z0, zs), b.front, zMax);
  return shiftWorld(row, nx - here.x0, nz - here.z0);
}

/** Rows moved by a distance (feet): dx towards the right wall, dz towards the back wall. Undefined when one of them
 *  would leave the floor or overlap another row. */
export function moveRows(s: Study, ids: string[], dx: number, dz: number): RackRow[] | undefined {
  const rows = (s.rows ?? []).map((r) => (ids.includes(r.id) ? shiftWorld(r, dx, dz) : r)),
    bad = rowConflicts({ ...s, rows });
  return ids.some((id) => bad.has(id)) ? undefined : rows;
}

/** A row moved along the building; the gaps in it go with it. */
export const shiftRow = (row: RackRow, dz: number): RackRow => ({
  ...row,
  z0: row.z0 + dz,
  z1: row.z1 + dz,
  ...(row.gaps ? { gaps: row.gaps.map((g) => ({ ...g, z0: g.z0 + dz, z1: g.z1 + dz })) } : {}),
  ...(row.edits ? { edits: row.edits.map((e) => ({ ...e, z: e.z + dz })) } : {}),
  ...(row.frames ? { frames: row.frames.map((f) => ({ ...f, z: f.z + dz })) } : {}),
});

/** The feet of the frame at one end of a bay: its posts start above `clear` feet; 0 puts them back on the floor. */
export function setFrameFoot(s: Study, rowId: string, edge: number, clear: number): RackRow[] | null {
  const rows = s.rows ?? [];
  if (!rows.some((r) => r.id === rowId)) return null;
  return rows.map((r) => {
    if (r.id !== rowId) return r;
    const others = (r.frames ?? []).filter((f) => Math.abs(f.z - edge) >= 0.6),
      frames = clear > 0 ? [...others, { z: edge, clear }] : others;
    return { ...r, frames: frames.length ? frames : undefined };
  });
}

/** A bay taken out of a row: the row keeps its length and the bay's place stays empty. */
export const removeBay = (row: RackRow, z0: number, z1: number): RackRow => ({
  ...row,
  gaps: [...(row.gaps ?? []), { z0, z1 }],
  ...(row.edits ? { edits: row.edits.filter((e) => e.z < z0 || e.z >= z1) } : {}),
});

/** One bay changed on its own: the others stay where they are. A narrower bay leaves its freed floor empty;
 *  a wider one pushes what follows. Returns null when the width asked does not stand there. */
export function editBay(s: Study, rowId: string, z0: number, change: Omit<BayEdit, "z">): RackRow[] | null {
  const rows = s.rows ?? [],
    index = rows.findIndex((r) => r.id === rowId),
    row = rows[index],
    old = layout(s).bays.find((b) => b.row === index + 1 && Math.abs(b.z - z0) < 0.01);
  if (!row || !old) return null;
  const unit = rowSpec(s, row.productId).unit,
    mine = (row.edits ?? []).find((e) => e.z >= old.z && e.z < old.z + unit),
    edits = [...(row.edits ?? []).filter((e) => e !== mine), { ...mine, ...change, z: old.z + unit / 2 }];
  let next: RackRow = { ...row, edits };
  if (change.bay) {
    const selective = s.system === "Single Selective",
      space = selective ? 0.35 : 0,
      end = old.z + old.depth,
      // The floor left empty when this bay was narrowed before is part of its place.
      left = (row.gaps ?? []).find((g) => g.trim && g.z0 > old.z && g.z0 < end + 0.01),
      slot = left?.z1 ?? end + space,
      length = rowSpec(s, row.productId).lengthOf(change.bay),
      after = old.z + length + space,
      delta = Math.max(0, after - slot),
      move = (z: number) => (z >= slot - 0.01 ? z + delta : z),
      gaps = (row.gaps ?? []).filter((g) => g !== left).map((g) => ({ ...g, z0: move(g.z0), z1: move(g.z1) }));
    if (after < slot - 0.01) gaps.push({ z0: old.z + length, z1: slot, trim: true });
    next = {
      ...next,
      z1: delta ? Math.min(row.z1 + delta, Math.max(row.z1, spanLimits(s, row).max)) : row.z1,
      gaps,
      edits: edits.map((e) => ({ ...e, z: move(e.z) })),
    };
  }
  const result = rows.map((r) => (r.id === rowId ? next : r));
  if (change.bay && !layout({ ...s, rows: result }).bays.some((b) => b.row === index + 1 && Math.abs(b.z - old.z) < 0.01 && b.palletsAcross === change.bay)) return null;
  return result;
}

/** Part of a row made into a row of its own, so that it can be moved alone: one bay, or its whole group (the bays
 *  that touch it, between two breaks). Nothing moves yet. Returns null when that part is already the whole row. */
export function detach(s: Study, rowId: string, z0: number, what: "bay" | "group"): { rows: RackRow[]; id: string } | null {
  const rows = s.rows ?? [],
    index = rows.findIndex((r) => r.id === rowId),
    row = rows[index],
    bays = layout(s).bays.filter((b) => b.row === index + 1),
    at = bays.findIndex((b) => Math.abs(b.z - z0) < 0.01);
  if (!row || at < 0) return null;
  const touches = (i: number) => bays[i].z - (bays[i - 1].z + bays[i - 1].depth) < 0.5;
  let first = at,
    last = at;
  if (what === "group") {
    while (first > 0 && touches(first)) first--;
    while (last < bays.length - 1 && touches(last + 1)) last++;
  }
  if (first === 0 && last === bays.length - 1) return null;
  /** The row cut to the bays a..b, with what was set inside that stretch. */
  const part = (a: number, b: number, id: string): RackRow => {
    const from = bays[a].z,
      to = bays[b].z + bays[b].depth;
    return {
      ...row,
      id,
      z0: from,
      z1: to,
      ...(row.gaps ? { gaps: row.gaps.filter((g) => g.z0 < to && g.z1 > from) } : {}),
      ...(row.edits ? { edits: row.edits.filter((e) => e.z >= from && e.z < to) } : {}),
      ...(row.frames ? { frames: row.frames.filter((f) => f.z > from - 0.6 && f.z < to + 0.6) } : {}),
    };
  };
  const id = newId(),
    parts = [
      ...(first > 0 ? [part(0, first - 1, row.id)] : []),
      part(first, last, first > 0 ? id : row.id),
      ...(last < bays.length - 1 ? [part(last + 1, bays.length - 1, newId())] : []),
    ];
  return { rows: [...rows.slice(0, index), ...parts, ...rows.slice(index + 1)], id: first > 0 ? id : row.id };
}

export type PlaceKind = "bay" | "row" | "tunnel" | "guard" | "product" | "deck-mesh" | "deck-solid" | "deck-bars" | "deck-none" | "level-add" | "level-remove" | "bay-remove";
export type Placement = { ok: boolean; why?: string; rect?: { x0: number; z0: number; x1: number; z1: number; y0?: number; y1?: number }; rows?: RackRow[]; tunnels?: Tunnel[] };

/** A thing put on one bay: a level more or less, a product or a deck on a level, or the bay taken out. In 3D the
 *  height of the click says the level; on the 2D plan, which has no height, every level is meant. */
function placeOnBay(s: Study, kind: PlaceKind, productId: string, at: { x: number; z: number; y?: number }): Placement {
  const rows = s.rows ?? [],
    onFloor = floorLayout(s).bays.find((b) => at.x >= b.x - 0.1 && at.x <= b.x + b.width + 0.1 && at.z >= b.z - 0.1 && at.z <= b.z + b.depth + 0.1),
    bay = onFloor && layout(s).bays.find((b) => b.row === onFloor.row && Math.abs((onFloor.turned ? onFloor.x : onFloor.z) - b.z) < 0.01),
    row = bay && rows[bay.row - 1];
  if (!bay || !row || !onFloor) return { ok: false, why: "Click on a rack bay." };
  // The rest works in the frame of the row: x across it, z along it.
  if (bay.turned) at = { ...at, x: at.z, z: at.x };
  const shelves = bayShelves(bay, s.products, s.system),
    level = at.y === undefined ? undefined : Math.max(0, shelves.reduce((found, x, i) => (x.y <= at.y! + 0.3 ? i : found), 0)),
    rect = {
      x0: onFloor.x, z0: onFloor.z, x1: onFloor.x + onFloor.width, z1: onFloor.z + onFloor.depth,
      ...(level !== undefined && (kind === "product" || kind.startsWith("deck")) ? { y0: shelves[level].y, y1: shelves[level + 1]?.y ?? bayHeight(bay, s.products, s.system) } : {}),
    };
  if (kind === "bay-remove") return { ok: true, rect, rows: rows.map((r) => (r === row ? removeBay(r, bay.z, bay.z + bay.depth) : r)) };
  if (kind === "level-add" || kind === "level-remove") {
    const asked = bay.levels + (kind === "level-add" ? 1 : -1);
    if (asked < 1) return { ok: false, rect, why: "A bay keeps at least one level." };
    const next = editBay(s, row.id, bay.z, { levels: asked }),
      made = next && layout({ ...s, rows: next }).bays.find((b) => b.row === bay.row && Math.abs(b.z - bay.z) < 0.01);
    if (!next || !made || made.levels === bay.levels) {
      const limit = levelLimit(s, bay.productId);
      return { ok: false, rect, why: kind === "level-add" ? `No level more here: raise the Building height to ${Math.ceil((bay.levels + 1) * limit.pitch + 2)} ft, or check the truck.` : "This bay cannot lose a level." };
    }
    return { ok: true, rect, rows: next };
  }
  if (kind !== "product" && !decked(s.system)) return { ok: false, rect, why: `${s.system} has no deck: its pallets ride on rails, rollers or carts.` };
  const deck = kind === "deck-mesh" ? "mesh" : kind === "deck-solid" ? "solid" : kind === "deck-none" ? "none" : undefined;
  // In 3D the click also says which pallet of the level.
  if (kind === "product" && level !== undefined) {
    const cell = nearestCell(bay, at.x, at.z),
      spot = palletCells(bay)[cell],
      width = bay.depth / bay.palletsAcross;
    const own = floorRect(bay.turned, spot.x - bay.cellDepth / 2, spot.z - width / 2, bay.cellDepth, width);
    return { ok: true, rect: { ...rect, ...own }, rows: editCell(s, row.id, bay.z, level, cell, productId) ?? rows };
  }
  const levels = (level === undefined ? shelves.map((_, i) => i) : [level]).filter((i) => kind === "product" || i > 0);
  if (!levels.length) return { ok: false, rect, why: "The floor has no deck: click a level above it." };
  let next = rows;
  for (const i of levels) next = editShelf({ ...s, rows: next }, row.id, bay.z, i, kind === "product" ? { productId, cells: undefined } : { deck }) ?? next;
  return { ok: true, rect, rows: next };
}

/** What a click at this point of the floor would put there with the tool in hand. Nothing is changed. */
export function placeAt(s: Study, kind: PlaceKind, productId: string, at: { x: number; z: number; y?: number }): Placement {
  if (kind !== "bay" && kind !== "row" && kind !== "tunnel" && kind !== "guard") return placeOnBay(s, kind, productId, at);
  const b = s.building,
    rows = s.rows ?? [],
    under = rows.find((r) => { const o = boxOf(s, r); return at.x >= o.x0 && at.x <= o.x1 && at.z >= o.z0 && at.z <= o.z1; }),
    footprint = (r: RackRow) => boxOf(s, r);
  if (kind === "guard")
    return under
      ? { ok: true, rect: footprint(under), rows: rows.map((r) => (r === under ? { ...r, guards: true } : r)) }
      : { ok: false, why: "Click on a rack row to protect it." };
  if (kind === "tunnel") {
    const bay = under && !under.turned && layout(s).bays.find((x) => x.row === rows.indexOf(under) + 1 && at.z >= x.z && at.z <= x.z + x.depth);
    const tunnel = bay
      ? bayTunnel(s, [under!.id], { z0: bay.z, z1: bay.z + bay.depth })!
      : moveTunnel(s, { id: newId(), dir: "x" as const, x: 0, z: 0, length: 20, width: aisleOf(s), clear: PASSAGE }, at.x - 10, at.z - aisleOf(s) / 2);
    return { ok: true, rect: tunnelRect(tunnel), tunnels: [...(s.tunnels ?? []), tunnel] };
  }
  const spec = rowSpec(s, productId),
    product = s.products.find((p) => p.id === productId) ?? s.products[0],
    pallets = product.mode === "single" ? 1 : 2,
    length = spec.lengthOf(pallets),
    start: RackRow = { id: newId(), productId: product.id, x: at.x - spec.width / 2, z0: at.z - length / 2, z1: at.z + length / 2, ...(kind === "bay" ? { bay: pallets as 1 | 2 } : {}) };
  let row = snapMove(s, start, start.x, start.z0);
  // A whole row takes all the free length at this place.
  if (kind === "row") {
    const { min, max } = spanLimits(s, row);
    row = { ...row, z0: min, z1: max };
  }
  const rect = footprint(row);
  if (rowConflicts({ ...s, rows: [...rows, row] }).has(row.id)) return { ok: false, rect, why: "Another rack is there, or it leaves the floor." };
  if (kind === "bay" && collider(b)(row.x, row.z0, spec.width, row.z1 - row.z0)) return { ok: false, rect, why: "A building column is there." };
  return { ok: true, rect, rows: [...rows, row] };
}

/** The settings already given to one level of a bay. */
const shelfOf = (s: Study, row: RackRow, z0: number, level: number) =>
  row.edits?.find((e) => e.z >= z0 - 0.01 && e.z < z0 + rowSpec(s, row.productId).unit)?.shelves?.[level];

/** One pallet position of a level: a product, or "" to leave it empty. */
export function editCell(s: Study, rowId: string, z0: number, level: number, cell: number, productId: string): RackRow[] | null {
  const row = (s.rows ?? []).find((r) => r.id === rowId);
  return row ? editShelf(s, rowId, z0, level, { cells: { ...shelfOf(s, row, z0, level)?.cells, [cell]: productId } }) : null;
}

/** Something picked in a bay: the bay alone, one of its levels, or one pallet of a level. */
export type Pick = { rowId: string; z0: number; level: number | null; cell: number | null };
export const samePick = (a: Pick, b: Pick) => a.rowId === b.rowId && Math.abs(a.z0 - b.z0) < 0.01 && a.level === b.level && a.cell === b.cell;
const bayAt = (s: Study, rowId: string, z0: number) => {
  const index = (s.rows ?? []).findIndex((r) => r.id === rowId);
  return layout(s).bays.find((b) => b.row === index + 1 && Math.abs(b.z - z0) < 0.01);
};

/** A product (or "" for nothing) put on everything picked: the pallets, the levels, the bays. */
export function applyProduct(s: Study, picks: Pick[], productId: string): RackRow[] | null {
  let cur = s;
  for (const pick of picks) {
    const bay = bayAt(cur, pick.rowId, pick.z0);
    if (!bay) continue;
    const every = palletCells(bay).length,
      levels = pick.level !== null ? [pick.level] : bayShelves(bay, cur.products, cur.system).map((_, i) => i);
    for (const level of levels) {
      const rows = pick.cell !== null
        ? editCell(cur, pick.rowId, bay.z, level, pick.cell, productId)
        : editShelf(cur, pick.rowId, bay.z, level, productId ? { productId, cells: undefined } : { cells: Object.fromEntries(Array.from({ length: every }, (_, i) => [i, ""])) });
      if (rows) cur = { ...cur, rows };
    }
  }
  return cur.rows ?? null;
}

/** Everything picked taken out: the pallets emptied, then the levels (top ones first) and the bays removed. */
export function deletePicks(s: Study, picks: Pick[]): RackRow[] | null {
  let cur: Study = { ...s, rows: applyProduct(s, picks.filter((p) => p.cell !== null), "") ?? s.rows };
  const levels = picks.filter((p) => p.cell === null && p.level !== null).sort((a, b) => b.level! - a.level!);
  for (const pick of levels) {
    const bay = bayAt(cur, pick.rowId, pick.z0);
    const rows = bay && removeLevel(cur, pick.rowId, bay.z, pick.level!);
    if (rows) cur = { ...cur, rows };
  }
  for (const pick of picks.filter((p) => p.level === null)) {
    const bay = bayAt(cur, pick.rowId, pick.z0);
    if (bay) cur = { ...cur, rows: (cur.rows ?? []).map((r) => (r.id === pick.rowId ? removeBay(r, bay.z, bay.z + bay.depth) : r)) };
  }
  return cur.rows ?? null;
}

/** One level taken out of one bay: those above come down. The floor level is only emptied. */
export function removeLevel(s: Study, rowId: string, z0: number, level: number): RackRow[] | null {
  const rows = s.rows ?? [],
    index = rows.findIndex((r) => r.id === rowId),
    row = rows[index],
    bay = layout(s).bays.find((b) => b.row === index + 1 && Math.abs(b.z - z0) < 0.01);
  if (!row || !bay) return null;
  if (level === 0) return editBay(s, rowId, z0, { floor: false });
  if (bay.levels <= 1) return null;
  const unit = rowSpec(s, row.productId).unit,
    own = row.edits?.find((e) => e.z >= z0 - 0.01 && e.z < z0 + unit)?.shelves ?? {};
  const shelves: Record<number, Shelf> = {};
  for (const [key, shelf] of Object.entries(own)) {
    const k = Number(key);
    if (k < level) shelves[k] = shelf;
    // A level that comes down settles on the one under it.
    else if (k > level) shelves[k - 1] = { ...shelf, at: undefined };
  }
  return editBay(s, rowId, z0, { levels: bay.levels - 1, shelves });
}

/** One level of one bay changed. */
export function editShelf(s: Study, rowId: string, z0: number, level: number, change: Shelf): RackRow[] | null {
  const rows = s.rows ?? [],
    row = rows.find((r) => r.id === rowId);
  if (!row) return null;
  const unit = rowSpec(s, row.productId).unit,
    shelves = row.edits?.find((e) => e.z >= z0 - 0.01 && e.z < z0 + unit)?.shelves ?? {};
  return editBay(s, rowId, z0, { shelves: { ...shelves, [level]: { ...shelves[level], ...change } } });
}

/** A setting given to a whole row replaces the same setting of its bays. */
export const overBays = (row: RackRow, change: Partial<RackRow>): RackRow => {
  const next = { ...row, ...change },
    keys = (["bay", "levels", "floor"] as const).filter((k) => k in change);
  if (!row.edits || !keys.length) return next;
  return { ...next, edits: row.edits.map((e) => { const kept = { ...e }; for (const k of keys) delete kept[k]; return kept; }) };
};

/** A tunnel through the racking where the rows are: across the selected rows (or all), at the middle of their length. */
export function addTunnel(s: Study, rowIds: string[] = []): Tunnel {
  const b = s.building,
    rows = (s.rows ?? []).filter((r) => !rowIds.length || rowIds.includes(r.id)),
    aisle = aisleOf(s),
    // Picked rows get no margin: it would cut into the row standing back to back.
    margin = rowIds.length ? 0 : 1,
    boxes = rows.map((r) => boxOf(s, r)),
    x0 = rows.length ? Math.min(...boxes.map((r) => r.x0)) - margin : b.left,
    x1 = rows.length ? Math.max(...boxes.map((r) => r.x1)) + margin : b.width - b.right,
    z = rows.length ? (Math.min(...boxes.map((r) => r.z0)) + Math.max(...boxes.map((r) => r.z1))) / 2 : b.length / 2;
  // Picked rows are crossed exactly: rounding or a minimum length would reach the next row.
  const [x, length] = rowIds.length ? [x0, x1 - x0] : [round(x0), Math.max(6, round(x1 - x0))];
  return { id: newId(), dir: "x", x, z: round(z - aisle / 2), length, width: aisle, clear: PASSAGE };
}

const PASSAGE = 10;
/** A tunnel through exactly one bay, and through the same bay of the other rows given. */
export function bayTunnel(s: Study, rowIds: string[], bay: { z0: number; z1: number }): Tunnel | undefined {
  const rows = (s.rows ?? []).filter((r) => rowIds.includes(r.id) && !r.turned);
  if (!rows.length) return undefined;
  const x0 = Math.min(...rows.map((r) => r.x)),
    x1 = Math.max(...rows.map((r) => r.x + widthOf(s, r)));
  return { id: newId(), dir: "x", x: x0, z: bay.z0, length: x1 - x0, width: bay.z1 - bay.z0, clear: PASSAGE };
}

/** A tunnel dragged to (x, z): whole half-feet, kept inside the building. */
export function moveTunnel(s: Study, t: Tunnel, x: number, z: number): Tunnel {
  const r = tunnelRect({ ...t, x: 0, z: 0 }),
    b = s.building;
  return { ...t, x: Math.min(Math.max(round(x), 0), Math.max(0, b.width - r.x1)), z: Math.min(Math.max(round(z), 0), Math.max(0, b.length - r.z1)) };
}

/** An end of a row dragged to z: whole bays, and the whole free span when it is close (auto span). */
export function snapEnd(s: Study, row: RackRow, end: "start" | "end", z: number, snap = true) {
  const unit = rowSpec(s, row.productId).unit,
    { min, max } = spanLimits(s, row);
  if (end === "end") {
    let z1 = row.z0 + Math.max(1, Math.round((z - row.z0) / unit)) * unit;
    if (z1 > max || (snap && Math.abs(z - max) <= unit * 1.5)) z1 = max;
    return { ...row, z1: Math.max(row.z0 + unit, z1) };
  }
  let z0 = row.z1 - Math.max(1, Math.round((row.z1 - z) / unit)) * unit;
  if (z0 < min || (snap && Math.abs(z - min) <= unit * 1.5)) z0 = min;
  return { ...row, z0: Math.min(row.z1 - unit, z0) };
}

/** Every row stretched over the free span around it, rows in turn so that none takes the room of another. */
export function autoSpan(rows: RackRow[], s: Study): RackRow[] {
  const out = [...rows];
  out.forEach((row, i) => {
    const { min, max } = spanLimits({ ...s, rows: out }, row);
    out[i] = { ...row, z0: min, z1: max };
  });
  return out;
}

/** A row with no column in its way: all its bays can be placed. */
const clear = (s: Study, r: RackRow) => { const o = boxOf(s, r); return !collider(s.building)(o.x0, o.z0, o.x1 - o.x0, o.z1 - o.z0); };
/** Offsets to try for a copy beside a row: an aisle over, back to back, the other side, then a little further each time. */
const offsetsFor = (w: number, aisle: number) => {
  const near = [w + aisle, w, -(w + aisle), -w], far: number[] = [];
  for (let k = 1; k <= 30; k++) far.push(w + aisle + k * 0.5, -(w + aisle + k * 0.5));
  return [...near, ...far];
};

/** A new row of a product, where there is room: beside the others with an aisle between, over the whole free span. */
export function addRow(s: Study, productId: string): RackRow[] | undefined {
  const b = s.building,
    rows = s.rows ?? [],
    w = rowSpec(s, productId).width,
    unit = rowSpec(s, productId).unit,
    aisle = aisleOf(s),
    xs = [b.left, ...rows.filter((o) => !o.turned).flatMap((o) => offsetsFor(widthOf(s, o), aisle).map((off) => o.x + off + (off < 0 ? widthOf(s, o) - w : 0)))]
      .map((x) => round(x))
      .filter((x) => x >= b.left - 1e-6 && x + w <= b.width - b.right + 1e-6)
      .sort((a, c) => a - c);
  for (const x of xs) {
    const row: RackRow = { id: newId(), productId, x, z0: b.front, z1: b.front + unit },
      probe = { ...s, rows: [...rows, row] };
    if (rowConflicts(probe).has(row.id)) continue;
    const { min, max } = spanLimits(probe, row);
    if (max - min >= unit * 2 && clear(s, { ...row, z0: min, z1: max })) return [...rows, { ...row, z0: min, z1: max }];
  }
  return undefined;
}

/** The free place nearest to a row, anywhere on the floor, clear of the columns when there is one. */
function anywhere(s: Study, rows: RackRow[], src: RackRow): RackRow | undefined {
  const b = s.building,
    own = boxOf(s, src),
    w = own.x1 - own.x0,
    length = own.z1 - own.z0,
    others = rows.map((o) => boxOf(s, o)),
    spots: { x: number; z: number; far: number }[] = [];
  for (let x = b.left; x <= b.width - b.right - w + 1e-6; x += 1)
    for (let z = b.front; z <= b.length - b.back - length + 1e-6; z += 1)
      if (!others.some((o) => x < o.x1 - 1e-6 && x + w > o.x0 + 1e-6 && z < o.z1 - 1e-6 && z + length > o.z0 + 1e-6))
        spots.push({ x, z, far: Math.hypot(x - own.x0, z - own.z0) });
  spots.sort((a, c) => a.far - c.far);
  const columns = collider(b),
    spot = spots.find((p) => !columns(p.x, p.z, w, length)) ?? spots[0];
  return spot && { ...shiftWorld(src, spot.x - own.x0, spot.z - own.z0), id: newId() };
}

/** Copies of rows, each next to the one it copies: an aisle over, then back to back, then the other side.
 *  Returns the new rows, or undefined when a copy has no room. */
export function duplicateRows(s: Study, ids: string[], copies = 1): { rows: RackRow[]; added: string[] } | undefined {
  const aisle = aisleOf(s);
  let rows = [...(s.rows ?? [])];
  const added: string[] = [];
  let sources = rows.filter((r) => ids.includes(r.id));
  for (let n = 0; n < copies; n++) {
    const made: RackRow[] = [];
    for (const src of sources) {
      const w = widthOf(s, src);
      const free = (c: RackRow) => !rowConflicts({ ...s, rows: [...rows, ...made, c] }).has(c.id);
      const tries = offsetsFor(w, aisle).map((o) => ({ ...src, id: newId(), x: round(src.x + o) }));
      const place = tries.find((c) => free(c) && clear(s, c)) ?? tries.find(free) ?? anywhere(s, [...rows, ...made], src);
      if (!place) return undefined;
      made.push(place);
    }
    rows = [...rows, ...made];
    added.push(...made.map((r) => r.id));
    sources = made;
  }
  return { rows, added };
}

/** Rows copied by a displacement typed in feet (dx towards the right wall, dz towards the back wall), as AutoCAD's
 *  Copy with a displacement. Undefined when a copy would overlap a row or leave the floor. */
export function copyRowsBy(s: Study, ids: string[], dx: number, dz: number): { rows: RackRow[]; added: string[] } | undefined {
  const made = (s.rows ?? []).filter((r) => ids.includes(r.id)).map((r) => ({ ...shiftWorld(r, dx, dz), id: newId() })),
    rows = [...(s.rows ?? []), ...made],
    bad = rowConflicts({ ...s, rows });
  return made.length && !made.some((m) => bad.has(m.id)) ? { rows, added: made.map((m) => m.id) } : undefined;
}

export type Mirrored = { rows: RackRow[]; ids: string[] } | { why: string };

/** Rows mirrored, as AutoCAD's Mirror. `axis` "x" turns them left to right, "z" front to back. The line of the mirror is
 *  the middle of the selection (the rows flip where they stand), or the middle of the building; with `keep` the originals
 *  stay and the line is the far edge of the selection, so that the mirrored copies stand beside them. */
export function mirrorRows(s: Study, ids: string[], axis: "x" | "z", about: "selection" | "building", keep: boolean): Mirrored {
  const all = s.rows ?? [],
    picked = all.filter((r) => ids.includes(r.id)),
    b = s.building;
  if (!picked.length) return { why: "Select the rows to mirror." };
  if (picked.some((r) => r.turned)) return { why: "A turned row is not mirrored: turn it back first." };
  const lo = Math.min(...picked.map((r) => (axis === "x" ? r.x : r.z0))),
    hi = Math.max(...picked.map((r) => (axis === "x" ? r.x + widthOf(s, r) : r.z1)));
  // The sum of two mirrored positions: where a point at p goes is `sum - p`.
  const sum = about === "building" ? (axis === "x" ? b.width : b.length) : keep ? 2 * hi : lo + hi;
  const old = layout(s).bays;
  const flipped: RackRow[] = [];
  for (const row of picked) {
    const index = all.indexOf(row);
    if (axis === "x") {
      flipped.push({ ...row, id: keep ? newId() : row.id, x: sum - row.x - widthOf(s, row) });
      continue;
    }
    const bays = old.filter((x) => x.row === index + 1);
    if (!bays.length) return { why: `${rowName(all, index)} has no bay to mirror.` };
    // A row without settings is flipped as it stands: its bays are laid again from the new start. One with settings
    // is flipped on its bays, so that each setting can follow its bay.
    const z0 = row.edits?.length ? sum - Math.max(...bays.map((x) => x.z + x.depth)) : sum - row.z1,
      z1 = row.edits?.length ? sum - Math.min(...bays.map((x) => x.z)) : sum - row.z0;
    const unit = rowSpec(s, row.productId).unit;
    // What was set on a bay goes to the bay that takes its place, found by the point inside its first pallet.
    const edits = (row.edits ?? []).map((e) => {
      const bay = bays.find((x) => e.z >= x.z - 1e-6 && e.z < x.z + x.depth + 1e-6);
      return bay ? { ...e, z: sum - (bay.z + bay.depth) + unit / 2 } : null;
    });
    if (edits.some((e) => !e)) return { why: `${rowName(all, index)} has a setting outside its bays: mirror it left to right.` };
    flipped.push({
      ...row,
      id: keep ? newId() : row.id,
      z0, z1,
      ...(row.gaps ? { gaps: row.gaps.map((g) => ({ ...g, z0: sum - g.z1, z1: sum - g.z0 })) } : {}),
      ...(row.edits ? { edits: edits as NonNullable<(typeof edits)[number]>[] } : {}),
      ...(row.frames ? { frames: row.frames.map((f) => ({ ...f, z: sum - f.z })) } : {}),
    });
  }
  let rows = keep ? [...all, ...flipped] : all.map((r) => flipped.find((f) => f.id === r.id) ?? r);
  const made = flipped.map((r) => r.id),
    bad = rowConflicts({ ...s, rows });
  const refused = made.find((id) => bad.has(id));
  if (refused) return { why: `Not mirrored. ${bad.get(refused)}` };
  if (axis === "z") {
    // A row with settings keeps them on the bays that take the place of theirs: the bays are laid again from the new
    // start, so each one is given the width of the bay it mirrors. Around columns that cannot always be done.
    for (const [i, row] of picked.entries()) {
      if (!row.edits?.length) continue;
      const id = flipped[i].id,
        was = old.filter((x) => x.row === all.indexOf(row) + 1),
        unit = rowSpec(s, row.productId).unit;
      const mine = (r: RackRow[]) => r.findIndex((x) => x.id === id) + 1;
      rows = rows.map((r) => (r.id === id ? { ...r, edits: [] } : r));
      for (let j = 0; j < was.length; j++) {
        const from = was[was.length - 1 - j],
          setting = (row.edits ?? []).find((e) => e.z >= from.z - 1e-6 && e.z < from.z + from.depth + 1e-6);
        let now = layout({ ...s, rows }).bays.filter((x) => x.row === mine(rows))[j];
        if (!now || Math.abs(now.z - (sum - (from.z + from.depth))) > 0.06) return { why: `${rowName(all, all.indexOf(row))} has bays set one by one that do not fall the same way end to end (columns, gaps): mirror it left to right.` };
        const wider = Math.abs(now.depth - from.depth) > 0.01;
        if (!setting && !wider) continue;
        const edit = { ...setting, z: now.z + unit / 2, ...(wider ? { bay: from.palletsAcross as 1 | 2 | 3 } : {}) };
        rows = rows.map((r) => (r.id === id ? { ...r, edits: [...(r.edits ?? []), edit] } : r));
        now = layout({ ...s, rows }).bays.filter((x) => x.row === mine(rows))[j];
        if (!now || Math.abs(now.depth - from.depth) > 0.01) return { why: `${rowName(all, all.indexOf(row))} cannot be flipped end to end here: mirror it left to right.` };
      }
    }
    const bad2 = rowConflicts({ ...s, rows });
    const refused2 = made.find((id) => bad2.has(id));
    if (refused2) return { why: `Not mirrored. ${bad2.get(refused2)}` };
  }
  return { rows, ids: made };
}

/** Rows turned a quarter round about the middle of the selection, as AutoCAD's Rotate by 90°: a row running along the
 *  building turns to run across it, and a turned one runs along it again. The group is kept on the floor when it fits there. */
export function turnRows(s: Study, ids: string[]): Mirrored {
  const all = s.rows ?? [],
    picked = all.filter((r) => ids.includes(r.id)),
    b = s.building;
  if (!picked.length) return { why: "Select the rows to turn." };
  const boxes = picked.map((r) => boxOf(s, r)),
    cx = (Math.min(...boxes.map((o) => o.x0)) + Math.max(...boxes.map((o) => o.x1))) / 2,
    cz = (Math.min(...boxes.map((o) => o.z0)) + Math.max(...boxes.map((o) => o.z1))) / 2;
  // A row running along the building turns anticlockwise on the plan, a turned one clockwise: the row keeps its direction from its start to its end.
  const turned = picked.map((r, i) => {
    const o = boxes[i];
    return r.turned
      ? { x0: cx - (o.z1 - cz), x1: cx - (o.z0 - cz), z0: cz + (o.x0 - cx), z1: cz + (o.x1 - cx) }
      : { x0: cx + (o.z0 - cz), x1: cx + (o.z1 - cz), z0: cz - (o.x1 - cx), z1: cz - (o.x0 - cx) };
  });
  const lo = { x: Math.min(...turned.map((o) => o.x0)), z: Math.min(...turned.map((o) => o.z0)) },
    hi = { x: Math.max(...turned.map((o) => o.x1)), z: Math.max(...turned.map((o) => o.z1)) },
    pull = (low: number, high: number, min: number, max: number) => (low < min ? min - low : high > max ? max - high : 0),
    dx = pull(lo.x, hi.x, b.left, b.width - b.right),
    dz = pull(lo.z, hi.z, b.front, b.length - b.back);
  const next = all.map((r) => {
    const i = picked.indexOf(r);
    if (i < 0) return r;
    const o = turned[i], x0 = o.x0 + dx, x1 = o.x1 + dx, z0 = o.z0 + dz, rounded = (n: number) => Math.round(n * 1000) / 1000;
    // Back to running along the building: x is the start across, z0..z1 the length. Turned: they swap.
    return r.turned
      ? { ...shiftRow(r, rounded(z0) - r.z0), x: rounded(x0), z1: rounded(z0) + (r.z1 - r.z0), turned: undefined }
      : { ...shiftRow(r, rounded(x0) - r.z0), x: rounded(z0), z1: rounded(x0) + (r.z1 - r.z0), turned: true };
  }).map((r) => (r.turned === undefined ? (({ turned: _t, ...rest }) => rest)(r as RackRow & { turned?: undefined }) : r)) as RackRow[];
  const bad = rowConflicts({ ...s, rows: next }),
    refused = ids.find((id) => bad.has(id));
  return refused ? { why: `Not turned. ${bad.get(refused)}` } : { rows: next, ids };
}

/** A polar array of rows, as AutoCAD's: copies of the rows turned about a centre by a quarter, a half, three quarters of a
 *  round (rows stay square to the walls, so the step is 90°). The centre is the middle of the building or of the selection. */
export function polarRows(s: Study, ids: string[], about: "selection" | "building", copies: number): Mirrored {
  const all = s.rows ?? [],
    picked = all.filter((r) => ids.includes(r.id)),
    b = s.building;
  if (!picked.length) return { why: "Select the rows to copy round." };
  if (!Number.isInteger(copies) || copies < 1 || copies > 3) return { why: "Make 1, 2 or 3 copies: they stand 90° apart." };
  const boxes = picked.map((r) => boxOf(s, r)),
    cx = about === "building" ? b.width / 2 : (Math.min(...boxes.map((o) => o.x0)) + Math.max(...boxes.map((o) => o.x1))) / 2,
    cz = about === "building" ? b.length / 2 : (Math.min(...boxes.map((o) => o.z0)) + Math.max(...boxes.map((o) => o.z1))) / 2,
    rounded = (n: number) => Math.round(n * 1000) / 1000,
    // a quarter turn anticlockwise on the plan
    quarter = (o: { x0: number; x1: number; z0: number; z1: number }) => ({ x0: cx + (o.z0 - cz), x1: cx + (o.z1 - cz), z0: cz - (o.x1 - cx), z1: cz - (o.x0 - cx) });
  const made: RackRow[] = [];
  for (let k = 1; k <= copies; k++) {
    for (const [i, row] of picked.entries()) {
      let o = boxes[i],
        along: [number, number] = row.turned ? [1, 0] : [0, 1];
      for (let q = 0; q < k; q++) {
        o = quarter(o);
        along = [along[1], -along[0]];
      }
      const turned = !!row.turned !== (k % 2 === 1),
        runs: [number, number] = turned ? [1, 0] : [0, 1],
        same = along[0] === runs[0] && along[1] === runs[1];
      if (!same && (row.gaps?.length || row.edits?.length || row.frames?.length))
        return { why: `${rowName(all, all.indexOf(row))} has gaps or bays set one by one that would run the other way round at ${k * 90}°: use 90° or 270° the other way, or clear them first.` };
      const start = turned ? o.x0 : o.z0,
        // A row run the other way round is laid again from its new start: it keeps its length.
        shifted = shiftRow(row, rounded(start) - row.z0),
        { turned: _t, ...plain } = shifted;
      made.push({ ...plain, id: newId(), x: rounded(turned ? o.z0 : o.x0), z1: rounded(start) + (row.z1 - row.z0), ...(turned ? { turned: true } : {}) });
    }
  }
  const rows = [...all, ...made],
    bad = rowConflicts({ ...s, rows }),
    refused = made.find((r) => bad.has(r.id));
  return refused ? { why: `No copies. ${bad.get(refused.id)}` } : { rows, ids: made.map((r) => r.id) };
}

export { rowConflicts, rowSpec };

/** Whom a change of the row menu applies to. */
export type Scope = "row" | "selected" | "product" | "all";
export function scopeIds(s: Study, rowId: string, selected: string[], scope: Scope): string[] {
  const rows = s.rows ?? [],
    row = rows.find((r) => r.id === rowId);
  if (!row) return [];
  if (scope === "all") return rows.map((r) => r.id);
  if (scope === "product") return rows.filter((r) => r.productId === row.productId).map((r) => r.id);
  if (scope === "selected" && selected.includes(rowId)) return selected;
  return [rowId];
}

const FLUE = 1;
/** A block drawn on the floor: rows running along the building, an aisle between them (or in back-to-back pairs, a flue between them). */
export type BlockSpec = { productId: string; aisle: number; paired: boolean; count: number };
export function blockRows(s: Study, rect: { x0: number; z0: number; x1: number; z1: number }, spec: BlockSpec): RackRow[] {
  const b = s.building,
    { width: w, unit, overhang } = rowSpec(s, spec.productId),
    x0 = Math.max(b.left, round(Math.min(rect.x0, rect.x1))),
    x1 = Math.min(b.width - b.right, Math.max(rect.x0, rect.x1)),
    z0 = Math.max(b.front, round(Math.min(rect.z0, rect.z1))),
    zEnd = Math.min(b.length - b.back, Math.max(rect.z0, rect.z1)),
    bays = Math.floor((zEnd - z0) / unit);
  if (bays < 1) return [];
  const z1 = z0 + bays * unit,
    out: RackRow[] = [],
    existing = s.rows ?? [];
  let x = x0;
  for (let i = 0; x + w <= x1 + 1e-6 && (!spec.count || i < spec.count); i++) {
    const row: RackRow = { id: newId(), productId: spec.productId, x, z0, z1 };
    if (!rowConflicts({ ...s, rows: [...existing, ...out, row] }).has(row.id)) out.push(row);
    // Back to back: the second row of a pair touches the first; the aisle follows the pair.
    x += w + (spec.paired && i % 2 === 0 ? FLUE : spec.aisle + 2 * overhang);
  }
  return out;
}

/** The free distance from a row to what faces it on each side: the next row, or the wall clearance. */
export function sideGaps(s: Study, row: RackRow) {
  const b = s.building,
    w = widthOf(s, row),
    t = !!row.turned,
    across = (r: ReturnType<typeof boxOf>) => (t ? [r.z0, r.z1] : [r.x0, r.x1]),
    along = (r: ReturnType<typeof boxOf>) => (t ? [r.x0, r.x1] : [r.z0, r.z1]),
    beside = (s.rows ?? []).filter((o) => o.id !== row.id).map((o) => ({ id: o.id, box: boxOf(s, o) })).filter((o) => along(o.box)[0] < row.z1 - 1e-6 && along(o.box)[1] > row.z0 + 1e-6);
  let left = { edge: t ? b.front : b.left, id: undefined as string | undefined },
    right = { edge: t ? b.length - b.back : b.width - b.right, id: undefined as string | undefined };
  for (const o of beside) {
    const [near, far] = across(o.box);
    if (far <= row.x + 1e-6 && far > left.edge) left = { edge: far, id: o.id };
    if (near >= row.x + w - 1e-6 && near < right.edge) right = { edge: near, id: o.id };
  }
  return { left: { ...left, gap: row.x - left.edge }, right: { ...right, gap: right.edge - (row.x + w) } };
}

/** The row moved so that one side has the asked distance; undefined when it would not fit there. */
export function setSideGap(s: Study, row: RackRow, side: "left" | "right", gap: number): RackRow | undefined {
  if (!Number.isFinite(gap) || gap < 0) return undefined;
  const near = sideGaps(s, row)[side],
    x = side === "left" ? near.edge + gap : near.edge - gap - widthOf(s, row),
    moved = { ...row, x };
  return rowConflicts({ ...s, rows: (s.rows ?? []).map((r) => (r.id === row.id ? moved : r)) }).has(row.id) ? undefined : moved;
}

/** A guide line on the floor: what a row is lined up with, or the gap it keeps. */
export type Guide = { x0: number; z0: number; x1: number; z1: number; label?: string };

/** What the selected rows are lined up with: walls, edges of other rows, the aisle kept, a column between two rows. */
export function snapGuides(s: Study, ids: string[]): Guide[] {
  const b = s.building,
    rows = s.rows ?? [],
    aisle = aisleOf(s),
    half = b.columnWidth / 2 + b.columnGap,
    lines = buildingResult(b).columns.filter((c) => c.z === 0).map((c) => c.x),
    out: Guide[] = [],
    same = (a: number, c: number) => Math.abs(a - c) < 0.02;
  for (const r of rows.filter((x) => ids.includes(x.id) && !x.turned)) {
    const w = widthOf(s, r);
    if (same(r.x, b.left)) out.push({ x0: b.left, z0: r.z0, x1: b.left, z1: r.z1, label: "wall" });
    if (same(r.x + w, b.width - b.right)) out.push({ x0: b.width - b.right, z0: r.z0, x1: b.width - b.right, z1: r.z1, label: "wall" });
    if (same(r.z0, b.front)) out.push({ x0: r.x, z0: b.front, x1: r.x + w, z1: b.front, label: "wall" });
    if (same(r.z1, b.length - b.back)) out.push({ x0: r.x, z0: b.length - b.back, x1: r.x + w, z1: b.length - b.back, label: "wall" });
    for (const c of lines) {
      if (same(r.x + w + half, c)) out.push({ x0: c, z0: r.z0, x1: c, z1: r.z1, label: "column" });
      if (same(r.x - half, c)) out.push({ x0: c, z0: r.z0, x1: c, z1: r.z1, label: "column" });
    }
    for (const o of rows.filter((x) => !ids.includes(x.id) && !x.turned)) {
      const ow = widthOf(s, o),
        over = r.z0 < o.z1 - 1e-6 && r.z1 > o.z0 + 1e-6,
        z0 = Math.min(r.z0, o.z0),
        z1 = Math.max(r.z1, o.z1);
      if (over) {
        for (const [edge, from] of [[r.x, o.x + ow], [o.x, r.x + w]] as const) {
          const gap = edge - from;
          if (same(gap, 0)) out.push({ x0: edge, z0, x1: edge, z1, label: "flush" });
          else if (same(gap, aisle)) out.push({ x0: from, z0: Math.max(r.z0, o.z0), x1: edge, z1: Math.max(r.z0, o.z0), label: `aisle ${aisle} ft` });
        }
      }
      if (r.x < o.x + ow - 1e-6 && r.x + w > o.x + 1e-6) {
        if (same(r.z0, o.z1)) out.push({ x0: Math.min(r.x, o.x), z0: r.z0, x1: Math.max(r.x + w, o.x + ow), z1: r.z0, label: "flush" });
        if (same(r.z1, o.z0)) out.push({ x0: Math.min(r.x, o.x), z0: r.z1, x1: Math.max(r.x + w, o.x + ow), z1: r.z1, label: "flush" });
      }
      for (const [a, c] of [[r.z0, o.z0], [r.z1, o.z1]] as const) if (same(a, c) && over) out.push({ x0: Math.min(r.x, o.x), z0: a, x1: Math.max(r.x + w, o.x + ow), z1: a, label: "aligned" });
    }
  }
  return out;
}

/** The rows a rectangle picks, AutoCAD style: drawn from the left, only the rows inside it; from the right, every row it touches. */
export function rowsInBox(s: Study, box: { x0: number; z0: number; x1: number; z1: number }): string[] {
  const crossing = box.x1 < box.x0,
    x0 = Math.min(box.x0, box.x1),
    x1 = Math.max(box.x0, box.x1),
    z0 = Math.min(box.z0, box.z1),
    z1 = Math.max(box.z0, box.z1);
  return (s.rows ?? [])
    .filter((r) => {
      const o = boxOf(s, r);
      return crossing ? o.x0 < x1 && o.x1 > x0 && o.z0 < z1 && o.z1 > z0 : o.x0 >= x0 && o.x1 <= x1 && o.z0 >= z0 && o.z1 <= z1;
    })
    .map((r) => r.id);
}

/** Two neighbouring rows set apart so that a column stands between them: the column line closest to the pair, its
 *  clearance on each side. Undefined when the two are not side by side, or when they would not fit there. */
export function straddleColumn(s: Study, ids: string[]): RackRow[] | undefined {
  const rows = s.rows ?? [],
    pair = rows.filter((r) => ids.includes(r.id));
  if (pair.length !== 2 || pair.some((r) => r.turned)) return undefined;
  const [a, c] = pair[0].x <= pair[1].x ? pair : [pair[1], pair[0]],
    wa = widthOf(s, a),
    b = s.building,
    half = b.columnWidth / 2 + b.columnGap,
    middle = (a.x + wa + c.x) / 2,
    lines = buildingResult(b).columns.filter((x) => x.z === 0).map((x) => x.x),
    line = lines.reduce((best, x) => (Math.abs(x - middle) < Math.abs(best - middle) ? x : best), Infinity);
  if (!Number.isFinite(line)) return undefined;
  const next = rows.map((r) => (r.id === a.id ? { ...r, x: line - half - wa } : r.id === c.id ? { ...r, x: line + half } : r)),
    bad = rowConflicts({ ...s, rows: next });
  return ids.some((id) => bad.has(id)) ? undefined : next;
}
