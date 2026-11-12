import assert from 'node:assert/strict'
import {test} from 'node:test'
import {defaults,geometry,conveyorLayout,laneCenter,rackUprights,limits,normalize,resizeForCapacity,FEET_PER_METER} from '../src/automation-model.ts'
test('Uprights stay clear of every carton lane, including odd lane counts and shared boundaries',()=>{
  for(const width of [30,58,61,220]){
    const c={...defaults,width},g=geometry(c),posts=rackUprights(c)
    assert.equal(new Set(posts.map(([x,y,z])=>`${x.toFixed(6)},${y},${z.toFixed(6)}`)).size,posts.length)
    for(const [x] of posts)for(let lane=0;lane<g.lanes;lane++){
      assert(Math.abs(x-laneCenter(lane,g.lanes))>=.98/2+.09/2+.02,'Post intersects a carton or loses its clearance')
    }
    assert(posts.some(([, ,z])=>Math.abs(z+g.rackLength/2)<1e-6))
    assert(posts.some(([, ,z])=>Math.abs(z-g.rackLength/2)<1e-6))
  }
})
test('Concept capacity counts lanes, bays and levels, with geometry within the requested dimensions',()=>{
  for(const length of [30,92,220])for(const width of [30,58,220])for(const height of [10,24,45]){
    const g=geometry({...defaults,length,width,height})
    const ports=conveyorLayout({...defaults,length,width,height})
    assert.equal(g.capacity,(g.bays-g.aisleBays.length)*g.lanes*g.levels-ports.length*2)
    assert(g.rackLength<=length && g.rackWidth<=width && g.levels*2<=height)
  }
})
test('Conveyor count follows independent throughput targets and fits distinct storage lanes',()=>{
  for(const inbound of [20,100,541,2000])for(const outbound of [20,90,482,2000]){
    const c={...defaults,inbound,outbound},ports=conveyorLayout(c),g=geometry(c)
    assert.equal(new Set(ports.map(p=>p.lane)).size,ports.length)
    for(const direction of [false,true]){
      const group=ports.filter(p=>p.outbound===direction),target=direction?outbound:inbound
      assert(group.length<=Math.ceil(target/40))
      assert(Math.abs(group.reduce((n,p)=>n+p.rate,0)-target)<1e-6)
      assert(group.every(p=>p.lane>=0&&p.lane<g.lanes))
    }
  }
  assert(conveyorLayout({...defaults,inbound:200}).filter(p=>!p.outbound).length>conveyorLayout(defaults).filter(p=>!p.outbound).length)
  assert.equal(conveyorLayout({...defaults,inbound:200}).filter(p=>p.outbound).length,conveyorLayout(defaults).filter(p=>p.outbound).length)
})
test('Capacity resizing keeps height and throughput targets and moves footprint in the requested direction',()=>{
  const baseline={...defaults,length:92,width:58,height:24}; const up=resizeForCapacity(baseline,100000),down=resizeForCapacity(baseline,5000)
  assert(geometry(up).capacity>geometry(baseline).capacity)
  assert(geometry(down).capacity<geometry(baseline).capacity)
  for(const c of [up,down])for(const key of ['height','inbound','outbound'])assert.equal(c[key],baseline[key])
  assert.deepEqual(resizeForCapacity(baseline,90000),resizeForCapacity(baseline,80000))
})
test('Stored configurations reject nonnumeric values and clamp values to supported bounds',()=>{
  assert.deepEqual(normalize({length:NaN,width:900,height:-1,inbound:'100',outbound:Infinity}),{length:30,width:220,height:limits.height[0],inbound:20,outbound:20})
})

test('Storage is continuous across its width, with internal transfer lanes deducted from capacity',()=>{
  const g=geometry(defaults)
  for(let lane=1;lane<g.lanes;lane++)assert(Math.abs(laneCenter(lane,g.lanes)-laneCenter(lane-1,g.lanes)-1.2)<1e-6)
  assert(g.aisleBays.length>0)
  assert(g.aisleBays.every(bay=>bay>1&&bay<g.bays-2))
})

test('Racking dimensions have a 10 ft minimum and retain a practical default footprint',()=>{
  for(const key of ['length','width','height'])assert(Math.abs(limits[key][0]*FEET_PER_METER-10)<1e-9);
  assert.deepEqual([defaults.length,defaults.width,defaults.height],[30,30,10]);
  assert.deepEqual(normalize(defaults),defaults);
})
