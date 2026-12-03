import test from 'node:test';
import assert from 'node:assert/strict';
import {runExperiment} from '../server/experiment.ts';
import {ReleaseProtectionEngine} from '../server/engine.ts';
test('matched routed workloads measure exposure and verified recovery',()=>{
  const [off,on]=runExperiment().arms;
  assert.equal(off.total,100);assert.equal(on.total,100);assert.equal(off.failed,10);
  assert.equal(on.failed,2);assert.equal(on.candidateExposure,2);assert.equal(on.recoveryChecks,3);
  assert.equal(on.phase,'recovered'); assert.equal(off.recoveredAt,null);
});
test('pinned probes cannot promote a healthy canary or replace an active release',()=>{
  const e=new ReleaseProtectionEngine(undefined,()=>0.01);
  e.updatePolicy({syntheticMonitoringEnabled:false});e.deployCandidate('healthy');
  assert.throws(()=>e.deployCandidate('healthy'));
  for(let n=0;n<50;n++)e.executeCheckout({targetVersion:'v2',source:'synthetic_canary'});
  assert.equal(e.getState().traffic.candidatePercent,10);
  for(const stage of [25,50,100]){
    for(let n=0;n<50;n++)e.executeCheckout({targetVersion:'auto',source:'shieldmart'});
    assert.equal(e.getState().traffic.candidatePercent,stage);
  }
});

test('automatic scheduler detects a silent missing order and verifies recovery without a browser',async()=>{
  const engine=new ReleaseProtectionEngine();
  engine.updatePolicy({syntheticIntervalMs:50});
  engine.deployCandidate('missing_order');
  try {
    const deadline=Date.now()+3000;
    while(engine.getState().phase==='canary_active' && Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,30));
    const state=engine.getState(); assert.equal(state.phase,'recovered');
    const evidence=state.incidents[0].evidenceSnapshot;
    assert.equal(evidence.failingRequests.length,2);assert.equal(evidence.failingRequests[0].httpStatus,200);
    assert.equal(evidence.failingRequests[0].errorCode,'MISSING_ORDER');
    assert.equal(evidence.recoveryRequests.length,3);assert.equal(state.syntheticMonitor.active,false);
  } finally {engine.stopSyntheticMonitor();}
});

import {createHmac,randomBytes} from 'node:crypto';
import {verifyGitHubWebhookSignature} from '../server/github.ts';
test('webhook verifier rejects changed bytes and absent signatures',()=>{
  const key=randomBytes(32).toString('hex');
  const original=JSON.stringify({delivery:'fixture'});
  const signature='sha256='+createHmac('sha256',key).update(original).digest('hex');
  assert.equal(verifyGitHubWebhookSignature(original,signature,key),true);
  assert.equal(verifyGitHubWebhookSignature(original+' ',signature,key),false);
  assert.equal(verifyGitHubWebhookSignature(original,undefined,key),false);
});
