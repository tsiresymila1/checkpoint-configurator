import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newStudy, trucks, activity, fleet} from '../src/warehouse-study.ts';
import {stagePreview} from '../src/warehouse-preview.ts';

test('stage previews contain only the equipment for the active step', () => {
  const study = newStudy();
  for (const stage of ['building', 'storage']) assert.equal(stagePreview(study, stage).boxes.length, 0);
  const products = stagePreview(study, 'product').boxes;
  assert.equal(products.length, study.products.length * 2);
  assert.deepEqual(products.find(b => b.name === 'Product A: load').size, [40 / 12, 5, 4]);
  study.products[0].height = 84;
  assert.equal(stagePreview(study, 'product').boxes.find(b => b.name === 'Product A: load').size[1], 7);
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
    assert.equal(preview.boxes.find(b => b.name === 'Mast').size[1], truck.lift / 24);
    for (const b of preview.boxes) {
      assert(b.position[0] - b.size[0] / 2 >= 0);
      assert(b.position[0] + b.size[0] / 2 <= preview.width);
      assert(b.position[2] - b.size[2] / 2 >= 0);
      assert(b.position[2] + b.size[2] / 2 <= preview.length);
    }
  }
  for (const shift of study.shifts) {shift.inbound = 0; shift.outbound = 0;}
  assert.equal(stagePreview(study, 'mhe').boxes.length, 0);
});
