import assert from 'node:assert/strict'
import {test} from 'node:test'
import {answersFromLoads} from '../src/features/catalog/find-loads.ts'

const sku = (id, packaging, weight, height) => ({id, name: 'P' + id, sku: 'S' + id, packaging, weight, height})

test('several SKUs give the heaviest and the tallest pallet, the loads they are packed in and their number', () => {
  const {patch, lines} = answersFromLoads([sku('a', 'box', 525, 1400), sku('b', 'tote', 810, 1650), sku('c', 'box', 300, 1200)])
  assert.equal(patch.hPallet, true); assert.equal(patch.hCase, true); assert.equal(patch.hTote, true)
  assert.equal(patch.pSkus, 3); assert.equal(patch.pWeight, 800); assert.equal(patch.pHeight, 1.65)
  assert.match(lines[0], /3 products of the SKU Wizard \(cartons, totes on pallets\): heaviest pallet 1,786 lb, tallest 65 in/)
})

test('choosing fewer SKUs changes the answers both ways: a tote SKU taken off takes the totes off', () => {
  const all = [sku('a', 'box', 525, 1400), sku('b', 'tote', 810, 1650)]
  assert.equal(answersFromLoads(all).patch.hTote, true)
  const only = answersFromLoads([all[0]]).patch
  assert.equal(only.hTote, false); assert.equal(only.hCase, true); assert.equal(only.pSkus, 1); assert.equal(only.pWeight, 550)
  assert.match(answersFromLoads([all[0]]).lines[0], /^1 product of/)
})

test('no SKU chosen gives nothing, and the figures stay inside the questions range', () => {
  assert.deepEqual(answersFromLoads([]), {patch: {}, lines: []})
  const big = answersFromLoads([sku('x', 'box', 9000, 5000)]).patch
  assert.equal(big.pWeight, 2000); assert.equal(big.pHeight, 2.5)
})
