import { trucks, type Zone, type ZoneKind } from "../../warehouse-study.ts";
import { applications, withApplication } from "./applications.ts";
import { proposeGrid, SIZE, sizeFromArea } from "./building.ts";
import { withElevation } from "./elevation.ts";
import { readNeed } from "./need.ts";
import { shareTarget, shiftsOf } from "./operation.ts";
import type { Operation, Saved } from "./types.ts";
import { addZone, besideDocks, fitZone, zoneNames } from "./zones.ts";

type Change = { says: string; apply: (s: Saved) => Saved };
export type Asked = { says: string[]; apply: (s: Saved) => Saved };

const NUMBER = String.raw`(\d[\d,]*(?:\.\d+)?)`;
const num = (text: string) => Number(text.replace(/,/g, ""));
const fmt = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });
const operation = (values: Partial<Operation>) => (s: Saved): Saved => {
  const next = { ...s.lite.operation, ...values };
  return { ...s, study: { ...s.study, shifts: shiftsOf(next, s.study.shifts[0]?.hours || undefined) }, lite: { ...s.lite, operation: next } };
};
const building = (size: { length?: number; width?: number; height?: number }) => (s: Saved): Saved => {
  const next = { ...s.study.building, ...size };
  if (!s.lite.confirmed.grid && (size.length || size.width)) Object.assign(next, proposeGrid(next).values);
  return {
    ...s,
    study: { ...s.study, building: next, zones: s.study.zones?.map((z) => fitZone(z, next)), products: size.height ? s.study.products.map((p) => withElevation(p, next.height)) : s.study.products },
    lite: { ...s.lite, confirmed: { ...s.lite.confirmed, building: true } },
  };
};
const area = (kind: ZoneKind, sqft?: number) => (s: Saved): Saved => {
  const b = s.study.building, zones = s.study.zones ?? [],
    here = zones.find((z) => z.kind === kind) ?? addZone(kind, zones, b);
  if (!here) return s;
  const zone: Zone = sqft ? fitZone({ ...here, width: sqft / here.length }, b) : here;
  return { ...s, study: { ...s.study, zones: [...zones.filter((z) => z.id !== zone.id), zone] }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, zones: true } } };
};
const byDocks = (kind: ZoneKind) => (s: Saved): Saved => {
  const next = area(kind)(s), zones = next.study.zones ?? [];
  return { ...next, study: { ...next.study, zones: zones.map((z) => (z.kind === kind ? besideDocks(z, zones, next.study.building) : z)) } };
};
const aisle = (width: number) => (s: Saved): Saved => {
  const { aisle: _, ...study } = s.study;
  return { ...s, study: width === trucks.find((t) => t.id === study.truck)?.aisle ? study : { ...study, aisle: width } };
};
const SYSTEMS: [RegExp, (typeof applications)[number]["id"]][] = [
  [/\b(very narrow aisle|vna)\b/i, "vna"],
  [/\bdouble[- ]deep\b/i, "double-deep"],
  [/\b(counter ?balanced?|sit[- ]down)\b/i, "selective-counter"],
  [/\b(single )?reach( truck)?\b/i, "selective-reach"],
];
const ZONES: Record<string, ZoneKind> = { office: "office", offices: "office", staging: "staging", picking: "picking", packing: "packing", mechanical: "mechanical", electrical: "mechanical" };

/** One request in plain words, at any step: what it would change is said first, and nothing changes before it is
 *  accepted. Plain rules read it, in the browser; what they do not know is not guessed. */
