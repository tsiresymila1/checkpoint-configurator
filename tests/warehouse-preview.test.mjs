import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newStudy, trucks, activity, fleet, layout} from '../src/warehouse-study.ts';
import {stagePreview} from '../src/warehouse-preview.ts';
import {PerspectiveCamera, Vector3} from 'three';
import {frameStudy} from '../src/warehouse-camera.ts';

test('stage previews contain only the equipment for the active step', () => {
  const study = newStudy();
  for (const stage of ['building', 'storage']) assert.equal(stagePreview(study, stage).boxes.length, 0);
  const products = stagePreview(study, 'product').boxes;
  assert.equal(products.filter(b => b.name === 'Product A: deck board').length, 7 * 3);
  assert.equal(products.filter(b => b.name === 'Product B: deck board').length, 7 * 2);
  const cartons = products.filter(b => b.name === 'Product A: carton');
  assert.equal(cartons.length, 4 * 4 * 3);
  assert.equal(Math.max(...cartons.map(b => b.position[1] + b.size[1] / 2)), 16.5 - .035 / 2);
  study.products[0].height = 84;
  assert.equal(stagePreview(study, 'product').boxes.find(b => b.name === 'Product A: wrap').size[1], 7);
  const operations = stagePreview(study, 'operation').boxes;
  assert.equal(operations.filter(b => b.name === 'Trailer').length, 2);
  for (const shift of study.shifts) shift.inbound = 0;
  assert.equal(stagePreview(study, 'operation').boxes.filter(b => b.name === 'Trailer').length, 1);
  for (const shift of study.shifts) shift.outbound = 0;
  assert.equal(stagePreview(study, 'operation').boxes.length, 0);
});

test('MHE preview follows the selected truck and fleet, including zero demand', () => {
  const study = newStudy();
  for (const truck of trucks) {
    study.truck = truck.id;
    const preview = stagePreview(study, 'mhe');
    const bodies = preview.boxes.filter(b => b.name === truck.name + ': body');
    assert.equal(bodies.length, Math.min(6, fleet(activity(study).peak, truck).count));
    assert.equal(preview.boxes.find(b => b.name === 'Outer mast').size[1], Math.min(study.building.height - 1, truck.lift / 12 * .65));
    assert.equal(preview.boxes.filter(b => b.shape === 'wheel' && b.name === 'Tyre').length, bodies.length * 4);
    for (const b of preview.boxes) {
      const half = Math.max(b.size[0], b.size[2]) / 2;
      assert(b.position[0] - half >= preview.minX);
      assert(b.position[0] + half <= preview.minX + preview.width);
      assert(b.position[2] - half >= preview.minZ);
      assert(b.position[2] + half <= preview.minZ + preview.length);
    }
  }
  for (const shift of study.shifts) {shift.inbound = 0; shift.outbound = 0;}
  assert.equal(stagePreview(study, 'mhe').boxes.length, 0);
  assert.equal(stagePreview(study, 'mhe').routes.length, 0);
});

test('MHE routes follow actual aisle centers and stop when no compatible aisle exists',()=>{
  const study = newStudy(), result = layout(study), preview = stagePreview(study,'mhe');
  assert.equal(preview.routes.length,6);
  for(const route of preview.routes){
    const aisle = result.accessAisles.find(a => a.x + a.width / 2 === route.x);
    assert(aisle);assert(route.start>=aisle.z);assert(route.end<=aisle.z+aisle.depth);assert(route.end>route.start);
    assert(preview.boxes.some(b=>b.vehicle===route.id));
  }
  const small = structuredClone(study);small.building.width=50;small.building.length=80;
  const shared = stagePreview(small,'mhe').routes;
  assert(shared.some((r,i)=>shared.slice(i+1).some(other=>other.x===r.x)));
  for(const route of shared)for(const other of shared){
    if(route.id<other.id && route.x===other.x)assert(route.end<other.start || other.end<route.start);
  }
  study.system='4 Way Shuttle';study.truck='vna';
  assert(stagePreview(study,'mhe').routes.every(r=>r.start===r.end));
});

test('every stage keeps the original building and fits additions within each camera view', () => {
  const study = newStudy(), before = structuredClone(study);
  for (const stage of ['building','product','operation','mhe','storage']) {
    const p = stagePreview(study,stage);
    assert(p.minX <= 0 && p.minZ <= 0);
    assert(p.minX + p.width >= study.building.width);
    assert(p.minZ + p.length >= study.building.length);
    if (stage === 'operation') {
      assert(p.minZ < -70);
      assert(p.boxes.filter(b => b.name === 'Trailer').every(b => b.position[2] + b.size[2] / 2 < 0));
    }
    for (const view of ['Isometric','Top','Front','Side']) for (const aspect of [.5,1,2.8]) {
      const camera = new PerspectiveCamera(38,aspect,.1,10000);
      const target = frameStudy(camera,p.width,p.length,p.height,aspect,view);
      camera.position.add(new Vector3(p.minX,0,p.minZ));
      target.add(new Vector3(p.minX,0,p.minZ));camera.lookAt(target);camera.updateMatrixWorld();
      for (const x of [p.minX,p.minX+p.width]) for(const z of [p.minZ,p.minZ+p.length]) for(const y of [0,p.height]) {
        const v = new Vector3(x,y,z).project(camera);assert(Math.abs(v.x)<1 && Math.abs(v.y)<1);
      }
    }
  }
  assert.deepEqual(study,before,'Previews must not modify saved inputs');
});

test('an incompatible saved storage choice remains explicit rather than inventing racks', () => {
  const study = newStudy();study.system = '4 Way Shuttle';study.truck = 'vna';
  const result = layout(study);
  assert.equal(result.bays.length,0);assert.match(result.warnings[0],/Select a compatible truck/);
  const preview = stagePreview(study,'storage');
  assert.equal(preview.width,study.building.width);assert.equal(preview.length,study.building.length);
  study.truck = 'single';assert(layout(study).bays.length > 0);
});
