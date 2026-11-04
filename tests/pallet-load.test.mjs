import assert from 'node:assert/strict';
import {test} from 'node:test';
import {packageParts,palletBoards,detailedLoadIndices} from '../src/pallet-load.ts';
import {example,palletPatterns,layerBoxes} from '../src/pallet-engine.ts';
test('shared SKU units preserve every layer and orientation above the wooden pallet',()=>{
 const pattern=palletPatterns(example,{quantity:4})[0];const parts=packageParts(example,pattern,3,'rotate');assert.equal(parts.length,12);
 const rotated=layerBoxes(pattern,example,1,'rotate')[0];assert.equal(parts[4].position[0],(rotated.x+rotated.length/2-example.palletLength/2)/1000);
 assert(Math.abs(parts[0].position[1]-example.palletHeight/1000-example.height/2000)<1e-10);
 const boards=palletBoards(example);assert.equal(boards.length,22);assert.equal(Math.min(...boards.map(p=>p.position[1]-p.size[1]/2)),0);
 assert(Math.abs(Math.max(...boards.map(p=>p.position[1]+p.size[1]/2))-example.palletHeight/1000)<1e-10);
});
test('nearby pallets gain detail within the unit budget, distant pallets keep their outline',()=>{
 const origins=[{position:[100,0,0],rotation:0},{position:[4,0,0],rotation:Math.PI/2},{position:[8,0,0],rotation:0}];
 assert.deepEqual(detailedLoadIndices(origins,[0,0,0],1.5,800,38,100,50),[1,2]);
 assert.deepEqual(detailedLoadIndices(origins,[0,0,0],1.5,800,38,50,50),[1]);
 assert.deepEqual(detailedLoadIndices(origins,[0,0,1000],1.5,800,38,1000,50),[]);
});
