import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shuttlePosition,liftPosition,createMheMotion,advanceMheMotion} from '../src/warehouse-motion.ts'

test('MHE choose independent trips, speeds and pauses while staying inside their assigned segment',()=>{
  const rng = seed => () => {seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const random=rng(42),otherRandom=rng(99);
  const a=createMheMotion(10,100,random),b=createMheMotion(10,100,otherRandom);
  assert.notEqual(a.position,b.position);assert.notEqual(a.speed,b.speed);assert.notEqual(a.wait,b.wait);
  const speeds=new Set(),destinations=new Set(),directions=new Set();
  for(let i=0;i<12000;i++){
    const before=a.position,waiting=a.wait;
    advanceMheMotion(a,.05,random);advanceMheMotion(b,.05,otherRandom);
    assert(a.position>=10&&a.position<=100);assert(b.position>=10&&b.position<=100);
    assert(a.speed>=2&&a.speed<=6);assert(Math.abs(a.position-before)<=.3+1e-9);
    if(waiting>=.05)assert.equal(a.position,before);
    speeds.add(a.speed);destinations.add(a.target);directions.add(a.direction);
  }
  assert(speeds.size>3&&destinations.size>3);assert.deepEqual([...directions].sort(),[-1,1]);
  const paused=structuredClone(a);advanceMheMotion(a,0,random);assert.deepEqual(a,paused);
  for(const [start,end] of [[5,5],[5,4]]){const m=createMheMotion(start,end,random);advanceMheMotion(m,100,random);assert.equal(m.position,start);}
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
