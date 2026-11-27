import assert from 'node:assert/strict'
import {test} from 'node:test'
import {checkEquipment,isEquipmentCategory,rankEquipment,withinBudget} from '../src/features/catalog/compat.ts'

const item=(...pairs)=>({attributes:pairs.map(([label,value,unit=''])=>({label,value,unit}))})
const system=item(['Max storage height','11','m'],['Aisle width','3.4','m'],['Load capacity','1000','kg'])

test('a machine fits when it lifts high enough, needs no more aisle and carries the load',()=>{
  const reach=item(['Lift height','11.5','m'],['Min aisle width','2.8','m'],['Load capacity','1600','kg'])
  const r=checkEquipment(system,reach)
  assert.equal(r.verdict,'fits'); assert.deepEqual(r.checks.map(c=>c.status),['ok','ok','ok'])
  assert.match(r.checks[0].detail,/Lifts to 11.5 m, the system stores up to 11 m/)
})

test('one comparison that fails rules the machine out, and says which',()=>{
  const low=item(['Lift height','7','m'],['Min aisle width','2.8','m'],['Load capacity','1600','kg'])
  const r=checkEquipment(system,low)
  assert.equal(r.verdict,'no'); assert.deepEqual(r.checks.map(c=>c.status),['fail','ok','ok'])
  const wide=item(['Lift height','12','m'],['Min aisle width','3.6','m'],['Load capacity','1600','kg'])
  assert.equal(checkEquipment(system,wide).checks[1].status,'fail')
  const weak=item(['Lift height','12','m'],['Min aisle width','3','m'],['Load capacity','800','kg'])
  assert.equal(checkEquipment(system,weak).checks[2].status,'fail')
})

test('what is not stated is to check, never a refusal',()=>{
  const half=item(['Lift height','12','m'])
  const r=checkEquipment(system,half)
  assert.equal(r.verdict,'check'); assert.deepEqual(r.checks.map(c=>c.status),['ok','unknown','unknown'])
  assert.match(r.checks[1].detail,/the machine does not state it/)
  assert.match(checkEquipment(item(),half).checks[0].detail,/the system does not state it/)
  assert.equal(checkEquipment(item(),item()).verdict,'check')
  // a text in place of a number is not a number
  assert.equal(checkEquipment(system,item(['Lift height','high'])).checks[0].status,'unknown')
})

test('the budget leaves out the machines known to cost more, and keeps the ones without a price',()=>{
  assert.equal(withinBudget(item(['Price','30,000','CAD']),40000),true)
  assert.equal(withinBudget(item(['Price','52000','CAD']),40000),false)
  assert.equal(withinBudget(item(),40000),true)
  assert.equal(withinBudget(item(['Price','52000']),null),true)
})

test('the machines come with the ones that fit first, the cheapest first',()=>{
  const fine=(price)=>item(['Lift height','12','m'],['Min aisle width','2.8','m'],['Load capacity','1600','kg'],...(price?[['Price',price]]:[]))
  const a={...fine('50000'),name:'A'}, b={...fine('35000'),name:'B'}, c={...item(['Lift height','5','m']),name:'C'}, d={...item(['Lift height','12','m']),name:'D'}, e={...fine('90000'),name:'E'}
  assert.deepEqual(rankEquipment(system,[c,a,d,b,e],null).map(r=>r.machine.name+':'+r.verdict),['B:fits','A:fits','E:fits','D:check','C:no'])
  assert.deepEqual(rankEquipment(system,[c,a,d,b,e],60000).map(r=>r.machine.name),['B','A','D','C'])
})

test('the equipment categories are the client ones, whatever the case',()=>{
  assert.equal(isEquipmentCategory('material handling equipment'),true)
  assert.equal(isEquipmentCategory('Automation – Vehicles and Robots'),true)
  assert.equal(isEquipmentCategory('Storage Systems'),false); assert.equal(isEquipmentCategory(undefined),false)
})
