import assert from 'node:assert/strict'
import {test} from 'node:test'
import {activeCount,applyFilters,buildFacets,countCategories,countChoices,countKinds,countTags,emptyFilters,matches,numeric} from '../src/features/catalog/filters.ts'

const item=(name,over={})=>({id:name,slug:name.toLowerCase().replace(/\W+/g,'-'),name,kind:'product',category_id:null,eyebrow:'',tagline:'',cover:'',tags:[],attributes:[],models:[],status:'published',updated_at:1,...over})
const a=(label,value,unit='')=>({label,value,unit})
const products=[
  item('Rack Protector',{category_id:'prot',tags:['forklift','rubber'],models:['PR80','PR100'],updated_at:5,attributes:[a('Weight','5.3','lb'),a('Material','NR rubber'),a('Temperature','0','°F'),a('Red option','Available')]}),
  item('Bollard',{category_id:'prot',tags:['forklift','steel'],updated_at:9,attributes:[a('Weight','18.7','lb'),a('Material','Steel + NR rubber'),a('Temperature','0','°F'),a('Red option','Available')]}),
  item('Pedestrian Barrier',{category_id:'bar',tags:['steel'],attributes:[a('weight','42','lb'),a('Material','Steel')]}),
  item('Audit',{kind:'service',eyebrow:'Consulting',tagline:'Rack inspection by an engineer'}),
]
const state=(over={})=>({...emptyFilters,...over})

test('numbers are read with decimals and thousands, text is not a number',()=>{
  assert.equal(numeric('5.3'),5.3); assert.equal(numeric('6,000'),6000); assert.equal(numeric('-20'),-20)
  assert.equal(numeric('NR rubber'),null); assert.equal(numeric('20"'),null); assert.equal(numeric(''),null)
})

test('the search looks in names, taglines, tags, models and specifications, every word must be there',()=>{
  const names=q=>applyFilters(products,state({q})).map(p=>p.name)
  assert.deepEqual(names('bollard'),['Bollard'])
  assert.deepEqual(names('rack inspection'),['Audit'])
  assert.deepEqual(names('pr100'),['Rack Protector'])
  assert.deepEqual(names('steel forklift'),['Bollard'])
  assert.deepEqual(names('NR rubber'),['Bollard','Rack Protector'])
  assert.deepEqual(names('nothing like this'),[])
})

test('filters combine: any value inside a filter, all the filters together',()=>{
  const names=s=>applyFilters(products,s).map(p=>p.name)
  assert.deepEqual(names(state({categories:['prot']})),['Bollard','Rack Protector'])
  // several categories: a product in any of them
  assert.deepEqual(names(state({categories:['prot','bar']})),['Bollard','Pedestrian Barrier','Rack Protector'])
  assert.deepEqual(names(state({kind:'service'})),['Audit'])
  assert.deepEqual(names(state({tags:['forklift','steel']})),['Bollard'])
  assert.deepEqual(names(state({choices:{Material:['Steel','NR rubber']}})),['Pedestrian Barrier','Rack Protector'])
  assert.deepEqual(names(state({categories:['prot'],choices:{Material:['Steel']}})),[])
  // a range keeps what has a number inside it; a product without the specification is out
  assert.deepEqual(names(state({ranges:{Weight:[10,null]}})),['Bollard','Pedestrian Barrier'])
  assert.deepEqual(names(state({ranges:{Weight:[null,10]}})),['Rack Protector'])
  assert.deepEqual(names(state({ranges:{Weight:[6,20]}})),['Bollard'])
  assert.equal(names(state({ranges:{Weight:[null,null]}})).length,4)
})

test('products sort by name or by most recent change',()=>{
  assert.deepEqual(applyFilters(products,state()).map(p=>p.name),['Audit','Bollard','Pedestrian Barrier','Rack Protector'])
  assert.deepEqual(applyFilters(products,state({sort:'recent'})).map(p=>p.name).slice(0,2),['Bollard','Rack Protector'])
})

