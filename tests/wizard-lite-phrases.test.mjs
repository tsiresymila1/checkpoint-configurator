import assert from "node:assert/strict";
import { test } from "node:test";
import { ruleLines, rules } from "../src/wizard-lite/domain/rules.ts";
import { readNeed } from "../src/wizard-lite/domain/need.ts";
import { fresh } from "../src/wizard-lite/domain/saved.ts";
import { floorLoads, slabAdvice, slabCheck } from "../src/wizard-lite/domain/slab.ts";

const { study } = fresh(), start = study.products[0];
/** The text, the products it gives (width, length, height, weight, levels) with what is not said left out, then the positions. */
const PHRASES = [
  ["4 levels high, 40 x 48 pallets, 60 in high, 2,000 lb, 3,000 positions", [[40, 48, 60, 2000, 4]], 3000],
  ["48x40 pallets, 55 inches tall, 1800 lbs", [[40, 48, 55, 1800]]],
  ["40 x 48 x 72 pallets at 2500 lb", [[40, 48, 72, 2500]]],
  ["40 x 48 x 50, 2000 positions", [[40, 48, 50]], 2000],
  ["3 levels, 42 x 42 pallets, 1,200 pallet positions", [[42, 42, , , 3]], 1200],
  ["2000 lb pallets", [[, , , 2000]]],
  ["pallets 40 by 48, 1,500 lb", [[40, 48, , 1500]]],
  ["pallet of 1200 kg, 120 x 100 cm", [[39, 47, , 2646]]],
  ["1200 x 800 x 1500 mm pallets", [[31, 47, 59]]],
  ["store 2,500 pallets of 40x48, 64 in high", [[40, 48, 64]], 2500],
  ["height 60 in, weight 2200 lb", [[, , 60, 2200]]],
  ["60% 40 x 48 x 60 at 2000 lb and 40% 48 x 48 x 50 at 1500 lb, 4000 positions", [[40, 48, 60, 2000], [48, 48, 50, 1500]], 4000],
  ["palettes 40 x 48, 60 po de haut, 2 000 lb", [[40, 48, 60, 2000]]],
  ["4 niveaux, palettes 48 x 40, 1500 lb", [[40, 48, , 1500, 4]]],
  ["3 000 positions de palettes", [[]], 3000],
  ["palettes de 1 000 kg", [[, , , 2205]]],
  ["palettes 40 x 48, 2500 livres, 3000 emplacements", [[40, 48, , 2500]], 3000],
  ["palette de 5 pieds de haut", [[, , 60]]],
  ["50 % palettes 40 x 48 x 60 et 50 % palettes 42 x 42 x 50, 2000 positions", [[40, 48, 60], [42, 42, 50]], 2000],
  // Nothing certain is said: it is returned as not understood, for a question or for the AI.
  ["heavy pallets", [[]], undefined, "heavy pallets"],
  ["deux produits, moitié moitié", [[]], undefined, "deux produits"],
  ["2 tonnes par palette", [[]], undefined, "2 tonnes par palette"],
];

test("20 phrases in English and French give the right figures, or say what was not understood", () => {
  for (const [text, wanted, target, ignored] of PHRASES) {
    const got = readNeed(text, study);
    assert.equal(got.products.length, wanted.length, text);
    wanted.forEach((w, i) => {
      const p = got.products[i];
      [p.palletWidth, p.palletLength, p.height, p.weight, p.levels].forEach((v, k) => {
        if (w[k] !== undefined) assert.equal(v, w[k], text);
        else if (i === 0) assert.equal(v, [start.palletWidth, start.palletLength, start.height, start.weight, start.levels][k], `Made up: ${text}`);
      });
    });
    assert.equal(got.target, target, text);
    assert.equal(got.products.reduce((n, p) => n + p.demand, 0), target ?? start.demand, text);
    if (ignored) assert.ok(got.ignored.includes(ignored), `${text}: ${got.ignored}`);
  }
});

test("every rule says who gave it, where it comes from and since when", () => {
  for (const [name, r] of Object.entries(rules)) {
    assert.ok(["Checkpoint", "assumption", "published"].includes(r.by) && r.source.length > 5 && /^\d{4}-\d{2}/.test(r.on), name);
    assert.ok(!/undefined|NaN|Infinity|\[object/.test(r.says(r.value)) && /\d/.test(r.says(r.value)), r.says(r.value));
  }
  assert.equal(ruleLines()[0].by, "assumption");
});

test("a slab too weak says how many levels, or what weight, stays within its limits", () => {
  const s = { ...study, products: [{ ...start, weight: 2000 }] }, { post, average } = floorLoads(s);
  assert.equal(slabAdvice(s, {}), undefined);
  assert.equal(slabAdvice(s, { postLimit: post }), undefined);
  for (const slab of [{ postLimit: post * 0.6 }, { areaLimit: average * 0.6 }]) {
    const said = slabAdvice(s, slab), levels = Number(said.match(/up to (\d+)/)[1]), weight = Number(said.match(/of ([\d,]+) lb/)[1].replace(",", ""));
    assert.equal(slabCheck({ ...s, products: s.products.map((p) => ({ ...p, levels })) }, slab).state, "ok", said);
    assert.equal(slabCheck({ ...s, products: s.products.map((p) => ({ ...p, levels: levels + 1 })) }, slab).state, "problem", said);
    assert.equal(slabCheck({ ...s, products: s.products.map((p) => ({ ...p, weight })) }, slab).state, "ok", said);
    assert.equal(slabCheck({ ...s, products: s.products.map((p) => ({ ...p, weight: weight + 60 })) }, slab).state, "problem", said);
  }
  assert.match(slabAdvice(s, { postLimit: 1, areaLimit: 1 }), /No number of levels/);
});
