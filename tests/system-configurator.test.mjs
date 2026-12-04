import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/pallet-engine.ts'
import { configuratorSkus } from '../src/features/system-configurator/skus.ts'
import { STORAGE_SYSTEMS, systemOfProduct } from '../src/features/system-configurator/systems.ts'

const settings = (extra = {}) => ({ p: { ...example, palletLength: 1219.2, palletWidth: 1016, palletHeight: 127 }, packaging: 'box', alignment: 'parallel', quantityMode: 'auto', quantity: 10, overhang: false, allowance: 25, selected: 0, ...extra })

test('the SKUs of the project reach the configurator as loaded pallets in inches and pounds', () => {
  const list = configuratorSkus([{ id: 'a', name: 'Cereal', sku: 'SKU-1', settings: settings() }])
  assert.equal(list.length, 1)
  assert.equal(list[0].id, 'SKU-1')
  assert.equal(list[0].ref, 'a') // follows the product when its code changes
  assert.equal(list[0].name, 'Cereal')
  assert.ok(list[0].l >= 47 && list[0].l <= 49, 'length about 48 in')
  assert.ok(list[0].w >= 39 && list[0].w <= 41, 'width about 40 in')
  assert.ok(list[0].h > 40 && list[0].wt > 100)
})

test('a SKU without a pallet is left out and two SKUs with the same code stay apart', () => {
  const list = configuratorSkus([
    { id: 'a', name: 'A', sku: 'X', settings: settings() },
    { id: 'b', name: 'B', sku: 'X', settings: settings() },
    { id: 'c', name: 'C', sku: 'Y' },
  ])
  assert.deepEqual(list.map((s) => s.id), ['X', 'X-2'])
})

test('the storage systems are one list: the configurator tabs and the shop use it', () => {
  assert.deepEqual(STORAGE_SYSTEMS.map((s) => s.label), ['Selective racking', 'Drive-in', 'Push-back', 'Pallet flow', 'Cantilever', 'Mezzanine'])
  assert.deepEqual(STORAGE_SYSTEMS.filter((s) => s.ready).map((s) => s.id), ['selective'])
  assert.equal(systemOfProduct('Interlake Mecalux Selective Pallet Racking')?.id, 'selective')
  assert.equal(systemOfProduct('Interlake Mecalux Push-Back Racking')?.id, 'push-back')
  assert.equal(systemOfProduct('Drive-In Pallet Racking')?.id, 'drive-in')
  assert.equal(systemOfProduct('Crown RR 5700 reach truck'), undefined)
})

test('a SKU without a pallet reaches the configurator with no pallet height', async () => {
  const { configuratorSkus } = await import('../src/features/system-configurator/skus.ts')
  const { example } = await import('../src/pallet-engine.ts')
  const make = (palletType, palletHeight) => ({ id: 'p1', name: 'Drums', sku: 'D-1', settings: { p: { ...example, palletLength: 1219.2, palletWidth: 1016, palletHeight, palletWeight: palletType === 'none' ? 0.001 : 25 }, packaging: 'box', alignment: 'parallel', quantityMode: 'auto', quantity: 10, overhang: false, allowance: 25, selected: 0, palletType } })
  const [withPallet] = configuratorSkus([make('chep', 141)])
  const [without] = configuratorSkus([make('none', 1)])
  assert.ok(withPallet.palletH > 5)
  assert.equal(without.palletType, 'none')
  assert.equal(without.palletH, 0)
})
