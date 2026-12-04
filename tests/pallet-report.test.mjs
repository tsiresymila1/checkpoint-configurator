import test from 'node:test'
import assert from 'node:assert/strict'
import { example, palletPatterns, palletTotals } from '../src/pallet-engine.ts'
import { buildReport, reportSections } from '../src/pallet-report.ts'
import { PALLET_TYPES, palletTypeOf } from '../src/pallet-types.ts'

const settings = (extra = {}) => ({ p: { ...example, palletLength: 1219.2, palletWidth: 1016, palletHeight: 127 }, packaging: 'box', alignment: 'parallel', quantityMode: 'auto', quantity: 10, overhang: false, allowance: 25, selected: 0, ...extra })

test('CHEP pallets are 40 x 48 and 5 inches high, with a 4 to 6 inch choice', () => {
  const chep = PALLET_TYPES.find((t) => t.id === 'chep')
  assert.equal(chep.l, 1219.2); assert.equal(chep.w, 1016); assert.equal(chep.height, 141); assert.deepEqual(chep.heights, [4, 5, 5.55, 6])
  assert.ok(PALLET_TYPES.some((t) => t.id === 'chep-plastic'))
  assert.deepEqual(PALLET_TYPES.filter((t) => t.name === 'Block Pallet').map((t) => t.label), ['40 × 48 inch', '40 × 54 inch'])
  assert.ok(PALLET_TYPES.some((t) => t.id === 'industrial') && PALLET_TYPES.some((t) => t.id === 'european'))
})

test('a saved calculation finds its pallet type: the one it names, or by size', () => {
  assert.equal(palletTypeOf({ palletType: 'chep-plastic', p: { palletLength: 1, palletWidth: 1 } }).id, 'chep-plastic')
  assert.equal(palletTypeOf({ p: { palletLength: 1200, palletWidth: 800 } }).id, 'european')
  assert.equal(palletTypeOf({ palletType: 'custom', p: { palletLength: 1200, palletWidth: 800 } }), undefined)
})

test('a full load is one block: quantity 1 on one layer', () => {
  const p = { ...settings().p, length: 1100, width: 900, height: 1200, weight: 800, layers: 1 }
  const patterns = palletPatterns(p, { quantity: 1 })
  assert.equal(patterns[0].boxes.length, 1)
  const totals = palletTotals(p, patterns[0])
  assert.equal(totals.units, 1)
  assert.equal(Math.round(totals.height), 1327)
})

test('the report shows the logo, the figures in pounds by default, and the disclaimer', () => {
  const html = buildReport({ entries: [{ name: 'Acme / SKU 1', sku: 'SKU-001', settings: settings() }], project: 'Acme', metric: false, origin: 'https://studio.test' })
  assert.match(html, /https:\/\/studio\.test\/brand\/checkpoint-group-white\.svg/)
  assert.match(html, /Disclaimer/)
  assert.match(html, /Acme \/ SKU 1/)
  assert.match(html, /\d lb/)
  assert.doesNotMatch(html, /\d kg</)
  assert.match(html, /CHEP pallet \(40 × 48 inch\)/)
  // each check gives the value of the SKU and the limit it was entered with
  assert.match(html, /Gross weight [\d,.]+ lb · limit 2,204\.6 lb/)
  assert.match(html, /entered for this SKU in the SKU Wizard/)
})

test('the report of all the SKUs has one sheet per SKU', () => {
  const entries = [1, 2, 3].map((n) => ({ name: `SKU ${n}`, sku: `S-${n}`, settings: settings() }))
  const html = buildReport({ entries, project: 'Acme', metric: true, origin: '' })
  assert.equal((html.match(/<article class="sku/g) ?? []).length, 3)
  assert.equal((html.match(/class="sku next"/g) ?? []).length, 2)
  assert.match(html, /all SKUs/)
})

test('a full load report talks of the full load, not of layers', () => {
  const sections = reportSections({ name: 'x', sku: 'y', settings: settings({ fullLoad: true, quantityMode: 'manual', quantity: 1, p: { ...settings().p, layers: 1 } }) }, false)
  assert.ok(sections.unit.some(([k]) => k === 'Full load weight'))
  assert.ok(!sections.load.some(([k]) => k === 'Number of layers'))
})

test('a SKU can have no pallet: the type exists, weighs nothing and the report says so', () => {
  const none = PALLET_TYPES.find((t) => t.id === 'none')
  assert.ok(none && none.weight < 0.01 && none.height < 5)
  const sections = reportSections({ name: 'Drums', sku: 'D-1', settings: settings({ palletType: 'none', p: { ...settings().p, palletHeight: 1, palletWeight: 0.001 } }) }, false)
  assert.ok(sections)
  const rows = Object.fromEntries(sections.pallet)
  assert.equal(rows['Pallet type'], 'No pallet')
  assert.ok(sections.totals.height < settings().p.palletHeight + settings().p.layers * settings().p.height)
})

test('the PDF of the report is drawn in colour, one sheet per SKU, with the disclaimer', async () => {
  const { buildReportPdf } = await import('../src/pallet-report-pdf.ts')
  const entries = [1, 2].map((n) => ({ name: `Acme / SKU ${n}`, sku: `S-${n}`, settings: settings() }))
  const { doc, filename } = buildReportPdf({ entries, project: 'Acme', metric: false })
  assert.equal(filename, 'pallet-load-Acme.pdf')
  assert.ok(doc.getNumberOfPages() >= 2)
  const all = doc.output()
  for (const word of ['Acme / SKU 2', 'Passed', 'DISCLAIMER', 'Layer plan']) assert.ok(all.includes(word), word)
  assert.match(all, /0.84 0.74 0.56 rg/) // the carton colour
})
