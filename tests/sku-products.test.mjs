import assert from 'node:assert/strict';
import {test} from 'node:test';
import {skuCatalog,skuName,skuProductValues,syncSkuProducts,skuSummary,skuLoadPreviews} from '../src/features/projects/sku-products.ts';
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

test('new SKU products auto-load into an existing study once without changing planning',()=>{
 const existing={...product(),sourceSkuId:'a',demand:777,levels:4};
 const catalog={version:2,activeProductId:'b',products:[{id:'a',name:'Existing',sku:'A',settings},{id:'b',name:'New tote',sku:'B',settings}]};
 const result=syncSkuProducts([existing],catalog);assert.equal(result.length,2);assert.equal(result[0].demand,777);assert.equal(result[0].levels,4);assert.equal(result[1].sourceSkuId,'b');
 assert.deepEqual(syncSkuProducts(result,catalog),result);
});
test('WH preview uses the selected SKU pattern, units, layers, packaging and alignment',()=>{
 const source={id:'b',name:'Tote',sku:'B',settings:{...settings,quantityMode:'manual',quantity:4,alignment:'rotate',p:{...example,layers:3}}};
 const products=syncSkuProducts([],{version:2,activeProductId:'b',products:[source]});
 const preview=skuLoadPreviews({building:{width:80,length:100},products},[source]);
 assert.equal(preview.loads.length,1);assert.deepEqual(preview.loads[0].settings,source.settings);
 assert.deepEqual(preview.loads[0].pattern,palletPatterns(source.settings.p,{quantity:4,overhang:0})[0]);
 assert.equal(preview.loads[0].pattern.boxes.length,4);assert.deepEqual(preview.loads[0].position,[40,0,50]);assert.equal(preview.focus.width,products[0].width/12);
 assert.equal(preview.loads[0].settings.p.layers,3);assert.equal(preview.loads[0].settings.packaging,'tote');assert.equal(preview.loads[0].settings.alignment,'rotate');
});

test('the product of a new project follows the naming rule, within the 80 characters of a name',()=>{
 assert.equal(skuCatalog(undefined,'D-0523 - Dura Pak').products[0].name,'D-0523 - Dura Pak / SKU 1');
 assert.equal(skuCatalog(undefined).products[0].name,'SKU 1');
 const long=skuName('x'.repeat(200),12);
 assert.ok(long.length<=80&&long.endsWith(' / SKU 12'));
});
