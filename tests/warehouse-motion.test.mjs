import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shuttlePosition,liftPosition} from '../src/warehouse-motion.ts'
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
