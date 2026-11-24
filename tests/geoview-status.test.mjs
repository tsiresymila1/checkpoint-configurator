import assert from 'node:assert/strict'
import {test} from 'node:test'
import {dealStatus,stageLabel,statusCounts} from '../src/pages/geoview-status.ts'

test('a completed deal is done, a lost one is lost, every other stage is in progress',()=>{
  assert.equal(dealStatus('COMPLETED').key,'done')
  assert.equal(dealStatus('Closed Won').key,'done')
  assert.equal(dealStatus('CLOSED LOST').key,'lost')
  for(const stage of ['NDA','ANALYSIS','CONCEPT','QUOTE','ENGINEERING','ORDER','FINAL INVOICE','SECOND INVOICE','SIGN-OFF'])
    assert.equal(dealStatus(stage).key,'open',stage)
  assert.equal(dealStatus('').key,'none')
  assert.equal(dealStatus(undefined).label,'No stage')
})

test('the capitals of Zoho stages are shown as a sentence',()=>{
  assert.equal(stageLabel('FINAL INVOICE'),'Final invoice')
  assert.equal(stageLabel('SIGN-OFF'),'Sign-off')
  assert.equal(stageLabel(undefined),'')
})

test('an account counts its deals by status',()=>{
  assert.deepEqual(statusCounts([{stage:'COMPLETED'},{stage:'QUOTE'},{stage:'ORDER'},{stage:'CLOSED LOST'},{}]),{done:1,open:2,lost:1,none:1})
})
