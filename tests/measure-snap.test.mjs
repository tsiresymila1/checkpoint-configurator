import test from 'node:test'
import assert from 'node:assert/strict'
import { alignAlong, axisOf, inferAxis, isLevel, levelWith, memberLines, offSegment, onAxis, onSegment, rankSnaps } from '../src/features/system-configurator/measure-snap.ts'

// a pointer looking along -z: it hits the plane of the front at (x, y)
const ray = (x, y) => [[x, y, 100], [0, 0, -1]]
const screen = (p) => [p[0] * 4, p[1] * 4] // 4 pixels to the inch

test('the point of an edge under the pointer stays on the edge', () => {
  assert.deepEqual(onSegment(...ray(30, 5), [0, 0, 0], [96, 0, 0]), [30, 0, 0])
  assert.deepEqual(onSegment(...ray(200, 5), [0, 0, 0], [96, 0, 0]), [96, 0, 0])
  assert.equal(offSegment([10, 5], [0, 0], [100, 0]), 5)
})

test('an end is caught before a middle, a middle before an edge, each within its reach', () => {
  const list = [{ kind: 'edge', point: [1, 0, 0], off: 1 }, { kind: 'midpoint', point: [2, 0, 0], off: 9 }, { kind: 'endpoint', point: [3, 0, 0], off: 11 }, { kind: 'endpoint', point: [4, 0, 0], off: 30 }]
  assert.deepEqual(rankSnaps(list).map((c) => c.point[0]), [3, 2, 1])
})

test('near an axis from the first point, the pointer is held on it', () => {
  const found = inferAxis(...ray(1, 60), [0, 0, 0], screen([1, 60, 0]), screen)
  assert.equal(found.axis, 1)
  assert.deepEqual(found.point, [0, 60, 0])
  assert.equal(inferAxis(...ray(30, 40), [0, 0, 0], screen([30, 40, 0]), screen), null)
  // an axis seen end on says nothing
  assert.equal(onAxis(...ray(3, 3), [0, 0, 0], 2), null)
})

test('a locked axis takes the level of the point caught, and the axis of two points is named', () => {
  assert.deepEqual(levelWith([10, 0, 5], 1, [40, 72, -9]), [10, 72, 5])
  assert.equal(axisOf([0, 0, 0], [96, 0.01, 0]), 0)
  assert.equal(axisOf([0, 0, 0], [96, 30, 0]), -1)
})

test('a brace gives its bottom edge, its centre line and its top edge; a plate or an end gives nothing', () => {
  // a brace 2 in high and 1 in thick running 40 in along z, seen from its side
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  const lines = memberLines([0, 50, 0], axes, [0.5, 1, 20], [1, 0, 0])
  assert.deepEqual(lines.map((l) => [l.name, l.a[1], l.b[2]]), [['Bottom edge', 49, 20], ['Center line', 50, 20], ['Top edge', 51, 20]])
  assert.equal(lines[1].a[0], 0.5) // on the face seen
  assert.deepEqual(memberLines([0, 50, 0], axes, [0.5, 1, 20], [0, 0, 1]), [])
  assert.deepEqual(memberLines([0, 0, 0], axes, [8, 0.5, 8], [0, 1, 0]), [])
})

test('a free point is brought straight under the first one, and level means the same height', () => {
  assert.deepEqual(alignAlong([0, 10, 7], [0, 60, 2], [0, 0, 1]), [0, 10, 2])
  assert.deepEqual(alignAlong([30, 12, 0], [0, 10, 0], [0, 1, 0]), [30, 10, 0])
  assert.equal(isLevel([0, 10, 0], [30, 10, 5]), true)
  assert.equal(isLevel([0, 10, 0], [30, 10.2, 0]), false)
  assert.equal(isLevel([0, 10, 0], [0, 10, 0]), false)
})
