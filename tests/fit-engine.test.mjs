import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {test} from 'node:test'
import {CRITERIA,RULE_FIELDS,defaults} from '../src/features/catalog/fit/criteria.ts'
import {evaluate,holds,derive,fitWord} from '../src/features/catalog/fit/engine.ts'

// The original: the client's Storage Solution Qualifier, run as it is.
const html=fs.readFileSync(new URL('../docs/qualifier/storage-solution-qualifier.html',import.meta.url),'utf8')
const sandbox={module:{exports:{}},console}
vm.createContext(sandbox)
vm.runInContext(html.split('<script>')[1].split('</script>')[0],sandbox)
const original=sandbox.module.exports

// The same technologies as the Solution Browser stores them: rules written as data.
const starter=JSON.parse(fs.readFileSync(new URL('../backend/features/catalog/fit_starter.json',import.meta.url),'utf8'))
const templates=starter.map(s=>({id:s.key,name:s.name,blurb:s.blurb,fit:{layer:s.layer,level:s.level,rate:s.rate,resource:s.resource,density:s.density,max_height:s.max_height,gates:s.gates,rules:s.rules}}))

const base=defaults()
// the original runs in its own realm: compare plain copies
const plain=x=>JSON.parse(JSON.stringify(x))
const shape=res=>({
  layers:Object.fromEntries(Object.entries(res.layers).map(([layer,list])=>[layer,list.map(x=>({
    id:x.template?x.template.id:x.t.id,
    score:x.score,
    excluded:(x.excluded||x.excl).map(e=>e.label??e.c),
    hits:x.hits.map(h=>[h.points??h.p,h.label??h.c]),
    sizing:x.sizing||x.sz,
  }))])),
  concepts:res.concepts.map(c=>({
    key:c.key,name:c.name,avg:c.avg,ok:c.ok,watch:c.watch,
    picks:Object.fromEntries(Object.entries(c.picks).map(([layer,p])=>[layer,p?(p.template?p.template.id:p.t.id):null])),
  })),
})
const sameAsOriginal=(answers,label)=>{
  const a=plain(shape(evaluate(answers,templates,{rawTieBreak:false})))
  const b=plain(shape(original.evaluate(answers)))
  assert.deepEqual(a,b,label)
}

test('the questions are the parameters of the original file, with the same defaults',()=>{
  assert.deepEqual(CRITERIA.map(c=>c.id),plain(original.PARAMS.map(p=>p.id)))
  for(const p of original.PARAMS){
    const c=CRITERIA.find(x=>x.id===p.id)
    assert.equal(c.def,p.def,p.id)
    assert.equal(c.type,p.type,p.id)
    assert.equal(c.group,p.g,p.id)
    if(p.opts) assert.deepEqual(c.options,plain(p.opts),p.id)
  }
})

test('every name used by a rule is a question or a derived figure',()=>{
  const walk=(c,found)=>{ if(c.all||c.any) (c.all||c.any).forEach(x=>walk(x,found)); else if(c.not) walk(c.not,found); else { found.add(c.field); if(c.other) found.add(c.other) } }
  const found=new Set()
  for(const t of templates) for(const r of [...t.fit.gates,...t.fit.rules]) walk(r.when,found)
  for(const f of found) assert.ok(RULE_FIELDS.includes(f),f)
})

test('the 23 technologies are converted: every gate and rule of the original is there',()=>{
  assert.equal(templates.length,original.TECH.length)
  for(const t of original.TECH){
    const mine=templates.find(x=>x.id===t.id)
    assert.equal(mine.fit.gates.length,t.gates.length,t.id)
    assert.equal(mine.fit.rules.length,t.rules.length,t.id)
    assert.deepEqual(mine.fit.rules.map(r=>[r.points,r.label,r.why]),plain(t.rules.map(r=>[r.p,r.c,r.w])),t.id)
  }
})

