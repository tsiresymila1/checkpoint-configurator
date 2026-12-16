import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { briefFromProject, designFromBrief } from '../src/features/system-configurator/agents/pipeline.ts'
import { toSTEP } from '../src/features/system-configurator/step-export.ts'

const skus = [{ id: 'A', name: 'A', l: 48, w: 40, h: 60, wt: 1800 }]

test('the analyser keeps only confirmed requirements and says what is missing', () => {
  const brief = briefFromProject(skus, 0, [{ key: 'levels', value: 4, confirmed: true }, { key: 'aisle', value: 3, confirmed: false }])
  assert.equal(brief.requirements.beamLevels, 3)
  assert.equal(brief.requirements.aisleIn, undefined)
  assert.ok(brief.openQuestions.some((q) => /Clear height/.test(q)))
})

test('the proposal is the highest layout that passes under the roof', () => {
  const { proposal, report } = designFromBrief(briefFromProject(skus, 264))
  assert.notEqual(report.verdict, 'fail')
  assert.equal(proposal.config.pallets, 2)
  const higher = designFromBrief(briefFromProject(skus, 400)).proposal.config.levels
  assert.ok(higher > proposal.config.levels, `${higher} > ${proposal.config.levels}`)
})

test('a building too low for any beam level gives no proposal and the reason', () => {
  const { proposal, report } = designFromBrief(briefFromProject(skus, 80))
  assert.equal(proposal, null)
  assert.ok(report.checks.some((c) => c.s === 'bad' && /clear height/.test(c.t)))
})

test('STEP: one solid of six faces for a box, in inches, Z up', () => {
  const root = new THREE.Group()
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 10, 4))
  box.position.y = 5
  box.userData.part = { type: 'beam' }
  root.add(box)
  const step = toSTEP(root)
  assert.match(step, /^ISO-10303-21;/)
  assert.equal(step.match(/FACETED_BREP\('Beam'/g).length, 1)
  assert.equal(step.match(/=FACE_SURFACE/g).length, 6)
  assert.match(step, /CONVERSION_BASED_UNIT\('INCH'/)
  assert.match(step, /CARTESIAN_POINT\('',\(1\.,-2\.,10\.\)\)/)
})
