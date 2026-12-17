import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, newStudy, product } from '../src/warehouse-study.ts'
import { beamFor, selectiveBay } from '../src/warehouse-rack.ts'

const rack = { configId: 'c', name: 'Aisle A', pallets: 3, beam: 144, post: 3, depth: 42, flue: 8, heights: [72, 144, 216], floor: true }
const study = (extra, height = 30) => {
  const s = newStudy()
  return { ...s, truck: 'vna', building: { ...s.building, height }, products: [{ ...product(), height: 60, demand: 600, ...extra }] }
}

test('the standard bay is the one of the configurator: short side to the aisle, standard beam, 42 in frame', () => {
  const p = product()
  assert.equal(beamFor(p, 1), 48)
  assert.equal(beamFor(p, 2), 96)
  assert.deepEqual([selectiveBay(p).depth, selectiveBay(p).overhang, selectiveBay(p).flue], [42, 3, 12])
})

test('a linked product takes the beam, the frame and the beam heights of its configuration', () => {
  const r = layout(study({ rack }))
  const bay = r.bays[0]
  assert.equal(bay.palletsAcross, 3)
  assert.ok(Math.abs((bay.depth + 0.35) * 12 - 147) < 1e-6)
  assert.deepEqual(bay.shelves.map((s) => Math.round(s.y * 12)), [0, 72, 144, 216])
  assert.equal(bay.positions, 12)
  assert.equal(r.deficit, 0)
})

test('the levels that do not fit under the building are left out and said', () => {
  const r = layout(study({ rack }, 20))
  assert.equal(r.bays[0].levels, 3)
  assert.match(r.warnings.join(' '), /1 level\(s\) of Aisle A do not fit/)
})

test('a configuration without pallets on the floor stores from the first beam', () => {
  const r = layout(study({ rack: { ...rack, floor: false } }))
  assert.equal(r.bays[0].from, 1)
  assert.equal(r.bays[0].positions, 9)
})

test('a bay longer than the space between columns is said once, and leaves those rows to the other products', () => {
  const s = study({ rack: { ...rack, pallets: 4, beam: 192, floor: false, heights: [60, 147] } })
  s.products = [...s.products, { ...product(), height: 60, demand: 100 }]
  const r = layout(s)
  assert.equal(r.allocations[1].allocated, 100)
  assert.equal(r.warnings.filter((w) => /blocked by columns/.test(w)).length, 1)
  assert.match(r.warnings.join(' '), /does not fit between two columns/)
  assert.doesNotMatch(r.warnings.join(' '), /taller than a level/)
})

test('a row is called by its name, else by its number, in what is said about it', async () => {
  const { rowName, rowConflicts } = await import('../src/warehouse-study.ts')
  const s = study({})
  const rows = [
    { id: 'a', name: ' Cold zone ', productId: s.products[0].id, x: 10, z0: 10, z1: 30 },
    { id: 'b', productId: s.products[0].id, x: 10, z0: 10, z1: 30 },
  ]
  assert.equal(rowName(rows, 0), 'Cold zone')
  assert.equal(rowName(rows, 1), 'Row 2')
  assert.match(rowConflicts({ ...s, rows }).get('b'), /Row 2 overlaps Cold zone/)
})
