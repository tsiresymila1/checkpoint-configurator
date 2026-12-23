import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { parseNeed } from '../src/features/system-configurator/agents/needs.ts'
import { briefFromProject, designFromBrief, designVariants } from '../src/features/system-configurator/agents/pipeline.ts'
import { toSTEP } from '../src/features/system-configurator/step-export.ts'

const skus = [{ id: 'A', name: 'A', l: 48, w: 40, h: 60, wt: 1800 }]

test('the analyser keeps only confirmed requirements and says what is missing', () => {
  const brief = briefFromProject(skus, 0, [{ key: 'levels', value: 4, confirmed: true }, { key: 'aisle', value: 3, confirmed: false }])
  assert.equal(brief.requirements.beamLevels, 3)
  assert.equal(brief.requirements.aisleIn, undefined)
  assert.ok(brief.openQuestions.some((q) => /Clear height/.test(q)))
})

test('the proposal is the highest layout that passes under the roof', () => {
  const { proposal, report } = designFromBrief(briefFromProject(skus, 264))
  assert.notEqual(report.verdict, 'fail')
  assert.equal(proposal.config.pallets, 2)
  const higher = designFromBrief(briefFromProject(skus, 400)).proposal.config.levels
  assert.ok(higher > proposal.config.levels, `${higher} > ${proposal.config.levels}`)
})

test('a building too low for any beam level gives no proposal and the reason', () => {
  const { proposal, report } = designFromBrief(briefFromProject(skus, 80))
  assert.equal(proposal, null)
  assert.ok(report.checks.some((c) => c.s === 'bad' && /clear height/.test(c.t)))
})

test('STEP: one solid of six faces for a box, in inches, Z up', () => {
  const root = new THREE.Group()
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 10, 4))
  box.position.y = 5
  box.userData.part = { type: 'beam' }
  root.add(box)
  const step = toSTEP(root)
  assert.match(step, /^ISO-10303-21;/)
  assert.equal(step.match(/FACETED_BREP\('Beam'/g).length, 1)
  assert.equal(step.match(/=FACE_SURFACE/g).length, 6)
  assert.match(step, /CONVERSION_BASED_UNIT\('INCH'/)
  assert.match(step, /CARTESIAN_POINT\('',\(1\.,-2\.,10\.\)\)/)
})

test('a sentence about the need is read into requirements, and what is not understood is said', () => {
  const need = parseNeed('I need 4 levels high, 22 ft clear height, aisle 12 ft, 600 positions, pallets 48x40x60 in, 2500 lb, with a forklift')
  assert.equal(need.clearHeightIn, 264)
  const by = (key) => need.requirements.find((r) => r.key === key)
  assert.equal(by('levels').value, 4)
  assert.equal(by('target').value, 600)
  assert.ok(Math.abs(by('aisle').value * 39.3700787 - 144) < 0.5)
  assert.ok(need.requirements.every((r) => r.confirmed))
  assert.deepEqual(need.pallet, { l: 48, w: 40, h: 60, wt: 2500 })
  assert.ok(need.ignored.some((x) => /forklift/.test(x)))
})

test('French and metric units are read too', () => {
  const need = parseNeed('hauteur libre 7 m, allée 3.6 m, 3 niveaux, 1100 kg, sans palette au sol')
  assert.equal(need.clearHeightIn, 276)
  assert.equal(need.floorPallets, false)
  assert.equal(need.requirements.find((r) => r.key === 'levels').value, 3)
  assert.equal(need.pallet.wt, 2425)
})

test('an empty sentence understands nothing and invents nothing', () => {
  const need = parseNeed('')
  assert.deepEqual(need.requirements, [])
  assert.deepEqual(need.understood, [])
})

test('one draft per width of bay that passes, each with its own pallets per level', () => {
  const variants = designVariants(briefFromProject(skus, 264, [{ key: 'levels', value: 4, confirmed: true }]))
  assert.ok(variants.length >= 2, 'at least two widths pass')
  assert.deepEqual([...new Set(variants.map((v) => v.pallets))].sort(), variants.map((v) => v.pallets).sort(), 'one per width')
  for (const v of variants) {
    assert.notEqual(v.report.verdict, 'fail')
    assert.ok(v.levels <= 3, 'four storage levels count the floor: three beam levels at most')
    assert.equal(v.proposal.config.pallets, v.pallets)
  }
  assert.deepEqual(designVariants(briefFromProject(skus, 80)), [], 'a building too low gives no draft')
})
test("the AI reading becomes the same need as the rules give, and an empty reading asks for nothing", async () => {
  const { needFromReading, parseNeed } = await import("../src/features/system-configurator/agents/needs.ts");
  const read = { clear_height_in: 264, aisle_in: 144, levels: 4, positions: 600, pallet_length_in: 48, pallet_width_in: 40, pallet_height_in: 60, pallet_weight_lb: 2500, floor_pallets: false, understood: ["4 niveaux"], ignored: ["chariot"], questions: ["Quelle charge au sol ?"] };
  const need = needFromReading(read);
  const rules = parseNeed("4 levels, 22 ft clear height, 12 ft aisle, 600 positions, pallets 48x40x60 in, 2500 lb, no pallets on the floor");
  assert.equal(need.clearHeightIn, rules.clearHeightIn);
  assert.deepEqual(need.pallet, rules.pallet);
  assert.equal(need.floorPallets, rules.floorPallets);
  const key = (n) => Object.fromEntries(n.requirements.map((r) => [r.key, Math.round(r.value * 1000) / 1000]));
  assert.deepEqual(key(need), key(rules));
  assert.deepEqual(need.ignored, ["chariot"]);
  assert.deepEqual(need.questions, ["Quelle charge au sol ?"]);
  const empty = needFromReading({ clear_height_in: null, aisle_in: null, levels: null, positions: null, pallet_length_in: null, pallet_width_in: null, pallet_height_in: null, pallet_weight_lb: null, floor_pallets: null, understood: [], ignored: [], questions: [] });
  assert.deepEqual(empty.requirements, []);
  assert.equal(empty.clearHeightIn, undefined);
  assert.equal(empty.floorPallets, undefined);
});
test("no pallets on the floor is read in English and in French, with pallet or palette", async () => {
  const { parseNeed } = await import("../src/features/system-configurator/agents/needs.ts");
  for (const t of ["no pallets on the floor", "without pallets on the floor", "sans palettes au sol", "no pallet on the floor", "pas de palette au sol"]) assert.equal(parseNeed(t).floorPallets, false, t);
  for (const t of ["pallets on the floor", "palettes au sol"]) assert.equal(parseNeed(t).floorPallets, true, t);
});
