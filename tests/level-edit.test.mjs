import test from 'node:test'
import assert from 'node:assert/strict'
import { addLevel, moveBeam, removeLevel } from '../src/features/system-configurator/level-edit.ts'

const config = () => ({ levels: 3, levelOpen: [null, null, null, null], levelDeck: [null, 'none', 'bars', 'wire'], levelOrg: [], levelSkus: { 0: 'A', 1: 'B', 2: ['C', 'D'], 3: 'E' } })
const openings = [60, 60, 60, 60]
const BEAM = 4
// the top of each beam from the openings
const tops = (o) => o.slice(0, -1).reduce((list, v) => [...list, (list.at(-1) ?? 0) + v + BEAM], [])
const opens = (c) => c.levelOpen.map((v, i) => v ?? openings[i])

test('a beam moves alone: the opening under it takes what the one over it gives', () => {
  const { config: next, delta } = moveBeam(config(), openings, 2, 10)
  assert.equal(delta, 10)
  assert.deepEqual(tops(opens(next)), [64, 138, 192])
})

test('a beam stops before an opening gets too small, and the top beam has no limit above', () => {
  assert.equal(moveBeam(config(), openings, 2, 500).delta, 48)
  assert.equal(moveBeam(config(), openings, 2, -500).delta, -48)
  assert.equal(moveBeam(config(), openings, 3, 500).delta, 500)
  assert.equal(moveBeam(config(), openings, 0, 10).delta, 0)
})

test('a level added above takes the deck and the products of the one it comes from', () => {
  const next = addLevel(config(), 2)
  assert.equal(next.levels, 4)
  assert.deepEqual(next.levelDeck, [null, 'none', 'bars', 'bars', 'wire'])
  assert.deepEqual(next.levelSkus, { 0: 'A', 1: 'B', 2: ['C', 'D'], 3: ['C', 'D'], 4: 'E' })
  assert.equal(addLevel({ ...config(), levels: 10 }, 10).levels, 10)
})

test('a level removed leaves the other beams where they are', () => {
  const next = removeLevel(config(), openings, BEAM, 2)
  assert.equal(next.levels, 2)
  assert.deepEqual(next.levelSkus, { 0: 'A', 1: 'B', 2: 'E' })
  assert.deepEqual(next.levelDeck, [null, 'none', 'wire'])
  assert.deepEqual(tops([next.levelOpen[0] ?? 60, next.levelOpen[1], 60]), [64, 192])
  assert.equal(removeLevel({ ...config(), levels: 1 }, openings, BEAM, 1).levels, 1)
})
