import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shuttlePosition,liftPosition,mhePosition} from '../src/warehouse-motion.ts'

test('MHE travel stays on a finite aisle segment, pauses at ends and returns',()=>{
  assert.equal(mhePosition(0,10,100),10)
  assert.equal(mhePosition(.4,10,100),10)
  assert.equal(mhePosition(1,10,100),13)
  assert.equal(mhePosition(15.5,10,100),100)
  assert.equal(mhePosition(16.4,10,100),100)
  assert(mhePosition(17,10,100)<100)
  assert.equal(mhePosition(32,10,100),10)
  for(const [start,end] of [[5,5],[5,4],[10,12],[8,492]])for(let t=-10;t<200;t+=.07){
    const z=mhePosition(t,start,end,2.7);assert(z>=start&&z<=Math.max(start,end))
  }
})
test('Shuttles pause at each end and stay inside the transfer lane',()=>{
  assert.equal(shuttlePosition(0,58),shuttlePosition(.9,58))
  assert.equal(shuttlePosition(9.1,58),shuttlePosition(10.9,58))
  for(let t=0;t<60;t+=.05)assert(Math.abs(shuttlePosition(t,58))<=58/2-.7)
})
test('Lift stops at storage levels and never travels outside them',()=>{
  for(const levels of [1,5,12,22]){
    assert.equal(liftPosition(0,levels),liftPosition(.5,levels))
    for(let t=0;t<150;t+=.05){const y=liftPosition(t,levels);assert(y>=.24-1e-8&&y<=.24+(levels-1)*2+1e-8)}
    if(levels>1)assert.equal(liftPosition(3,levels),2.24)
  }
})
