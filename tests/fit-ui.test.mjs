import assert from 'node:assert/strict'
import {test} from 'node:test'
import {CRITERIA,defaults} from '../src/features/catalog/fit/criteria.ts'
import {derive} from '../src/features/catalog/fit/engine.ts'
import {note} from '../src/features/catalog/fit/notes.ts'
import {sliderPosition,sliderValue} from '../src/features/catalog/fit/slider.ts'
import {PRESETS,presetAnswers} from '../src/features/catalog/fit/presets.ts'

const criterion=id=>CRITERIA.find(c=>c.id===id)

test('a slider goes from the minimum to the maximum of its question and back',()=>{
  for(const c of CRITERIA.filter(x=>x.range)){
    assert.equal(sliderValue(c,0),c.range[0],c.id)
    assert.equal(sliderValue(c,1000),c.range[1],c.id)
    assert.equal(sliderPosition(c,c.range[0]),0,c.id)
    assert.equal(sliderPosition(c,c.range[1]),1000,c.id)
    assert.equal(sliderPosition(c,c.range[1]*10),1000,c.id) // beyond the range stays on the slider
  }
})

test('a "pow" slider gives more room to small values and rounds big ones to two figures',()=>{
  const pos=criterion('pPos')
  assert.ok(sliderPosition(pos,100)<sliderPosition(pos,1000))
  assert.ok(sliderPosition(pos,5000)>250 && sliderPosition(pos,5000)<500) // 5,000 of 60,000 is not near the start of a linear slider
  for(const p of [300,517,744,911]){
    const v=sliderValue(pos,p)
    assert.equal(v,Number(String(v).replace(/(\d{2})\d+/,(m,a)=>a+'0'.repeat(m.length-2))),`${v} has two significant figures`)
  }
  assert.equal(sliderValue(criterion('pHeight'),600),1.8) // a linear slider keeps its step
})

test('the notes under the questions say what the answers mean once growth is applied',()=>{
  const d=derive({...defaults(),pPos:1000,pSkus:250,pIn:10,pOut:20,growth:50,H:10.5,cLines:200,eLines:100})
  assert.equal(note('pPos',d),'Design capacity with growth: 1,500 positions.')
  assert.match(note('pSkus',d),/Pallets per SKU: 4\.0 — medium-depth lanes/)
  assert.equal(note('pOut',d),'Peak pallet moves with growth: 45 / hour.')
  assert.equal(note('cLines',d),'Design peak 300 lines/h.')
  assert.match(note('H',d),/Usable ≈ 32\.8 ft under sprinklers → 5 levels manual · 5 VNA · 5 crane AS\/RS/)
  assert.equal(note('growth',d),'All positions and peak rates × 1.50.')
  assert.equal(note('ind',d),'')
})

test('the examples answer every question the way the original file does',()=>{
  assert.equal(PRESETS.length,4)
  for(const p of PRESETS){
    const all=presetAnswers(p.answers)
    assert.deepEqual(Object.keys(all).sort(),CRITERIA.map(c=>c.id).sort(),p.id)
    for(const c of CRITERIA) assert.equal(typeof all[c.id],typeof c.def,`${p.id}.${c.id}`)
  }
})

test('the summary of the answers says the loads, the size, the height and the ceilings in a few phrases', async () => {
  const {summarize} = await import('../src/features/catalog/fit/summary.ts')
  const {PRESETS, presetAnswers} = await import('../src/features/catalog/fit/presets.ts')
  const p3pl = presetAnswers(PRESETS.find(p => p.id === 'p3pl').answers)
  assert.deepEqual(summarize(p3pl), ['pallets, cases', '6,000 pallet positions', 'clear height 32.8 ft', 'automation: fully automated', 'CAPEX: medium'])
  const eaches = presetAnswers({hPallet: false, hCase: false, hEach: true, H: 12})
  assert.equal(summarize(eaches)[0], 'units'); assert.ok(!summarize(eaches).some(l => l.includes('pallet positions')))
})
