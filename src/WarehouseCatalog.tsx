import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { productColors } from "./warehouse-preview";
import { decked, type Study } from "./warehouse-study";
import type { PlaceKind } from "./warehouse-design";
import type { RowDesigner } from "./WarehouseDesignPanel";

const POST = "#4b5a9a",
  BEAM = "#e8890c",
  NEW = "#2fa84f";

/** A small drawing of a rack bay, with what the tile adds or changes. */
function Bay({ x = 6, w = 36, children, faded = false }: { x?: number; w?: number; children?: ReactNode; faded?: boolean }) {
  return (
    <g opacity={faded ? 0.45 : 1}>
      {[x, x + w].map((px) => <path key={px} d={`M${px} 6V34`} stroke={POST} strokeWidth="2" />)}
      {[14, 25].map((y) => <path key={y} d={`M${x} ${y}H${x + w}`} stroke={BEAM} strokeWidth="2.5" />)}
      {children}
    </g>
  );
}
const plus = (x: number, y: number) => <path d={`M${x - 4} ${y}h8M${x} ${y - 4}v8`} stroke={NEW} strokeWidth="2.2" />;
const minus = (x: number, y: number) => <path d={`M${x - 4} ${y}h8`} stroke="#c0392b" strokeWidth="2.4" />;
const box = (x: number, y: number, color: string) => <rect x={x} y={y} width="10" height="8" fill={color} stroke="#0003" />;

const PICTURES: Record<string, ReactNode> = {
  bay: <Bay>{plus(24, 20)}</Bay>,
  row: <><Bay x={3} w={14} /><Bay x={17} w={14} /><Bay x={31} w={14} /></>,
  block: <><path d="M5 8h38M5 15h38M5 25h38M5 32h38" stroke={POST} strokeWidth="4" strokeDasharray="8 2" /></>,
  "level-add": <Bay>{plus(24, 8)}</Bay>,
  "level-remove": <Bay>{minus(24, 8)}</Bay>,
  "bay-remove": <Bay faded><path d="M14 10l20 20M34 10L14 30" stroke="#c0392b" strokeWidth="2.6" /></Bay>,
  tunnel: <><Bay x={3} w={14} /><Bay x={31} w={14} /><path d="M17 10h14" stroke={BEAM} strokeWidth="2.5" /><path d="M19 34V19h10v15" fill="none" stroke={NEW} strokeWidth="1.8" strokeDasharray="3 2" /></>,
  guard: <Bay><path d="M3 34v-9h6v9M39 34v-9h6v9" fill="#f2b705" stroke="#7a5b00" /></Bay>,
  "deck-mesh": <Bay><path d="M8 22h32M12 20v4M17 20v4M22 20v4M27 20v4M32 20v4M37 20v4" stroke={NEW} strokeWidth="1.4" /></Bay>,
  "deck-solid": <Bay><rect x="8" y="20" width="32" height="4" fill={NEW} /></Bay>,
  "deck-bars": <Bay><path d="M11 22h9M28 22h9" stroke={NEW} strokeWidth="3" /></Bay>,
  "deck-none": <Bay />,
};

type Tile = { kind: PlaceKind | "block"; text: string; hint: string; productId?: string; color?: string };

/** The elements of a layout, as pictures: pick one, then click in the warehouse. */
export default function Catalog({ designer: d, study }: { designer: RowDesigner; study: Study }) {
  const [open, setOpen] = useState(true);
  const groups: [string, Tile[]][] = [
    ["Racking", [
      { kind: "bay", text: "Bay", hint: "Place one rack bay" },
      { kind: "row", text: "Row", hint: "Place a row over the free length" },
      { kind: "block", text: "Block", hint: "Draw a zone and fill it with rows" },
      { kind: "level-add", text: "Add level", hint: "Click a bay to add a level" },
      { kind: "level-remove", text: "Remove level", hint: "Click a bay to take its top level off" },
      { kind: "bay-remove", text: "Remove bay", hint: "Click a bay to take it out" },
    ]],
    ["Products", study.products.map((p, i) => ({ kind: "product" as const, productId: p.id, color: productColors[i % 4], text: p.name, hint: `Put ${p.name} on a level` }))],
    ...(decked(study.system) ? ([
      ["Decks", [
        { kind: "deck-mesh", text: "Wire mesh", hint: "Wire mesh deck on a level" },
        { kind: "deck-solid", text: "Solid deck", hint: "Solid deck on a level" },
        { kind: "deck-bars", text: "Pallet supports", hint: "Pallet supports on a level" },
        { kind: "deck-none", text: "Beams only", hint: "Nothing between the beams" },
      ]],
    ] as [string, Tile[]][]) : []),
    ["Passages and protection", [
      { kind: "tunnel", text: "Tunnel", hint: "Open a passage under the racking" },
      { kind: "guard", text: "Row guard", hint: "Protectors at both ends of a row" },
    ]],
  ];
  const held = (t: Tile) =>
    t.kind === "block" ? !!d.block : d.place?.kind === t.kind && (t.kind !== "product" || d.productHeld === t.productId);
  return (
    <div className="study-catalog" data-open={open}>
      <button type="button" className="study-catalog-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Catalog
      </button>
      {open && groups.map(([title, tiles]) => (
        <section key={title}>
          <h5>{title}</h5>
          <div>
            {tiles.map((t) => (
              <button key={`${t.kind}-${t.productId ?? ""}`} type="button" title={t.hint} aria-pressed={held(t)}
                onClick={() => (t.kind === "block" ? (d.block ? d.setBlock(null) : d.startBlock()) : d.hold(t.kind, t.productId))}>
                <svg viewBox="0 0 48 40" aria-hidden="true">
                  {t.color ? <Bay>{box(11, 16, t.color)}{box(27, 16, t.color)}</Bay> : PICTURES[t.kind]}
                </svg>
                <span>{t.text}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
