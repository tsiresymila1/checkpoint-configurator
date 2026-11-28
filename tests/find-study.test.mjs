import assert from 'node:assert/strict'
import {test} from 'node:test'
import {answersFromStudy} from '../src/features/catalog/find-study.ts'

test('the warehouse study gives the clear height, the shifts and the pallets per hour', () => {
  const study = {version: 1, building: {height: 22}, shifts: [
    {name: 'Morning', inbound: 100, outbound: 150, hours: 8, operators: 4},
    {name: 'Afternoon', inbound: 80, outbound: 120, hours: 8, operators: 4},
  ]}
  const {patch, lines} = answersFromStudy(study)
  assert.equal(patch.H, 6.71)                 // 22 ft = 6.71 m for the rules (shown back as 22 ft)
  assert.equal(patch.shifts, 2)
  assert.equal(patch.pIn, 13); assert.equal(patch.pOut, 19)   // the busiest shift: 100/8 and 150/8
  assert.equal(lines.length, 2); assert.match(lines[0], /Clear height 22 ft from the warehouse study$/); assert.match(lines[1], /2 shifts, up to 13 pallets\/h in and 19 out/)
})

test('only what the study says is proposed', () => {
  assert.deepEqual(answersFromStudy(undefined), {patch: {}, lines: []})
  assert.deepEqual(answersFromStudy({version: 2, building: {height: 20}}), {patch: {}, lines: []})
  const {patch} = answersFromStudy({version: 1, building: {height: 0}, shifts: [{inbound: 10, outbound: 10, hours: 0}]})
  assert.deepEqual(patch, {})
  // more than three shifts are three, an enormous rate is kept inside the questions' range
  const many = answersFromStudy({version: 1, shifts: Array.from({length: 5}, () => ({inbound: 9000, outbound: 100, hours: 1}))}).patch
  assert.equal(many.shifts, 3); assert.equal(many.pIn, 500)
})
