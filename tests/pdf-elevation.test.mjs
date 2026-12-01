import test from 'node:test'
import assert from 'node:assert/strict'

test('the elevation PDF has a front and a side view and no bill of materials', async () => {
  const { buildElevationPdf } = await import('../src/features/system-configurator/pdf-elevation.ts')
  const { doc } = buildElevationPdf({
    config: { bays: 3, pallets: 2, floorLoad: true },
    derived: {
      overall: { length: 360, depth: 48, height: 276 }, beamLength: 114, frameDepth: 48, beamSize: 4, estSteelLb: 2700,
      postDepth: 3, postWidth: 3, palletGap: 4,
      levels: [{ level: 0, opening: 66, beamTop: 0 }, { level: 1, opening: 66, beamTop: 70 }, { level: 2, opening: 66, beamTop: 140 }],
      levelLoads: [0, 1, 2].map((level) => ({ level, name: 'Cereal', palletH: 5.55, palletDepth: 40, loadDepth: 42, loadH: 60 })),
    },
    bom: [{ sec: 'Frames', item: 'Posts', qty: 8, spec: 'x' }],
    skus: [],
  })
  assert.equal(doc.getNumberOfPages(), 2)
  const all = doc.output()
  assert.match(all, /SIDE ELEVATION/)
  assert.match(all, /MAXIMUM/)
  assert.match(all, /Elevation - 3 bays/)
  assert.match(all, /frame height/)
  assert.match(all, /frame width/)
  assert.match(all, /Product to post/)
  assert.match(all, /Overhang of the load/)
  assert.match(all, /Clear height/)
  assert.doesNotMatch(all, /BILL OF MATERIALS/)
})
