import assert from 'node:assert/strict'
import fs from 'node:fs'
import {test} from 'node:test'
import {describe,fromGroup,toGroup,newAtom,fieldInfo,FIELDS} from '../src/features/catalog/fit/conditions.ts'
import {RULE_FIELDS} from '../src/features/catalog/fit/criteria.ts'

const starter=JSON.parse(fs.readFileSync(new URL('../backend/features/catalog/fit_starter.json',import.meta.url),'utf8'))
const conditions=starter.flatMap(t=>[...t.gates,...t.rules].map(r=>r.when))

test('every rule of the starter templates can be edited as a list of tests and comes back unchanged',()=>{
  assert.equal(conditions.length,169)
  for(const c of conditions){
    const group=toGroup(c)
    assert.ok(group,JSON.stringify(c))
    assert.deepEqual(JSON.parse(JSON.stringify(fromGroup(group))),c)
  }
})

test('a condition reads as a sentence, with the words of the questions',()=>{
  assert.equal(describe({all:[{field:'ppSku',op:'>=',value:2},{field:'ppSku',op:'<=',value:6}]}),'Pallets per SKU ≥ 2 and Pallets per SKU ≤ 6')
  assert.equal(describe({field:'temp',op:'==',value:'frozen'}),'Temperature = Frozen')
  assert.equal(describe({field:'labor',op:'>=',value:1}),'Labour market ≥ Tight')
  assert.equal(describe({not:{field:'hPallet'}}),'Pallets: no')
  assert.equal(describe({field:'hTote'}),'Totes / bins already in use: yes')
  assert.equal(describe({any:[{field:'ind',op:'==',value:'3pl'},{field:'horizon',op:'==',value:0}]}),'Industry / operation = 3PL / contract logistics or Commitment horizon = Short')
  assert.equal(describe({field:'cSkus',op:'<=',other:'pSkus',times:1.2}),'Case / tote pick SKUs ≤ Active pallet SKUs × 1.2')
  assert.equal(describe({field:'H',op:'<',value:8}),'Clear height < 8 m')
  assert.equal(describe({field:'pPosD',op:'<',value:2000}),'Design positions (with growth) < 2000 positions')
})

test('a condition nested deeper than the editor builds is kept as it is, not flattened',()=>{
  const nested={all:[{field:'H',op:'>',value:3},{any:[{field:'hTote'},{field:'hEach'}]}]}
  assert.equal(toGroup(nested),null)
  assert.match(describe(nested),/nested/)
  assert.equal(toGroup({not:{field:'H',op:'>',value:3}}),null)
})

test('a new test starts with a value that makes sense for its question',()=>{
  assert.deepEqual(newAtom('hTote'),{field:'hTote',test:'yes',op:'==',value:true})
  assert.deepEqual(newAtom('temp'),{field:'temp',test:'cmp',op:'==',value:'ambient'})
  assert.deepEqual(newAtom('horizon'),{field:'horizon',test:'cmp',op:'==',value:0})
  assert.deepEqual(newAtom('H'),{field:'H',test:'cmp',op:'>=',value:4})
  assert.deepEqual(fromGroup({mode:'all',atoms:[newAtom('hEach')]}),{field:'hEach'})
})

test('the editor offers exactly the names a rule may use',()=>{
  assert.deepEqual(FIELDS.map(f=>f.id).sort(),[...RULE_FIELDS].sort())
  assert.equal(fieldInfo('nothing').label,'nothing')
})
