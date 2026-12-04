import test from 'node:test'
import assert from 'node:assert/strict'
import { buildElevationReportPdf, heaviestLoad } from '../src/features/system-configurator/elevation-report-pdf.ts'

const elevation = (name, beams, tops, pallets = 2) => ({
  name,
  config: { pallets, floorLoad: true },
  derived: {
    overall: { height: tops.at(-1) + 76 }, beamLength: beams, postWidth: 3, beamSize: 4,
    levels: [0, ...tops].map((beamTop, level) => ({ level, beamTop, open: 64 })),
    levelLoads: [0, ...tops].map((_, level) => ({ level, palletH: 5.5, loadH: 58, loadWidth: 40, palletLength: 40, wt: 2100 })),
  },
})
const info = { maxLoadLb: 2200, clientName: 'Client', projectId: 'D-0533' }
const three = [elevation('SH-96', 96, [68, 136, 204]), elevation('SS-96', 96, [68, 136]), elevation('SS-60', 60, [68, 136], 1)]

test('one sheet gathers every configuration, with the allowable load, and only the drawing', () => {
  const { doc, filename, sheets } = buildElevationReportPdf(three, info)
  assert.equal(sheets, 1)
  assert.equal(doc.getNumberOfPages(), 1)
  assert.equal(filename, 'elevation-report-D-0533.pdf')
  const all = doc.output()
  for (const word of ['ELEVATION REPORT', 'MAXIMUM ALLOWABLE 2,200 LBS.', 'Elevation SH-96', 'Elevation SS-96', 'Elevation SS-60', 'Side View', '58"H'])
    assert.ok(all.includes(word), word)
  for (const word of ['SAFETY INSTRUCTIONS', 'DO NOT CLIMB', 'CLIENT NAME', 'APPROVAL DATE']) assert.ok(!all.includes(word), word)
})

test('each zone of the building has its own roof and clear height', () => {
  const roofed = three.map((e, i) => ({ ...e, ceilingIn: i ? 212 : 444 }))
  const all = buildElevationReportPdf(roofed, info).doc.output()
  for (const word of ["(444\")", "([37'])", "(212\")", "([17'-8\"])"]) assert.ok(all.includes(word), word)
})

test('many configurations continue on a second sheet', () => {
  const many = Array.from({ length: 7 }, (_, i) => elevation(`C${i + 1}`, 96, [68, 136]))
  const { doc } = buildElevationReportPdf(many, info)
  assert.equal(doc.getNumberOfPages(), 2)
  assert.ok(doc.output().includes('Elevation C7'))
})

test('the report is refused without a load, or with one under the heaviest product', () => {
  assert.equal(heaviestLoad(three), 2100)
  assert.throws(() => buildElevationReportPdf(three, { ...info, maxLoadLb: 0 }), /maximum allowable load/)
  assert.throws(() => buildElevationReportPdf(three, { ...info, maxLoadLb: 2000 }), /2,100 lb/)
  assert.throws(() => buildElevationReportPdf([], info), /no configuration/)
})

test('the report takes the client, the project ID and the clear height from the project', async () => {
  const { reportPrefill } = await import('../src/features/system-configurator/elevation-report-prefill.ts')
  const named = reportPrefill({ name: 'D-0523 - Dura Pak - Extra Protection (Zoho)', requirements: [{ key: 'height', value: 9, confirmed: true }] })
  assert.deepEqual([named.clientName, named.projectId, named.clearHeightIn], ['Dura Pak', 'D-0523', 354])
  const linked = reportPrefill({ name: 'x', zoho_link: { deal: { account: 'Jenaco', number: 'D-0574' } }, tool_settings: { warehouse: { building: { height: 22 } } } })
  assert.deepEqual([linked.clientName, linked.projectId, linked.clearHeightIn], ['Jenaco', 'D-0574', 264])
  const bare = reportPrefill({ name: 'North Logistics Hub', requirements: [{ key: 'height', value: 9, confirmed: false }] })
  assert.deepEqual([bare.clientName, bare.projectId, bare.clearHeightIn], ['North Logistics Hub', '', 0])
})

test('the elevations give the beam height, the gaps across the bay, the clearance under the beam and the store organizer', async () => {
  const { gapsAcross, clearanceOver } = await import('../src/features/system-configurator/elevation-report-pdf.ts')
  assert.deepEqual(gapsAcross(96, [{ left: 6, width: 40 }, { left: 50, width: 40 }]), [6, 4, 6])
  const derived = { beamSize: 4, levels: [{ level: 0 }, { level: 1, beamTop: 68, base: 68, under: 64 }] }
  assert.equal(clearanceOver(derived, derived.levels[0], 58), 6)
  assert.equal(clearanceOver(derived, derived.levels[1], 58), null)
  const bins = elevation('ORG', 96, [68, 136])
  bins.config = { pallets: 2, floorLoad: false, orgBinH: 12 }
  bins.derived.levels[0].organizer = true
  const all = buildElevationReportPdf([bins], info).doc.output()
  for (const word of ['STORE ORGANIZER', '(Beam)', '(4")', '(5.3")']) assert.ok(all.includes(word), word)
})

test('left end, middle and right end bays are named, with the frame heights of the end bays', async () => {
  const { bayOf } = await import('../src/features/system-configurator/elevation-report-pdf.ts')
  const bay = (type) => {
    const e = elevation(type, 96, [68, 136])
    e.config.bayType = type
    Object.assign(e.derived, { Hmid: 156, Hend: 204, overall: { height: type === 'middle' ? 156 : 204 } })
    return e
  }
  assert.deepEqual(bayOf(bay('left')), { label: 'LEFT END BAY', left: 204, right: 156, end: 'left' })
  assert.deepEqual(bayOf(bay('right')), { label: 'RIGHT END BAY', left: 156, right: 204, end: 'right' })
  assert.deepEqual(bayOf(bay('middle')), { label: 'MIDDLE BAY', left: 156, right: 156, end: null })
  const all = buildElevationReportPdf(['left', 'middle', 'right'].map(bay), info).doc.output()
  for (const word of ['LEFT END BAY', 'MIDDLE BAY', 'RIGHT END BAY']) assert.ok(all.includes(word), word)
})