export function ask(text: string, saved: Saved): Asked | undefined {
  const changes: Change[] = [];
  let rest = text;
  /** Takes what it understood out of the text, so that the same figure is never read twice. */
  const take = (pattern: RegExp, read: (m: RegExpMatchArray) => Change | undefined) => {
    const m = rest.match(pattern), change = m && read(m);
    if (!m || !change) return;
    changes.push(change);
    rest = rest.replace(m[0], " ; ");
  };
  const inside = (v: number) => v >= SIZE.least && v <= SIZE.most;

  take(/\b(new|existing)\s+(building|warehouse)\b/i, (m) => { const kind = m[1].toLowerCase() as "new" | "existing"; return { says: `${kind === "new" ? "New" : "Existing"} building`, apply: (s) => ({ ...s, lite: { ...s.lite, kind } }) }; });
  take(new RegExp(`${NUMBER}\\s*(?:ft|feet|')?\\s*(?:x|×|by)\\s*${NUMBER}\\s*(?:ft|feet|')`, "i"), (m) => {
    const a = num(m[1]), c = num(m[2]), length = Math.max(a, c), width = Math.min(a, c);
    return inside(length) && inside(width) ? { says: `Building of ${fmt(length)} × ${fmt(width)} ft`, apply: building({ length, width }) } : undefined;
  });
  for (const word of Object.keys(ZONES)) {
    const kind = ZONES[word];
    take(new RegExp(`\\b${word}\\b(?: area| zone)? (?:next to|near|beside|by) the docks?\\b`, "i"), () => ({ says: `${zoneNames[kind]} next to the docks`, apply: byDocks(kind) }));
    take(new RegExp(`${NUMBER}\\s*(?:sq\\.? ?ft|sqft|square feet)\\s*(?:of |for (?:the )?)?${word}\\b|\\b${word}\\s*(?:area |zone )?(?:of |is |at )?${NUMBER}\\s*(?:sq\\.? ?ft|sqft|square feet)`, "i"), (m) => { const sqft = num(m[1] ?? m[2]); return { says: `${zoneNames[kind]}: ${fmt(sqft)} sqft`, apply: area(kind, sqft) }; });
    take(new RegExp(`\\badd (?:an? )?${word}\\b(?: area| zone| room)?`, "i"), () => ({ says: `Add an area: ${zoneNames[kind]}`, apply: area(kind) }));
  }
  take(new RegExp(`${NUMBER}\\s*(k)?\\s*(?:sq\\.? ?ft|sqft|square feet)`, "i"), (m) => {
    const sqft = num(m[1]) * (m[2] ? 1000 : 1);
    return sqft >= SIZE.least ** 2 && sqft <= SIZE.most ** 2 ? { says: `Building of ${fmt(sqft)} sqft`, apply: building(sizeFromArea(sqft)) } : undefined;
  });
  take(new RegExp(`${NUMBER}\\s*(?:ft|feet|')\\s*(?:of )?(?:clear|high|ceiling|height)(?: height)?|(?:clear height|ceiling)\\s*(?:of |is )?${NUMBER}\\s*(?:ft|feet|')`, "i"), (m) => {
    const height = num(m[1] ?? m[2]);
    return height >= 10 && height <= 80 ? { says: `Clear height of ${fmt(height)} ft`, apply: building({ height }) } : undefined;
  });
  take(new RegExp(`${NUMBER}\\s*(?:dock )?doors?\\b|${NUMBER}\\s*docks?\\b`, "i"), (m) => { const dockDoors = num(m[1] ?? m[2]); return dockDoors <= 200 ? { says: `${dockDoors} dock doors`, apply: operation({ dockDoors }) } : undefined; });
  take(new RegExp(`${NUMBER}\\s*(?:pallets? )?(?:in|inbound|received)(?: a day| per day|/day)?\\b(?! *(?:high|wide|deep|x))`, "i"), (m) => (/pallet|day|inbound|received/i.test(m[0]) ? { says: `${fmt(num(m[1]))} pallets in a day`, apply: operation({ inbound: num(m[1]) }) } : undefined));
  take(new RegExp(`${NUMBER}\\s*(?:pallets? )?(?:out|outbound|shipped)(?: a day| per day|/day)?\\b`, "i"), (m) => ({ says: `${fmt(num(m[1]))} pallets out a day`, apply: operation({ outbound: num(m[1]) }) }));
  take(new RegExp(`${NUMBER}\\s*(?:skus?|different products)\\b`, "i"), (m) => ({ says: `${fmt(num(m[1]))} different products`, apply: operation({ skus: num(m[1]) }) }));
  take(/\b(3pl|third[- ]party)\b/i, () => ({ says: "Third-party logistics", apply: operation({ type: "3pl" }) }));
  take(/\bfood\b/i, () => ({ says: "Food industry", apply: (s) => ({ ...s, lite: { ...s.lite, industry: "food" } }) }));
  for (const [pattern, id] of SYSTEMS)
    if (!changes.some((c) => c.says.startsWith("Storage:"))) take(pattern, () => { const a = applications.find((x) => x.id === id)!; return { says: `Storage: ${a.name.toLowerCase()} with a ${a.truckName}`, apply: (s) => ({ ...s, study: withApplication(s.study, a) }) }; });
  // After the way of storing, which brings its own aisle.
  take(new RegExp(`${NUMBER}\\s*(?:ft|feet|')\\s*(?:wide )?aisles?\\b|\\baisles?\\s*(?:of |to |at |are )?${NUMBER}\\s*(?:ft|feet|')`, "i"), (m) => {
    const width = num(m[1] ?? m[2]);
    return width >= 5 && width <= 40 ? { says: `Aisles of ${fmt(width)} ft`, apply: aisle(width) } : undefined;
  });
  // What is left can only be about the pallets.
  if (/\d/.test(rest)) {
    const need = readNeed(rest, saved.study);
    if (need.understood.length)
      changes.push({
        says: need.understood.join("; "),
        apply: (s) => {
          const now = readNeed(rest, s.study), products = now.products.map((p) => withElevation(p, s.study.building.height));
          return { ...s, study: { ...s.study, products: now.target ? shareTarget(products, now.target) : products }, lite: { ...s.lite, operation: { ...s.lite.operation, ...(now.target ? { targetPositions: now.target } : {}) }, confirmed: { ...s.lite.confirmed, products: true } } };
        },
      });
  }
  return changes.length ? { says: changes.map((c) => c.says), apply: (s) => changes.reduce((next, c) => c.apply(next), s) } : undefined;
}

/** Several phrases read together, and those the rules do not know. */
export function askAll(phrases: string[], saved: Saved): { made?: Asked; missed: string[] } {
  const known = phrases.filter((p) => ask(p, saved));
  return { made: known.length ? ask(known.join("; "), saved) : undefined, missed: phrases.filter((p) => !known.includes(p)) };
}
