import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createApp } from '../server.ts';
import { setAuthTestOverrides } from '../server/identity.ts';
import { workspaceEngineRegistry } from '../server/workspaceRegistry.ts';

test('HTTP probes, account bootstrap, scoped release drill and both incident exports', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  setAuthTestOverrides({
    verifyToken: async () => ({
      uid: 'evaluator', email: 'evaluator@example.test', name: 'Evaluator', picture: null,
      emailVerified: true, authTime: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
      identityProvider: 'demo-evaluation',
    }),
    resolveMembership: async (_user, workspaceId) => workspaceId === 'evaluation' ? 'owner' : null,
  });
  const app = await createApp({ skipVite: true });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = 'http://127.0.0.1:' + address.port;
  const identity = { Authorization: 'Bearer fixture-for-this-process' };
  const headers = { ...identity, 'X-Workspace-Id': 'evaluation', 'X-Project-Id': 'shieldmart' };
  try {
    for (const path of ['/api/health', '/healthz']) {
      assert.equal((await (await fetch(url + path)).json()).ok, true);
    }
    assert.equal((await fetch(url + '/metrics')).status, 401);
    assert.match(await (await fetch(url + '/api/metrics/prometheus', {headers})).text(), /deployshield_rollbacks_total/);
    assert.equal((await fetch(url + '/api/state')).status, 401);
    assert.equal((await fetch(url + '/api/auth/session', { headers: identity })).status, 200);
    assert.equal((await fetch(url + '/api/state', { headers: identity })).status, 400);
    const drill = await (await fetch(url + '/api/test/guided-drill', { method: 'POST', headers })).json();
    assert.equal(drill.state.phase, 'recovered');
    assert.equal(drill.state.traffic.stablePercent, 100);
    assert.equal(drill.state.traffic.candidatePercent, 0);
    const reportBase = url + '/api/incidents/' + drill.incidentId + '/report.';
    const jsonReport = await (await fetch(reportBase + 'json', { headers })).json();
    assert.equal(jsonReport.id, drill.incidentId);
    assert.equal(jsonReport.recoveryChecks.length, 3);
    assert.match(await (await fetch(reportBase + 'md', { headers })).text(), /Recovery Verification Ledger/);
    const unknown = await fetch(url + '/api/unknown-route', { headers });
    assert.equal(unknown.status, 404);
    assert.match(unknown.headers.get('content-type') || '', /json/);
  } finally {
    workspaceEngineRegistry.stopAllSyntheticMonitors();
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    setAuthTestOverrides({});
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
