import {test} from 'node:test'
import assert from 'node:assert/strict'
import {example,palletPatterns,palletTotals,layerBoxes,validatePallet} from '../src/pallet-engine.ts'
import {createBagGeometry} from '../src/pallet-geometry.ts'
for(const [length,width] of [[400,300],[310,220],[700,500],[1201,1001],[20,20]]){
  test(`patterns remain within pallet without overlaps: ${length} × ${width}`,()=>{
    const p={...example,length,width}
    const patterns=palletPatterns(p)
    for(const pat of patterns)for(const alignment of ['parallel','mirror-x','mirror-y','rotate']){
      const boxes=layerBoxes(pat,p,1,alignment)
      for(const b of boxes)assert(b.x>=0&&b.y>=0&&b.x+b.length<=p.palletLength&&b.y+b.width<=p.palletWidth)
      for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
        const a=boxes[i],b=boxes[j]
        assert(a.x+a.length<=b.x||b.x+b.length<=a.x||a.y+a.width<=b.y||b.y+b.width<=a.y)
      }
    }
    for(let i=1;i<patterns.length;i++)assert(patterns[i-1].boxes.length>=patterns[i].boxes.length)
  })
}
test('mixed rows fill industrial pallet and totals include empty pallet',()=>{
  const pattern=palletPatterns(example)[0],t=palletTotals(example,pattern)
  assert.equal(t.perLayer,10);assert.equal(t.coverage,100);assert.equal(t.units,50);assert.equal(t.weight,525);assert.equal(t.height,1402)
  assert(t.heightOK&&t.weightOK)
  const constrained=palletTotals({...example,maxHeight:1400,maxWeight:500},pattern)
  assert(!constrained.heightOK&&!constrained.weightOK)
})
test('invalid inputs and oversize cartons do not produce a layout',()=>{
  for(const p of [{...example,width:0},{...example,layers:1.5},{...example,weight:NaN}]){assert(validatePallet(p));assert.equal(palletPatterns(p).length,0)}
  assert.equal(palletPatterns({...example,length:2000,width:2000}).length,0)
})
test('manual quantity is exact and centered, including mirrored layers',()=>{
  const patterns=palletPatterns(example,{quantity:7})
  assert(patterns.length)
  for(const pat of patterns){
    assert.equal(pat.boxes.length,7)
    for(const b of layerBoxes(pat,example,1,'rotate'))assert(b.x>=0&&b.y>=0&&b.x+b.length<=example.palletLength&&b.y+b.width<=example.palletWidth)
  }
  assert.equal(palletPatterns(example,{quantity:501}).length,0)
})
test('overhang is centered and constrained on each side',()=>{
  const p={...example,length:410,width:505}
  const patterns=palletPatterns(p,{overhang:20})
  assert(patterns.length)
  for(const pat of patterns)for(const b of pat.boxes){assert(b.x>=-20&&b.y>=-20);assert(b.x+b.length<=p.palletLength+20&&b.y+b.width<=p.palletWidth+20)}
  const t=palletTotals(p,patterns[0]);assert(t.overhangLength<=20&&t.overhangWidth<=20)
  assert.equal(palletPatterns(p,{overhang:151}).length,0)
})
test('bag mesh is finite and contained in its measured unit envelope',()=>{
  const g=createBagGeometry(),pos=g.attributes.position
  for(let i=0;i<pos.count;i++)for(const v of [pos.getX(i),pos.getY(i),pos.getZ(i)])assert(Number.isFinite(v)&&Math.abs(v)<=.500001)
  assert(g.boundingBox.max.x>.49&&g.boundingBox.max.y>.49&&g.boundingBox.max.z>.49)
  g.dispose()
})
