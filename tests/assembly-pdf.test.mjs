import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate } from '../src/features/system-configurator/domain/evaluate.ts'
import { buildAssemblyPdf } from '../src/features/system-configurator/assembly-pdf.ts'

const skus = [{ id: 'A', name: 'A', l: 48, w: 40, h: 60, wt: 1800 }]

test('the assembly drawings give the parts list, the four steps and the two connections, for each rack system', () => {
  for (const slot of ['redirack', 'teardrop', 'bolted']) {
    const { config, derived, bom } = evaluate({ slot, skuIds: ['A'] }, skus)
    const { doc, filename } = buildAssemblyPdf({ name: 'Configuration 1', config, derived, bom })
    assert.ok(doc.getNumberOfPages() >= 3)
    assert.equal(filename, 'assembly-Configuration-1.pdf')
    const all = doc.output()
    for (const word of ['Parts list', 'Assembly sequence', 'Detail A', 'Detail B', 'Anchor bolts', 'Beam end connectors']) assert.ok(all.includes(word), `${slot}: ${word}`)
    assert.ok(!all.includes('NaN') && !all.includes('undefined'), slot)
  }
})
