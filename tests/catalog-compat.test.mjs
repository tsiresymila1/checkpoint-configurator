import assert from 'node:assert/strict'
import {test} from 'node:test'
import {checkEquipment,isEquipmentCategory,rankEquipment,withinBudget} from '../src/features/catalog/compat.ts'

const item=(...pairs)=>({attributes:pairs.map(([label,value,unit=''])=>({label,value,unit}))})
const system=item(['Max storage height','11','m'],['Aisle width','3.4','m'],['Load capacity','1000','kg'])

test('a machine fits when it lifts high enough, needs no more aisle and carries the load',()=>{
  const reach=item(['Lift height','11.5','m'],['Min aisle width','2.8','m'],['Load capacity','1600','kg'])
  const r=checkEquipment(system,reach)
  assert.equal(r.verdict,'fits'); assert.deepEqual(r.checks.map(c=>c.status),['ok','ok','ok'])
  assert.match(r.checks[0].detail,/Lifts to 37.7 ft, the system stores up to 36.1 ft/)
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

import {canonicalLoad,handlesLoads,isStorage,loadsOf,splitList,unitLoads,worksWith} from '../src/features/catalog/compat.ts'

test('a system lists the machine types it works with: another type is ruled out, a machine without a type is to check', () => {
  const driveIn = item(['Compatible equipment', 'Counterbalance forklift, Reach truck'], ['Max storage height', '6', 'm'])
  const vna = item(['Equipment type', 'VNA truck'], ['Lift height', '13', 'm'])
  const reach = item(['Equipment type', 'Reach truck'], ['Lift height', '12', 'm'])
  assert.equal(checkEquipment(driveIn, vna).verdict, 'no')
  assert.deepEqual(checkEquipment(driveIn, vna).checks[0], {label: 'Type', status: 'fail', detail: 'A vna truck is not used with this system'})
  assert.equal(checkEquipment(driveIn, reach).checks[0].status, 'ok')
  assert.equal(checkEquipment(driveIn, item(['Lift height', '12', 'm'])).checks[0].status, 'unknown')
  // a system with no list: no type row at all (the three figures only)
  assert.equal(checkEquipment(item(['Max storage height', '6', 'm']), vna).checks.length, 3)
})

test('selecting a storage system keeps the equipment that works with it', () => {
  const driveIn = item(['Compatible equipment', 'Counterbalance forklift, Reach truck'])
  const vnaRack = item(['Compatible equipment', 'VNA truck'])
  const vna = item(['Equipment type', 'VNA truck']), reach = item(['Equipment type', 'Reach truck'])
  assert.deepEqual(worksWith([driveIn], vna), []); assert.deepEqual(worksWith([driveIn], reach), [0])
  assert.deepEqual(worksWith([driveIn, vnaRack], vna), [1])  // several systems: the machine fits any of them
  assert.equal(isStorage(driveIn), true); assert.equal(isStorage(reach), false)
})

test('unit loads: pallets, cases, totes and units, whatever the way they are written', () => {
  assert.equal(canonicalLoad('Each / piece'), 'Unit'); assert.equal(canonicalLoad('pieces'), 'Unit'); assert.equal(canonicalLoad('Unit'), 'Unit')
  assert.equal(canonicalLoad('Cases'), 'Case / carton'); assert.equal(canonicalLoad('Tote / bin'), 'Tote / bin'); assert.equal(canonicalLoad('boat'), null)
  assert.deepEqual(splitList('Pallet, Case / carton ;Tote / bin'), ['Pallet', 'Case / carton', 'Tote / bin'])
  assert.deepEqual(unitLoads(item(['Unit loads handled', 'Pallet, Case / carton'])), ['Pallet', 'Case / carton'])
  assert.deepEqual(unitLoads(item(['Product type', 'Unit'])), ['Unit'])
  assert.deepEqual(loadsOf({hPallet: true, hCase: false, hTote: true, hEach: true}), ['Pallet', 'Tote / bin', 'Unit'])
})

test('the unit loads ticked update the storage and the equipment: what handles none of them goes, what does not say stays', () => {
  const pallets = ['Pallet']
  assert.equal(handlesLoads(item(['Product type', 'Pallet']), pallets), true)
  assert.equal(handlesLoads(item(['Product type', 'Unit']), pallets), false)
  assert.equal(handlesLoads(item(['Unit loads handled', 'Pallet, Case / carton']), ['Case / carton']), true)
  assert.equal(handlesLoads(item(['Unit loads handled', 'Pallet']), ['Tote / bin', 'Unit']), false)
  assert.equal(handlesLoads(item(['Weight', '5']), pallets), true)
})

test('heights and aisles are compared in their own unit: feet against metres against inches', () => {
  const rack = item(['Max storage height', '36', 'ft'], ['Aisle width', '11', 'ft'])
  // 12 m = 39.4 ft lifts higher than 36 ft; 2.8 m = 9.2 ft is narrower than 11 ft
  const metric = item(['Lift height', '12', 'm'], ['Min aisle width', '2.8', 'm'])
  assert.deepEqual(checkEquipment(rack, metric).checks.map(c => c.status), ['ok', 'ok', 'unknown'])
  // 400 in = 33.3 ft is too low for 36 ft; 150 in = 12.5 ft is wider than the 11 ft aisle
  const inches = item(['Lift height', '400', 'in'], ['Min aisle width', '150', 'in'])
  assert.deepEqual(checkEquipment(rack, inches).checks.map(c => c.status), ['fail', 'fail', 'unknown'])
  assert.match(checkEquipment(rack, inches).checks[0].detail, /Lifts to 33\.3 ft, the system stores up to 36 ft/)
  // no unit written: feet, the unit of the shop
  assert.equal(checkEquipment(item(['Max storage height', '30']), item(['Lift height', '39'])).checks[0].status, 'ok')
})

test('the building of the project limits the height a machine has to reach, and decides when the system does not say', () => {
  const FT = 0.3048
  const tall = item(['Max storage height', '40', 'ft'])
  const site = { usableHeightM: 20 * FT }                       // 20 ft usable under the sprinklers
  const reach = item(['Lift height', '25', 'ft']), short = item(['Lift height', '10', 'ft'])
  // without the building the 25 ft machine cannot serve a 40 ft system; with a 20 ft building it can
  assert.equal(checkEquipment(tall, reach).checks.find(c=>c.label==='Height').status, 'fail')
  const withSite = checkEquipment(tall, reach, site).checks.find(c=>c.label==='Height')
  assert.equal(withSite.status, 'ok'); assert.match(withSite.detail, /Lifts to 25 ft, the building leaves 20 ft/)
  assert.equal(checkEquipment(tall, short, site).checks.find(c=>c.label==='Height').status, 'fail')
  // a system that does not give its height: the building alone decides
  const unknown = item(['Compatible equipment', 'Reach truck'])
  assert.equal(checkEquipment(unknown, reach).checks.find(c=>c.label==='Height').status, 'unknown')
  assert.equal(checkEquipment(unknown, reach, site).checks.find(c=>c.label==='Height').status, 'ok')
  assert.equal(checkEquipment(unknown, short, site).checks.find(c=>c.label==='Height').status, 'fail')
  // a low system under a tall building: the system's own height counts
  assert.match(checkEquipment(item(['Max storage height', '12', 'ft']), reach, site).checks.find(c=>c.label==='Height').detail, /the system stores up to 12 ft/)
  // ranking and "works with" take the building too
  assert.deepEqual(worksWith([unknown], short, site), []); assert.deepEqual(worksWith([unknown], reach, site), [0])
  assert.equal(rankEquipment(unknown, [short, reach], null, site)[0].machine, reach)
})
