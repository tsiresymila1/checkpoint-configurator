import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, newStudy, product } from '../src/warehouse-study.ts'
import { applyBrief, partKey, rackOf, warehouseBom } from '../src/warehouse-link.ts'
import { budgetResult, newBudget } from '../src/warehouse-budget.ts'
import { buildWarehousePdf } from '../src/warehouse-report.ts'

const skus = [{ id: 'A', name: 'A', l: 48, w: 40, h: 60, wt: 1800 }]
const source = { id: 'c1', name: 'Aisle A', config: { skuIds: ['A'], pallets: 2, levels: 2 } }
const linked = (more = {}) => {
  const s = newStudy()
  return { ...s, building: { ...s.building, height: 30 }, products: [{ ...product(), height: 60, demand: 600, rack: rackOf(source, skus), ...more }] }
}
const qty = (parts, item) => parts.rows.filter((r) => r.item.startsWith(item)).reduce((n, r) => n + r.qty, 0)

test('a saved configuration becomes the bay of the study', () => {
  const rack = rackOf(source, skus)
  assert.deepEqual([rack.name, rack.pallets, rack.beam, rack.depth, rack.heights.length], ['Aisle A', 2, 96, 42, 2])
  assert.equal(layout(linked()).bays[0].palletsAcross, 2)
})

test('the parts of the layout are those of each run of bays, the frames shared', () => {
  const study = linked(), result = layout(study), parts = warehouseBom(study, result, [source], skus)
  const bays = result.bays.length
  assert.deepEqual(parts.unlinked, [])
  assert.equal(qty(parts, 'Beams'), bays * 2 * 2)
  // one frame more than bays for each stretch of bays standing side by side
  const stretches = result.bays.filter((b, i) => !result.bays[i - 1] || result.bays[i - 1].row !== b.row || b.z - (result.bays[i - 1].z + result.bays[i - 1].depth) >= 0.5).length
  assert.equal(qty(parts, 'Upright frame assemblies'), bays + stretches)
})

test('a product without a configuration is named, not guessed', () => {
  const study = linked({ rack: undefined })
  const parts = warehouseBom(study, layout(study), [source], skus)
  assert.deepEqual([parts.rows.length, parts.unlinked.length], [0, 1])
})

test('the budget uses the prices of the parts only when every part has one', () => {
  const study = linked(), parts = warehouseBom(study, layout(study), [source], skus).rows.filter((r) => !r.kind).map((r) => ({ key: partKey(r), qty: r.qty }))
  const budget = newBudget()
  assert.equal(budgetResult(study, budget, parts).basis, 'position')
  budget.partPrices = Object.fromEntries(parts.map((p) => [p.key, 2]))
  const priced = budgetResult(study, budget, parts)
  assert.equal(priced.basis, 'parts')
  assert.equal(priced.storage, parts.reduce((n, p) => n + p.qty * 2, 0))
})

test('only the confirmed figures of the brief are applied, in feet', () => {
  const { study, applied } = applyBrief(newStudy(), [
    { key: 'height', value: 9, confirmed: true },
    { key: 'target', value: 1000, confirmed: true },
    { key: 'length', value: 80, confirmed: false },
  ])
  assert.equal(study.building.height, 29.5)
  assert.equal(study.building.length, 500)
  assert.equal(study.products.reduce((n, p) => n + p.demand, 0), 1000)
  assert.equal(applied.length, 2)
})

test('the weight, the default quantity and a load too tall for the bay are said', () => {
  const study = linked({ weight: 6000, sourceSkuId: 'A', demand: 500, height: 90 })
  const all = layout(study).warnings.join(' ')
  for (const word of [/6,000 lb is over/, /default quantity/, /taller than a level of Aisle A/]) assert.match(all, word)
})

test('the client PDF has the summary, the plan, the parts and the assumptions, without prices', () => {
  const study = linked(), doc = buildWarehousePdf(study, 'Client', warehouseBom(study, layout(study), [source], skus))
  doc.setFileId('0'.repeat(32)) // the usual one is drawn at random, and can hold the letters CAD
  const all = doc.output()
  for (const word of ['Warehouse study', 'Floor plan', 'Racking parts', 'Assumptions', 'Aisle A']) assert.ok(all.includes(word), word)
  assert.ok(!all.includes('CAD') && !all.includes('NaN') && !all.includes('undefined'))
})

test('the budget counts the other lines from the layout and says which ones have no price', async () => {
  const { layout, newStudy } = await import('../src/warehouse-study.ts')
  const study = newStudy()
  const budget = newBudget()
  const bare = budgetResult(study, budget)
  assert.equal(bare.others, 0)
  assert.ok(bare.lines.find((l) => l.id === 'guards').qty === layout(study).rows * 2)
  assert.ok(bare.unpriced >= 9)
  budget.extras = { guards: 100, engineering: 5000 }
  const priced = budgetResult(study, budget)
  assert.equal(priced.others, layout(study).rows * 2 * 100 + 5000)
  assert.ok(priced.total > bare.total && priced.low < priced.total && priced.high > priced.total)
  assert.ok(Math.abs(priced.perPosition * priced.positions - priced.total) < 1e-6)
})