test('the four examples of the original file give the same answers',()=>{
  for(const [name,preset] of Object.entries(original.PRESETS)) sameAsOriginal({...base,...preset},name)
})

test('2,000 random briefs give the same gates, points, sizing, ranking and concepts as the original file',()=>{
  let seed=20261127
  const rnd=()=>((seed=(seed*1664525+1013904223)%4294967296)/4294967296)
  const pick=list=>list[Math.floor(rnd()*list.length)]
  for(let n=0;n<2000;n++){
    const a={...base}
    for(const c of CRITERIA){
      if(c.type==='select') a[c.id]=pick(c.options)[0]
      else if(c.type==='toggle') a[c.id]=rnd()<0.6
      else{
        const [min,max,curve]=c.range
        const t=curve==='pow'?rnd()*rnd():rnd()
        a[c.id]=Math.max(0,Math.round((min+(max-min)*t)/(c.step||1))*(c.step||1))
      }
    }
    sameAsOriginal(a,JSON.stringify(a))
  }
})

test('conditions: comparisons, any and all, the opposite, and a comparison with another answer',()=>{
  const d={a:5,b:0,s:'x',c:10,e:4}
  assert.ok(holds({field:'a',op:'>=',value:5},d))
  assert.ok(!holds({field:'a',op:'<',value:5},d))
  assert.ok(holds({field:'s',op:'==',value:'x'},d))
  assert.ok(holds({field:'s',op:'!=',value:'y'},d))
  assert.ok(holds({field:'a'},d) && !holds({field:'b'},d))
  assert.ok(holds({not:{field:'b'}},d))
  assert.ok(holds({any:[{field:'b'},{field:'a'}]},d) && !holds({all:[{field:'b'},{field:'a'}]},d))
  assert.ok(holds({field:'e',op:'<=',other:'a',times:1},d) && !holds({field:'c',op:'<=',other:'a',times:1.5},d))
  // an answer that does not exist is neither bigger nor smaller than anything
  assert.ok(!holds({field:'zzz',op:'>=',value:0},d) && !holds({field:'zzz',op:'<',value:99},d))
})

test('growth is applied to positions and to every peak rate, pallets per SKU uses the positions of today',()=>{
  const d=derive({...base,pPos:1000,pSkus:250,pIn:10,pOut:20,cLines:100,eLines:50,growth:50})
  assert.equal(d.pPosD,1500); assert.equal(d.ppSku,4); assert.equal(d.pMoves,45); assert.equal(d.cLines,150); assert.equal(d.eLines,75)
  assert.equal(derive({...base,pSkus:0}).ppSku,0)
})

test('two templates that both reach 100 are told apart by their points before the limit',()=>{
  const fit=(points)=>({layer:'pallet',level:0,rate:10,resource:'trucks',density:0.3,max_height:10,gates:[],rules:[{when:{field:'H',op:'>=',value:0},points,label:'always',why:''}]})
  const list=[{id:'low',name:'Low',fit:fit(70)},{id:'high',name:'High',fit:fit(90)}]
  const answers={...base,H:10.5}
  const rank=o=>evaluate(answers,list,o).layers.pallet.map(x=>x.template.id)
  assert.deepEqual(rank({rawTieBreak:false}),['low','high'])
  assert.deepEqual(rank(),['high','low'])
})

test('a template above the automation ceiling is excluded and says why, and no concept uses it',()=>{
  const res=evaluate({...base,appetite:0,budget:1},templates)
  const crane=res.layers.pallet.find(x=>x.template.id==='crane')
  assert.ok(crane.excluded.some(e=>e.label.startsWith('Technology level above')))
  for(const c of res.concepts) for(const p of Object.values(c.picks)) if(p) assert.ok(p.template.fit.level===0)
  assert.equal(fitWord(80),'Strong fit'); assert.equal(fitWord(62),'Good fit'); assert.equal(fitWord(50),'Possible'); assert.equal(fitWord(10),'Weak')
})
