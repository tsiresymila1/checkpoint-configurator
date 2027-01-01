import assert from "node:assert/strict";
import { test } from "node:test";
import { fresh } from "../src/wizard-lite/domain/saved.ts";
import { floorLoads, slabAdvice, slabCheck, slabLook } from "../src/wizard-lite/domain/slab.ts";
import { bending, slabLimits, stiffness } from "../src/wizard-lite/domain/slab-method.ts";

const close = (got, wanted, share, what) => assert.ok(Math.abs(got / wanted - 1) <= share, `${what}: ${got}, not ${wanted}`);

test("the formulas give the published examples", () => {
  // ACI 360R-10, example A1.3: 36 sq in plate, 8.25 in slab, 4,000 psi, k 100. Published 26.3 psi for 1,000 lb with the neighbouring
  // posts, which one post alone leaves out: a little under it is expected.
  const one = bending(1000, 36, 8.25, 100, 4e6);
  assert.ok(one > 26.3 * 0.85 && one < 26.3, `${one} psi`);
  // Structural Services Inc., Walker and Holland: 6 in, k 78, E 3,605,000. Published stiffness 30.3 in and moment of 0.39 per pound of post.
  close(stiffness(6, 78, 3605000), 30.3, 0.01, "stiffness");
  const r = Math.sqrt(16 / Math.PI), pair = (bending(2, 16 + 2 * r * 12, 6, 78, 3605000) * 6 ** 2) / 6, alone = (bending(1, 16, 6, 78, 3605000) * 6 ** 2) / 6;
  assert.ok(alone < 0.39 && pair >= 0.39 && pair < 0.39 * 1.25, `one post ${alone}, two ${pair}: the pair must be on the safe side`);
});

test("a thicker, stronger slab on better ground carries more, and an edge less", () => {
  const at = (slab) => slabLimits({ support: "ground", plate: 4, ...slab }), six = at({ thickness: 6, strength: 4000, ground: "clay" });
  assert.ok(six.joint < six.interior && six.interior < six.study);
  for (const better of [{ thickness: 8, strength: 4000, ground: "clay" }, { thickness: 6, strength: 5000, ground: "clay" }, { thickness: 6, strength: 4000, ground: "gravel" }, { thickness: 6, strength: 4000, ground: "clay", plate: 7 }]) assert.ok(at(better).interior > six.interior, JSON.stringify(better));
  assert.deepEqual(six.assumed, []);
  assert.equal(slabLimits({ thickness: 6 }).assumed.length, 4);
  assert.equal(slabLimits({}), undefined);
  assert.equal(slabLimits({ thickness: 8, support: "suspended" }), undefined);
});

test("the first look at a slab never says yes or no in place of an engineer", () => {
  const { study } = fresh();
  study.products[0].weight = 2000;
  for (const thickness of [4, 5, 6, 7, 8, 10, 14, 24]) {
    const { state, detail } = slabCheck(study, { thickness });
    assert.equal(state, "unchecked");
    assert.match(detail, /^Preliminary: /);
    assert.match(detail, /assuming .*psi concrete/);
    assert.doesNotMatch(detail, /\b(safe|compliant|certified|approved)\b/i);
  }
  assert.equal(slabLook(study, { thickness: 4 }), "unlikely");
  assert.equal(slabLook(study, { thickness: 24, strength: 5000, ground: "gravel", support: "ground" }), "favourable");
  assert.match(slabCheck(study, { thickness: 8, support: "suspended" }).detail, /engineer only/);
  // The limits of an engineer come before the method.
  assert.equal(slabCheck(study, { thickness: 4, postLimit: 1e6 }).state, "ok");
});

test("the advice gives the levels that the method leaves", () => {
  const { study } = fresh();
  study.products[0].weight = 1500;
  const slab = { thickness: 6, strength: 4000, ground: "sand", support: "ground", plate: 5 }, said = slabAdvice(study, slab), limits = slabLimits(slab), calm = said.match(/up to (\d+) levels? with these/);
  assert.ok(said.startsWith("Preliminary"), said);
  if (calm) {
    const levels = Number(calm[1]), at = (n) => floorLoads({ ...study, products: study.products.map((p) => ({ ...p, levels: n })) }).post * 1.05;
    assert.ok(at(levels) <= limits.interior && at(levels + 1) > limits.interior, said);
  }
  assert.equal(slabAdvice(study, { thickness: 30, strength: 5000, ground: "gravel" }), undefined);
});
