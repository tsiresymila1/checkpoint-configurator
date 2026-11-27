import assert from 'node:assert/strict'
import {test} from 'node:test'
import {formatLength,modelFormat,UNIT,viewDirection,VIEWS} from '../src/features/catalog/model-format.ts'

test('a glTF binary is told from an STL by its first four letters', () => {
  assert.equal(modelFormat(new TextEncoder().encode('glTF\u0002\u0000\u0000\u0000')), 'glb')
  assert.equal(modelFormat(new TextEncoder().encode('solid cube')), 'stl')
  assert.equal(modelFormat(new Uint8Array([0, 0, 0, 0, 0])), 'stl')
  assert.equal(modelFormat(new Uint8Array([0x67, 0x6c])), 'stl')
})

test('lengths are said in the unit of the file', () => {
  assert.equal(UNIT.stl, 'mm'); assert.equal(UNIT.glb, 'm')
  assert.equal(formatLength(3400, 'mm'), '3,400 mm'); assert.equal(formatLength(12.34, 'mm'), '12.3 mm')
  assert.equal(formatLength(3.4, 'm'), '3.40 m'); assert.equal(formatLength(0.1234, 'm'), '0.12 m')
})

test('the standard views stand where a CAD user expects them, for a Z-up CAD file and a Y-up glTF', () => {
  assert.deepEqual(VIEWS, ['Front', 'Back', 'Left', 'Right', 'Top', 'Isometric'])
  assert.deepEqual(viewDirection('Front', true), [0, -1, 0])
  assert.deepEqual(viewDirection('Right', true), [1, 0, 0])
  assert.deepEqual(viewDirection('Top', true), [0, -0.001, 1])
  // glTF: up is Y and the front looks at +Z: CAD (x, y, z) becomes (x, z, -y)
  assert.deepEqual(viewDirection('Front', false), [0, 0, 1])
  assert.deepEqual(viewDirection('Top', false).map(v => Math.round(v * 1000) / 1000), [0, 1, 0.001])
  assert.deepEqual(viewDirection('Left', false), [-1, 0, 0])
})
