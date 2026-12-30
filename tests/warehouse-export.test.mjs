import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { layout, newStudy } from '../src/warehouse-study.ts'
import { warehouseModel } from '../src/warehouse-export.ts'

test('the 3D model has the floor, the columns and one named group per row, in metres', () => {
  const s = newStudy()
  const root = warehouseModel(s)
  const rows = root.children.filter((c) => c.type === 'Group')
  assert.equal(rows.length, layout(s).rows)
  assert.equal(rows[0].name, 'Row 1')
  assert.ok(rows[0].children.some((m) => /uprights/.test(m.name)) && rows[0].children.some((m) => /beams/.test(m.name)) && rows[0].children.some((m) => /loads/.test(m.name)))
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3())
  // The columns of the walls stand half outside, and are 2 ft wide as in the study.
  assert.ok(Math.abs(size.x - (s.building.width + s.building.columnWidth) * 0.3048) < 0.01)
  assert.ok(Math.abs(size.z - (s.building.length + s.building.columnDepth) * 0.3048) < 0.01)
})
