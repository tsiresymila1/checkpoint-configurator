import assert from 'node:assert/strict'
import {test} from 'node:test'
import {availability,chartTable,describeProfile,isAnalyzable,layoutFor,level,niceScale,promptLibrary,tagsOf,toCsv} from '../src/features/analysis/analysis-model.ts'
import {sampleFiles,sampleResult} from '../src/features/analysis/analysis-api.ts'

const file=(name,folder='')=>({id:name,name,folder,ext:name.split('.').pop()})

test('only spreadsheet-like files are analyzed',()=>{
  assert(isAnalyzable(file('a.CSV')) && isAnalyzable(file('b.xlsx')))
  assert(!isAnalyzable(file('rfq.pdf')) && !isAnalyzable(file('notes.txt')))
})

test('files are tagged from their free-form folder path and name',()=>{
  assert.deepEqual(tagsOf(file('pallets.csv','Inventory - SKU/Pallet')),['inventory'])
  assert.deepEqual(tagsOf(file('x.xlsx','Orders - Inbound')),['orders'])
  assert.deepEqual(tagsOf(file('out.csv','Dispatch - Outbound')),['dispatch'])
  assert.deepEqual(tagsOf(file('x.csv','Holds')),['holds'])
  assert.deepEqual(tagsOf(file('misc.csv','Other')),[])
})

test('a prompt is available only when its data exists, and says what is missing',()=>{
  const peak=promptLibrary.find(p=>p.id==='peak-positions')
  assert.deepEqual(availability(peak,[file('p.csv','Inventory')]),{ok:false,missing:['orders']})
  assert.equal(availability(peak,[file('p.csv','Inventory'),file('o.xlsx','Orders')]).ok,true)
  assert.equal(availability(peak,[file('p.pdf','Inventory'),file('o.pdf','Orders')]).ok,false,'PDFs are not analyzed')
  assert.equal(availability(promptLibrary.find(p=>p.id==='holds-reason'),sampleFiles).ok,false,'no Holds file yet')
  assert(promptLibrary.every(p=>p.text.length>10&&p.needs.length>0))
})

test('axis scales are round and cover the data',()=>{
  assert.deepEqual(niceScale(1180),{max:1200,ticks:[0,400,800,1200]})
  assert.deepEqual(niceScale(590),{max:600,ticks:[0,200,400,600]})
  for(const v of [1,7,99,2070,15690,0.4]){const s=niceScale(v);assert(s.max>=v&&s.ticks[0]===0&&s.ticks.at(-1)===s.max)}
  assert.deepEqual(niceScale(0),{max:1,ticks:[0,1]})
})

test('heat levels stay inside the six steps',()=>{
  assert.equal(level(0,100),0);assert.equal(level(100,100),5);assert.equal(level(50,100),3);assert.equal(level(5,0),0)
})

test('result boards always fill whole rows, so the grid has no holes',()=>{
  const area=({kpis,charts,method})=>[...kpis,...charts,method].reduce((n,c)=>n+c.c*c.r,0)
  const narrow=({kpis,charts,method})=>[...kpis,...charts,method].reduce((n,c)=>n+c.n*c.r,0)
  const designed=layoutFor(2,4)
  assert.equal(area(designed),72);assert.equal(narrow(designed)%6,0)
  for(let kpis=0;kpis<=4;kpis++)for(let charts=1;charts<=7;charts++){
    const l=layoutFor(kpis,charts)
    assert.equal(area(l)%12,0,`desktop ${kpis}/${charts}`)
    assert.equal(narrow(l)%6,0,`narrow ${kpis}/${charts}`)
  }
})

test('the sample result matches the designed board and exports to safe CSV',()=>{
  const r=sampleResult(4)
  assert.equal(r.sample,true);assert.equal(r.kpis.length,2);assert.equal(r.charts.length,4)
  const bars=chartTable(r.charts[0])
  assert.deepEqual(bars.head,['Category','Pallets','Totes']);assert.deepEqual(bars.body[1],['Reserve','1180','240'])
  assert.equal(toCsv(bars).split('\n').length,5)
  assert.equal(toCsv({head:['a','b'],body:[['=1+1','x,"y"'],['-5','@cmd']]}),"a,b\n'=1+1,\"x,\"\"y\"\"\"\n-5,'@cmd")
  for(const chart of r.charts){const t=chartTable(chart);assert(t.body.length>0&&t.body.every(row=>row.length===t.head.length))}
})

test('a file profile is summarised in plain words',async()=>{
  const {sampleProfile}=await import('../src/features/analysis/analysis-api.ts')
  const profile=await sampleProfile(sampleFiles[0])
  assert.equal(describeProfile(profile),'12,480 rows · 5 columns')
  const book={file:'b.xlsx',size:1,sha256:'x',tables:[{name:'A',rows:1,truncated:false,notes:[],columns:[{name:'a',type:'text',nulls:0}]},{name:'B',rows:2,truncated:false,notes:[],columns:[{name:'a',type:'text',nulls:0},{name:'b',type:'integer',nulls:0}]}]}
  assert.equal(describeProfile(book),'3 rows · 2 columns · 2 sheets')
  assert.equal(describeProfile({file:'e',size:0,sha256:'',tables:[]}),'0 rows · 0 columns')
})