test('the filters come from the specifications that tell the products apart',()=>{
  const facets=buildFacets(products)
  const byLabel=Object.fromEntries(facets.map(f=>[f.label.toLowerCase(),f]))
  // the same label with another case is one filter; text becomes choices, numbers a range
  assert.equal(byLabel.weight.kind,'range'); assert.equal(byLabel.weight.min,5.3); assert.equal(byLabel.weight.max,42); assert.equal(byLabel.weight.unit,'lb')
  assert.equal(byLabel.material.kind,'choice')
  assert.deepEqual(byLabel.material.options.map(o=>o.value),['NR rubber','Steel','Steel + NR rubber'])
  // a specification with the same value everywhere filters nothing
  assert.equal(byLabel.temperature,undefined); assert.equal(byLabel['red option'],undefined)
})

test('each option shows what it would give next to the other filters',()=>{
  const facets=buildFacets(products), material=facets.find(f=>f.label==='Material')
  const all=countChoices(products,state(),material)
  assert.deepEqual(Object.fromEntries(all.map(o=>[o.value,o.count])),{'NR rubber':1,'Steel':1,'Steel + NR rubber':1})
  // with a category chosen, the options count inside that category
  const inCategory=countChoices(products,state({categories:['bar']}),material)
  assert.deepEqual(Object.fromEntries(inCategory.map(o=>[o.value,o.count])),{'NR rubber':0,'Steel':1,'Steel + NR rubber':0})
  // choosing a value of this filter does not hide its other options
  const chosen=countChoices(products,state({choices:{Material:['Steel']}}),material)
  assert.equal(chosen.find(o=>o.value==='NR rubber').count,1)
  assert.deepEqual([...countCategories(products,state({tags:['steel']}))].sort(),[['bar',1],['prot',1]])
  assert.deepEqual(countTags(products,state({categories:['prot']})).map(t=>[t.value,t.count]),[['forklift',2],['rubber',1],['steel',1]])
  assert.deepEqual(countKinds(products,state({categories:['prot']})),{product:2,service:0})
})

test('the count of a tag is what ticking it shows, next to the tags already ticked',()=>{
  const counts=Object.fromEntries(countTags(products,state({tags:['forklift']})).map(t=>[t.value,t.count]))
  assert.deepEqual(counts,{forklift:2,rubber:1,steel:1})
  // within the products the operation leaves, every tag stays listed
  const left=countTags(products.slice(0,1),state(),products)
  assert.deepEqual(Object.fromEntries(left.map(t=>[t.value,t.count])),{forklift:1,rubber:1,steel:0})
})

test('the number of filters in place does not count the search',()=>{
  assert.equal(activeCount(state({q:'rack'})),0)
  assert.equal(activeCount(state({categories:['x','y'],tags:['a','b'],choices:{Material:['Steel']},ranges:{Weight:[1,null],Other:[null,null]}})),6)
  assert.equal(matches(products[0],state({q:'  '})),true)
})

test('the specs matrix groups the filters under its headings, in its order, and keeps out what it does not filter',()=>{
  const spec=(name,section,kind,over={})=>({id:name,name,section,kind,unit:'',options:[],filterable:true,position:0,...over})
  const specs=[
    spec('Weight','size','number',{unit:'lb',position:1}),
    spec('Impact rating','performance','number',{unit:'kJ'}),
    spec('Selectivity','selectivity','choice',{options:['100%','Medium','Low (dense)']}),
    spec('Temperature','other','number',{filterable:false}),
  ]
  const many=[
    item('A',{attributes:[a('Weight','5','lb'),a('Impact rating','3'),a('Selectivity','Medium'),a('Temperature','0'),a('Material','Steel')]}),
    item('B',{attributes:[a('Weight','9','lb'),a('Impact rating','8'),a('Selectivity','100%'),a('Temperature','10'),a('Material','Rubber')]}),
  ]
  const facets=buildFacets(many,specs)
  // by heading (performance, size, selectivity, then the specifications the matrix does not know), "Temperature" left out
  assert.deepEqual(facets.map(f=>`${f.section}:${f.label}`),['performance:Impact rating','size:Weight','selectivity:Selectivity','other:Material'])
  // a choice keeps the order of its options in the matrix, and the unit comes from the matrix
  assert.deepEqual(facets[2].options.map(o=>o.value),['100%','Medium'])
  assert.equal(facets[0].unit,'kJ')
  assert.equal(facets[0].kind,'range')
  // without a matrix, every specification is "other" and the shop works as before
  assert.ok(buildFacets(many).every(f=>f.section==='other'))
})
