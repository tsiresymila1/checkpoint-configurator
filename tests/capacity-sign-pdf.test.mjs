import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCapacitySignPdf, heaviestLoad } from '../src/features/system-configurator/capacity-sign-pdf.ts'

const elevation = (name, beams, tops, pallets = 2) => ({
  name,
  config: { pallets, floorLoad: true },
  derived: {
    overall: { height: tops.at(-1) + 76 }, beamLength: beams, postWidth: 3, beamSize: 4,
    levels: [0, ...tops].map((beamTop, level) => ({ level, beamTop, open: 64 })),
    levelLoads: [0, ...tops].map((_, level) => ({ level, palletH: 5.5, loadH: 58, loadWidth: 40, palletLength: 40, wt: 2100 })),
  },
})
const info = { maxLoadLb: 2200, clientName: 'Client', designedBy: 'CHECKPOINT GROUP', storageSystem: 'Selective Racking', phsrReference: '', siteAddress: '12 Road, ON', projectId: 'D-0533', drawingRef: '', approvalDate: '' }
const three = [elevation('SH-96', 96, [68, 136, 204]), elevation('SS-96', 96, [68, 136]), elevation('SS-60', 60, [68, 136], 1)]

test('one sheet gathers every configuration, with the allowable load and the safety instructions', () => {
  const { doc, filename, sheets } = buildCapacitySignPdf(three, info)
  assert.equal(sheets, 1)
  assert.equal(doc.getNumberOfPages(), 1)
  assert.equal(filename, 'capacity-sign-D-0533.pdf')
  const all = doc.output()
  for (const word of ['SAFE WORKING LOADS', 'SAFETY INSTRUCTIONS', 'MAXIMUM ALLOWABLE 2,200 LBS.', 'Elevation SH-96', 'Elevation SS-96', 'Elevation SS-60', 'DO NOT CLIMB', 'D-0533'])
    assert.ok(all.includes(word), word)
})

test('each zone of the building has its own roof and clear height', () => {
  const roofed = three.map((e, i) => ({ ...e, ceilingIn: i ? 212 : 444 }))
  const all = buildCapacitySignPdf(roofed, info).doc.output()
  for (const word of ["(444\")", "([37'])", "(212\")", "([17'-8\"])"]) assert.ok(all.includes(word), word)
})

test('many configurations continue on a second sheet', () => {
  const many = Array.from({ length: 7 }, (_, i) => elevation(`C${i + 1}`, 96, [68, 136]))
  const { doc } = buildCapacitySignPdf(many, info)
  assert.equal(doc.getNumberOfPages(), 2)
  assert.ok(doc.output().includes('Elevation C7'))
})

test('the sign is refused without a load, or with one under the heaviest product', () => {
  assert.equal(heaviestLoad(three), 2100)
  assert.throws(() => buildCapacitySignPdf(three, { ...info, maxLoadLb: 0 }), /maximum allowable load/)
  assert.throws(() => buildCapacitySignPdf(three, { ...info, maxLoadLb: 2000 }), /2,100 lb/)
  assert.throws(() => buildCapacitySignPdf([], info), /no configuration/)
})
