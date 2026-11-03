import assert from 'node:assert/strict';
import {test} from 'node:test';
import {palletProductDefaults} from '../src/features/projects/pallet-product.ts';
import {example, palletPatterns, palletTotals} from '../src/pallet-engine.ts';
test('pallet defaults convert the actual selected loaded pallet from mm to inches',()=>{
 const settings={p:example,quantityMode:'auto',overhang:false,selected:0};
 const totals=palletTotals(example,palletPatterns(example)[0]);
 const result=palletProductDefaults(settings);
 assert.equal(result.height,Math.round(totals.height/25.4*100)/100);
 assert.equal(result.width,Math.round(Math.max(example.palletWidth,totals.loadWidth)/25.4*100)/100);
 assert.equal(result.pallet,'Custom');
 assert.equal(result.palletLength,Math.round(example.palletLength/25.4*100)/100);
 assert.equal(result.demand,undefined);
 assert.equal(palletProductDefaults(undefined),undefined);
 assert.equal(palletProductDefaults({p:{...example,length:-1}}),undefined);
 assert.deepEqual(settings.p,example);
});
