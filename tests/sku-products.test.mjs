import assert from 'node:assert/strict';
import {test} from 'node:test';
import {skuCatalog,skuProductValues,syncSkuProducts,skuSummary} from '../src/features/projects/sku-products.ts';
import {example,palletPatterns,palletTotals} from '../src/pallet-engine.ts';
import {product} from '../src/warehouse-study.ts';
const settings={p:{...example},packaging:'tote',quantityMode:'auto',selected:0,overhang:false,alignment:'mirror-x'};
test('legacy SKU settings migrate without losing packaging or configuration',()=>{
 const c=skuCatalog(settings);assert.equal(c.products.length,1);assert.equal(c.activeProductId,'legacy');assert.deepEqual(c.products[0].settings,settings);assert.deepEqual(skuCatalog(c),c);
});
test('independent SKU configurations supply loaded dimensions and preserve warehouse planning',()=>{
 const a={id:'a',name:'Totes',sku:'A',settings};const b={id:'b',name:'Bags',sku:'B',settings:{...settings,packaging:'bag',p:{...example,height:150,layers:3}}};
 const ca=skuProductValues(a),cb=skuProductValues(b);assert.notEqual(ca.height,cb.height);assert.equal(ca.sourceSkuId,'a');assert.equal(skuSummary(a).packaging,'tote');
 const original={...product(),...ca,demand:700,levels:4,mode:'single'};const next=syncSkuProducts([original],{version:2,activeProductId:'b',products:[{...a,settings:{...settings,p:{...example,height:300}}},b]})[0];
 assert.notEqual(next.height,original.height);assert.equal(next.id,original.id);assert.equal(next.demand,700);assert.equal(next.levels,4);assert.equal(next.mode,'single');
 assert.deepEqual(syncSkuProducts([original],{version:2,activeProductId:'b',products:[b]})[0],original);
 const totals=palletTotals(settings.p,palletPatterns(settings.p)[0]);assert.equal(skuSummary(a).weight,totals.weight);assert.equal(skuSummary(a).units,totals.units);
});
test('invalid or non-fitting SKU cannot overwrite a warehouse product',()=>{
 assert.equal(skuProductValues({id:'a',name:'Invalid',sku:'A',settings:{...settings,p:{...example,height:0}}}),undefined);
});
