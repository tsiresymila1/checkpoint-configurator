import test from 'node:test'
import assert from 'node:assert/strict'
import { bomForRun, evaluate } from '../src/features/system-configurator/domain/evaluate.ts'
import { bomCsv, totalBom, totalCsv } from '../src/features/system-configurator/domain/bom-total.ts'

const skus = [{ id: 'A', name: 'A', l: 48, w: 40, h: 60, wt: 1800 }]
const bomOf = (config) => evaluate({ skuIds: ['A'], ...config }, skus).bom
const run = (bays, config = {}) => bomForRun({ skuIds: ['A'], ...config }, skus, bays)
const qty = (bom, item) => bom.filter((r) => r.item.startsWith(item)).reduce((n, r) => n + r.qty, 0)

test('what comes with an assembly or is made in the shop is told apart from what is ordered', () => {
  const bom = bomOf({})
  const kind = (item) => bom.find((r) => r.item.startsWith(item)).kind
  assert.equal(kind('Upright frame assemblies'), undefined)
  assert.equal(kind('Beams'), undefined)
  for (const item of ['Posts', 'Horizontal braces', 'Diagonal braces', 'Beam end connectors']) assert.equal(kind(item), 'component', item)
  assert.equal(kind('Shop weld joints'), 'work')
})

test('the parts of a frame follow it, for each frame height', () => {
  const bom = bomOf({ levels: 1, bayType: 'left', endFrame: 'load' })
  const items = bom.map((r) => r.item)
  const frames = items.flatMap((item, i) => (item.startsWith('Upright frame assemblies') ? [i] : []))
  assert.equal(frames.length, 2)
  for (const i of frames) {
    assert.equal(items[i + 1], 'Posts')
    assert.equal(bom[i + 1].qty, bom[i].qty * 2)
  }
})

test('the project total adds identical parts, keeps what each configuration counts, and lists the order first', () => {
  const a = run(1),
    b = run(3)
  const rows = totalBom([{ name: 'One', bom: a }, { name: 'Two', bom: b }])
  const posts = rows.find((r) => r.item === 'Posts')
  assert.deepEqual([posts.by, posts.qty], [[4, 8], 12])
  const sum = (list) => list.reduce((n, r) => n + r.qty, 0)
  assert.equal(sum(rows), sum(a) + sum(b))
  const firstIncluded = rows.findIndex((r) => r.kind)
  assert.ok(rows.slice(firstIncluded).every((r) => r.kind))
})

test('bays side by side share their frames', () => {
  const one = run(1),
    ten = run(10)
  assert.deepEqual(one, bomOf({}))
  assert.equal(qty(ten, 'Upright frame assemblies'), 11)
  assert.equal(qty(ten, 'Posts'), 22)
  assert.equal(qty(ten, 'Base plates'), 22)
  assert.equal(qty(ten, 'Beams'), 10 * qty(one, 'Beams'))
  const end = run(5, { levels: 1, bayType: 'left', endFrame: 'load' })
  assert.equal(qty(end, 'Upright frame assemblies'), 6)
  assert.equal(qty(end, 'Posts'), 12)
})

test('the CSV says what to order, and quotes what is written', () => {
  const bom = bomOf({})
  assert.match(bomCsv(bom), /"Section","Item","Qty","Order","Spec"/)
  assert.match(bomCsv(bom), /"Posts","4","Included"/)
  const rows = totalBom([{ name: 'Aisle "A"', bom }])
  assert.match(totalCsv(['Aisle "A"'], rows), /"Aisle ""A""","Total"/)
})
