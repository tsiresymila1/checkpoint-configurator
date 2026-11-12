import assert from 'node:assert/strict'
import {test} from 'node:test'
import {availability,chartTable,describeProfile,isAnalyzable,isDocument,isTable,niceScale,promptLibrary,tagsOf,toCsv,toReport} from '../src/features/analysis/analysis-model.ts'
import {sampleFiles,sampleResult} from './analysis-fixtures.ts'

const file=(name,folder='')=>({id:name,name,folder,ext:name.split('.').pop()})

test('spreadsheets, CSV files and PDFs are analyzed; the PDFs are documents, not tables',()=>{
  assert(isAnalyzable(file('a.CSV')) && isAnalyzable(file('b.xlsx')) && isAnalyzable(file('rfq.PDF')))
  assert(isTable(file('a.CSV')) && !isTable(file('rfq.pdf')) && isDocument(file('rfq.pdf')))
  assert(!isAnalyzable(file('notes.txt')) && !isAnalyzable(file('plan.png')))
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

test('the sample report keeps its shape and its charts export to safe CSV',()=>{
  const r=sampleResult(),report=r.report
  assert.equal(r.sample,true);assert(report.title&&report.summary.includes('2,070'),'the report says its answer in words')
  const kinds=report.blocks.map(b=>b.type==='chart'?b.chart.kind:b.type)
  assert.deepEqual(kinds,['kpi','kpi','bars','lines','donut'])
  const bars=report.blocks[2].chart,table=chartTable(bars)
  assert.deepEqual(table.head,['Category','Pallets','Totes']);assert.deepEqual(table.body[1],['Reserve','1180','240'])
  assert.equal(toCsv(table).split('\n').length,5)
  assert.equal(toCsv({head:['a','b'],body:[['=1+1','x,"y"'],['-5','@cmd']]}),"a,b\n'=1+1,\"x,\"\"y\"\"\"\n-5,'@cmd")
  for(const block of report.blocks.filter(b=>b.type==='chart')){const t=chartTable(block.chart);assert(t.body.length>0&&t.body.every(row=>row.length===t.head.length))}
})

test('the server report is mapped to the charts the screen draws',()=>{
  const server={title:'T',language:'fr',summary:'S',assumptions:[],questions:[],queries:[],blocks:[
    {type:'kpi',label:'Orders',value:'5,918',raw:5918,note:'',query:'q1'},
    {type:'chart',kind:'bar',title:'a',insight:'',unit:'',categories:['x','y'],series:[{name:'s',values:[1,2]}],query:'q1'},
    {type:'chart',kind:'stacked_bar',title:'b',insight:'',unit:'',categories:['x'],series:[{name:'s',values:[1]},{name:'t',values:[2]}],query:'q1'},
    {type:'chart',kind:'line',title:'c',insight:'',unit:'',categories:['x','y'],series:[{name:'s',values:[1,2]}],query:'q1'},
    {type:'chart',kind:'donut',title:'d',insight:'',unit:'u',categories:['x','y'],series:[{name:'s',values:[1,3]}],query:'q1'},
    {type:'table',title:'t',head:['h'],rows:[['1']],total_rows:1,query:'q1'},
    {type:'unavailable',what:'w',why:'y'}]}
  const r=toReport(server)
  assert.deepEqual(r.blocks.map(b=>b.type==='chart'?b.chart.kind:b.type),['kpi','bars','stacked','lines','donut','table','unavailable'])
  assert.deepEqual(r.blocks[4].chart.series,[{name:'s',values:[1,3]}])
  assert.equal(r.blocks[0].value,'5,918');assert.equal(r.language,'fr')
})

test('a file profile is summarised in plain words',async()=>{
  const {sampleProfile}=await import('./analysis-fixtures.ts')
  const profile=await sampleProfile(sampleFiles[0])
  assert.equal(describeProfile(profile),'12,480 rows · 5 columns')
  const book={file:'b.xlsx',size:1,sha256:'x',tables:[{name:'A',rows:1,truncated:false,notes:[],columns:[{name:'a',type:'text',nulls:0}]},{name:'B',rows:2,truncated:false,notes:[],columns:[{name:'a',type:'text',nulls:0},{name:'b',type:'integer',nulls:0}]}]}
  assert.equal(describeProfile(book),'3 rows · 2 columns · 2 sheets')
  assert.equal(describeProfile({file:'e',size:0,sha256:'',tables:[]}),'0 rows · 0 columns')
  assert.equal(describeProfile({file:'r.pdf',size:1,sha256:'x',tables:[],document:{pages:12,chars:18400,has_text:true}}),'12 pages · 18,400 characters')
  assert.equal(describeProfile({file:'s.pdf',size:1,sha256:'x',tables:[],document:{pages:1,chars:0,has_text:false}}),'No text: a scan')
})
