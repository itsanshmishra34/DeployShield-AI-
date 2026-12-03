import test from 'node:test';
import { createHmac, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import {
  IdempotencyConflictError,
  PromotionGateError,
  ReleaseProtectionEngine,
} from '../server/engine.ts';
import {
  buildRuleBasedFallback,
  diagnoseIncidentWithGemini,
  formatIncidentMarkdownReport,
} from '../server/diagnosis.ts';
import { getIntegrationsReport } from '../server/integrations.ts';
import { logStructured } from '../server/logger.ts';
import { OperatorAuthManager } from './fixtures/legacyOperator.ts';
import { SlidingWindowRateLimiter } from '../server/rateLimit.ts';
import { setAuthTestOverrides } from '../server/identity.ts';
import {
  WorkspaceEngineRegistry,
  workspaceEngineRegistry,
} from '../server/workspaceRegistry.ts';
import { createApp } from '../server.ts';

test('1. Stable V1 health check, checkout, and order integrity verification succeed', () => {
  const engine = new ReleaseProtectionEngine();

  const health = engine.executeHealthCheck('v1', 'transaction_lab');
  assert.equal(health.metric.httpStatus, 200);
  assert.equal(health.metric.success, true);

  const checkout = engine.executeCheckout({
    items: [{ productId: 'prod-kettle-01', quantity: 2 }],
    customerName: 'Audit Buyer',
    customerEmail: 'audit@shieldmart.example',
    targetVersion: 'v1',
    source: 'shieldmart',
  });

  assert.equal(checkout.request.success, true);
  assert.equal(checkout.request.httpStatus, 201);
  assert.equal(checkout.request.version, 'v1');
  assert.ok(checkout.order, 'Expected a verified ShieldMart order record');
  assert.equal(checkout.order.verified, true);
  assert.ok(checkout.order.totalCents > 0);

  const verification = engine.verifyOrder(checkout.order.id);
  assert.equal(verification.found, true);
  assert.equal(verification.verified, true);
  engine.stopSyntheticMonitor();
});

test('2. Faulty Candidate V2 passes health check (200 OK) while failing checkout in both fault modes', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false });

  const health = engine.executeHealthCheck('v2', 'transaction_lab');
  assert.equal(health.metric.httpStatus, 200);
  assert.equal(health.metric.success, true);

  // Mode A: payment_error (HTTP 502)
  engine.setCandidateFaultMode('payment_error');
  const payFail = engine.executeCheckout({
    items: [{ productId: 'prod-kettle-01', quantity: 1 }],
    targetVersion: 'v2',
    source: 'transaction_lab',
  });
  assert.equal(payFail.request.success, false);
  assert.equal(payFail.request.httpStatus, 502);
  assert.equal(payFail.request.errorCode, 'PAYMENT_GATEWAY_REJECTED');

  // Mode B: order_mismatch (silent $0 corruption caught by integrity guard)
  engine.setCandidateFaultMode('order_mismatch');
  const mismatchFail = engine.executeCheckout({
    items: [{ productId: 'prod-kettle-01', quantity: 1 }],
    targetVersion: 'v2',
    source: 'transaction_lab',
  });
  assert.equal(mismatchFail.request.success, false);
  assert.equal(mismatchFail.request.orderVerified, false);
  assert.equal(mismatchFail.request.errorCode, 'ORDER_VERIFICATION_FAILED');
  engine.stopSyntheticMonitor();
});

test('3. Canary starts at 10% by default and routes traffic across Stable V1 and Candidate V2', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false, autoPromoteEnabled: false });
  const deployed = engine.deployCandidate('healthy');

  assert.equal(deployed.phase, 'canary_active');
  assert.equal(deployed.traffic.candidatePercent, 10);
  assert.equal(deployed.traffic.stablePercent, 90);

  // Split 50/50 and run batch traffic to confirm both versions serve requests
  assert.throws(() => engine.updateTrafficSplit(50), PromotionGateError);
  const v1Before = engine.getState().versions.v1.checkoutTotal;
  const v2Before = engine.getState().versions.v2.checkoutTotal;

  for (let i = 0; i < 300; i += 1) {
    engine.executeCheckout({
      items: [{ productId: 'prod-kettle-01', quantity: 1 }],
      targetVersion: 'auto',
      source: 'transaction_lab',
    });
  }

  const after = engine.getState();
  assert.ok(after.versions.v1.checkoutTotal > v1Before, 'Expected Stable V1 to receive routed traffic');
  assert.ok(after.versions.v2.checkoutTotal > v2Before, 'Expected Candidate V2 to receive routed traffic');
  engine.stopSyntheticMonitor();
});

test('4 & 5. Automated failure detection, streak reset, and automatic rollback + routed recovery', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({
    syntheticMonitoringEnabled: false,
    autoVerifyRecovery: true,
  });
  engine.deployCandidate('payment_error');

  // 1st failure increments streak but does not roll back yet
  const fail1 = engine.executeCheckout({
    targetVersion: 'v2',
    source: 'transaction_lab',
  });
  assert.equal(fail1.request.success, false);
  assert.equal(fail1.autoRollbackTriggered, false);
  assert.equal(fail1.state.consecutiveCandidateFailures, 1);
  assert.equal(fail1.state.traffic.candidatePercent, 10);

  // A passing V2 checkout resets consecutive failure streak
  engine.setCandidateFaultMode('healthy');
  const passV2 = engine.executeCheckout({
    targetVersion: 'v2',
    source: 'transaction_lab',
  });
  assert.equal(passV2.request.success, true);
  assert.equal(passV2.state.consecutiveCandidateFailures, 0);

  // Re-enable fault mode and trigger 2 consecutive failures -> automatic rollback + auto recovery
  engine.setCandidateFaultMode('payment_error');
  const f1 = engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  assert.equal(f1.autoRollbackTriggered, false);
  assert.equal(f1.state.consecutiveCandidateFailures, 1);

  const f2 = engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  assert.equal(f2.autoRollbackTriggered, true);
  assert.ok(f2.triggeredIncidentId, 'Expected incident ID on automatic rollback');
  assert.ok(f2.controlCheckRequest, 'Expected Stable V1 control verification request');
  assert.equal(f2.controlCheckRequest.version, 'v1');
  assert.equal(f2.controlCheckRequest.success, true);
  assert.equal(f2.recoveryCompleted, true);
  assert.equal(f2.recoveryExecuted.length, 3);
  assert.equal(f2.state.traffic.stablePercent, 100);
  assert.equal(f2.state.traffic.candidatePercent, 0);
  assert.equal(f2.state.phase, 'recovered');
  assert.equal(f2.state.incidents.length, 1);
  assert.equal(f2.state.incidents[0].status, 'recovered');
  engine.stopSyntheticMonitor();
});

test('6. Manual recovery verification requires 3 consecutive successful Stable V1 transactions when autoVerifyRecovery is off', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({
    syntheticMonitoringEnabled: false,
    autoVerifyRecovery: false,
  });
  engine.deployCandidate('payment_error');
  engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  const rollback = engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  assert.equal(rollback.autoRollbackTriggered, true);
  assert.equal(rollback.state.phase, 'verifying_recovery');

  // First 2 V1 checkouts leave incident in verifying_recovery
  const r1 = engine.executeCheckout({ targetVersion: 'auto', source: 'recovery_probe' });
  assert.equal(r1.recoveryCompleted, false);
  assert.equal(r1.state.recoverySuccessCount, 1);
  assert.equal(r1.state.phase, 'verifying_recovery');

  const r2 = engine.executeCheckout({ targetVersion: 'auto', source: 'recovery_probe' });
  assert.equal(r2.recoveryCompleted, false);
  assert.equal(r2.state.recoverySuccessCount, 2);
  assert.equal(r2.state.phase, 'verifying_recovery');

  // 3rd consecutive passing V1 checkout completes recovery verification
  const r3 = engine.executeCheckout({ targetVersion: 'auto', source: 'recovery_probe' });
  assert.equal(r3.recoveryCompleted, true);
  assert.equal(r3.state.phase, 'recovered');
  assert.equal(r3.state.incidents[0].status, 'recovered');
  assert.ok(r3.state.incidents[0].recoveryVerifiedAt);
  assert.equal(r3.state.incidents[0].recoveryChecks.length, 3);
  engine.stopSyntheticMonitor();
});

test('7. Evidence-based progressive stage promotion advances 10% -> 25% and blocks promotion on failures', () => {
  const engine = new ReleaseProtectionEngine(undefined, () => 0.01);
  engine.updatePolicy({
    syntheticMonitoringEnabled: false,
    autoPromoteEnabled: false,
    minSamplesPerStage: 3,
  });
  engine.deployCandidate('healthy');

  // Cannot promote before reaching minSamplesPerStage
  assert.throws(() => engine.promoteCandidateStage(), PromotionGateError);

  for (let i = 0; i < 3; i += 1) {
    engine.executeCheckout({ targetVersion: 'auto', source: 'transaction_lab' });
  }
  assert.equal(engine.getCanaryStageProgress().eligibleForPromotion, true);
  const promoted = engine.promoteCandidateStage();
  assert.equal(promoted.promotedToPercent, 25);
  assert.equal(promoted.state.traffic.candidatePercent, 25);

  // Inject a single V2 failure at 25% -> promotion must be blocked
  engine.setCandidateFaultMode('payment_error');
  engine.executeCheckout({ targetVersion: 'auto', source: 'transaction_lab' });
  assert.equal(engine.getCanaryStageProgress().eligibleForPromotion, false);
  assert.throws(() => engine.promoteCandidateStage(), PromotionGateError);
  engine.stopSyntheticMonitor();
});

test('8. Synthetic canary probe executes V2 checkout and updates monitor telemetry', async () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({
    syntheticMonitoringEnabled: false,
    autoPromoteEnabled: false,
  });
  engine.deployCandidate('healthy');

  const tickResult = await engine.runSyntheticCanaryTick();
  assert.ok(tickResult);
  assert.equal(tickResult.request.source, 'synthetic_canary');
  assert.equal(tickResult.request.version, 'v2');
  assert.equal(tickResult.request.success, true);
  assert.equal(engine.getState().syntheticMonitor.ticksExecuted, 1);
  engine.stopSyntheticMonitor();
});

test('9. Checkout idempotency replays original order on duplicate key and throws 409 on payload mismatch', () => {
  const engine = new ReleaseProtectionEngine();
  const key = 'idem-audit-key-1';

  const first = engine.executeCheckout({
    items: [{ productId: 'prod-kettle-01', quantity: 1 }],
    customerName: 'Idem Buyer',
    customerEmail: 'idem@shieldmart.example',
    targetVersion: 'v1',
    source: 'shieldmart',
    idempotencyKey: key,
  });
  assert.equal(first.idempotentReplay, false);
  assert.ok(first.order);

  const replay = engine.executeCheckout({
    items: [{ productId: 'prod-kettle-01', quantity: 1 }],
    customerName: 'Idem Buyer',
    customerEmail: 'idem@shieldmart.example',
    targetVersion: 'v1',
    source: 'shieldmart',
    idempotencyKey: key,
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.order?.id, first.order.id);
  assert.equal(replay.state.orders.length, 1);

  assert.throws(
    () =>
      engine.executeCheckout({
        items: [{ productId: 'prod-kettle-01', quantity: 2 }],
        customerName: 'Idem Buyer',
        customerEmail: 'idem@shieldmart.example',
        targetVersion: 'v1',
        source: 'shieldmart',
        idempotencyKey: key,
      }),
    IdempotencyConflictError
  );
  engine.stopSyntheticMonitor();
});

test('10. Durable incident evidenceSnapshot preserves forensic evidence beyond 300 newer requests', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false });
  const drill = engine.runGuidedProtectionDrill();
  assert.ok(drill.incidentId);

  // Push >300 newer health checks to evict original requests from recentRequests ring buffer
  for (let i = 0; i < 310; i += 1) {
    engine.executeHealthCheck('v1', 'transaction_lab');
  }

  const incident = engine.getIncidentById(drill.incidentId)!;
  assert.ok(incident.evidenceSnapshot.failingRequests.length >= 2);
  assert.ok(incident.evidenceSnapshot.stableControlRequest);
  assert.ok(incident.evidenceSnapshot.recoveryRequests.length >= 3);

  const report = formatIncidentMarkdownReport(incident, engine.getState());
  assert.ok(report.includes(incident.evidenceSnapshot.failingRequests[0].id));
  engine.stopSyntheticMonitor();
});

test('11. AI diagnosis falls back cleanly to labelled rule-based analyzer when GEMINI_API_KEY is unset', async () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false });
  const drill = engine.runGuidedProtectionDrill();
  assert.ok(drill.incidentId);

  const incident = engine.getIncidentById(drill.incidentId)!;
  const previousKey = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    const diagnosis = await diagnoseIncidentWithGemini(incident, drill.state);
    assert.equal(diagnosis.source, 'rule_based_fallback');
    assert.ok(diagnosis.fallbackNotice && diagnosis.fallbackNotice.length > 0);
    assert.ok(diagnosis.probableRootCauses.length >= 2);
    assert.ok(diagnosis.supportingEvidence.length >= 3);
    assert.ok(diagnosis.correctiveActions.length >= 2);
    assert.ok(diagnosis.preventionStrategies.length >= 2);
  } finally {
    if (previousKey !== undefined) {
      process.env.GEMINI_API_KEY = previousKey;
    }
  }
  engine.stopSyntheticMonitor();
});

test('12. Request metrics, structured log secret redaction, incident report, and integration status', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false });
  const drill = engine.runGuidedProtectionDrill();
  const state = drill.state;

  assert.ok(state.totals.totalRequests >= 7);
  assert.ok(state.totals.totalHealthChecks >= 2);
  assert.ok(state.totals.totalCheckouts >= 5);
  assert.equal(state.totals.totalRollbacks, 1);
  assert.equal(state.versions.v1.checkoutSuccessRate, 100);
  assert.equal(state.versions.v2.checkoutSuccessRate, 0);
  assert.ok((state.versions.v1.avgCheckoutLatencyMs ?? 0) > 0);

  // Verify secret redaction in structured logger
  const logEntry = logStructured('info', 'audit_test', 'Redaction check', {
    api_key: 'super-secret-value',
    authorization: 'Bearer sensitive',
    safeField: 'visible',
  });
  assert.equal(logEntry.meta.api_key, '[REDACTED]');
  assert.equal(logEntry.meta.authorization, '[REDACTED]');
  assert.equal(logEntry.meta.safeField, 'visible');

  // Verify incident Markdown report content
  const incident = engine.getIncidentById(drill.incidentId!)!;
  const fallback = buildRuleBasedFallback(incident, state, 'Audit fallback');
  engine.saveIncidentDiagnosis(incident.id, fallback);
  const report = formatIncidentMarkdownReport(incident, engine.getState());
  assert.ok(report.includes(incident.id));
  assert.ok(report.includes('## Recorded Request Evidence'));
  assert.ok(report.includes('## Recovery Verification Ledger'));

  // Verify honest Integration Status report without AWS credentials
  const integrations = getIntegrationsReport();
  assert.equal(integrations.awsCredentialsRequired, false);
  const statuses = Object.fromEntries(integrations.items.map(item => [item.id, item.status]));
  assert.equal(statuses['core-engine'], 'connected');
  assert.equal(statuses['prometheus-metrics'], 'connected');
  assert.notEqual(statuses['supabase-auth-postgres'], 'connected');
  assert.ok(integrations.counts.not_configured >= 4);
  assert.equal(integrations.persistence.activeMode, 'in_memory');
  engine.stopSyntheticMonitor();
});

test('13. Operator auth (scrypt claim, login, revocation) and sliding-window rate limiter enforce limits', () => {
  const auth = new OperatorAuthManager();
  const prevRequire = process.env.REQUIRE_OPERATOR_AUTH;
  const prevPass = process.env.OPERATOR_ADMIN_PASSWORD;
  try {
    process.env.REQUIRE_OPERATOR_AUTH = 'true';
    delete process.env.OPERATOR_ADMIN_PASSWORD;

    assert.equal(auth.isAuthRequired(), true);
    assert.equal(auth.isSetupRequired(), true);

    // Reject weak password (<8 chars)
    const weak = auth.claimInitialPassword('short');
    assert.equal(weak.ok, false);

    // Claim valid initial password
    const claimed = auth.claimInitialPassword('shield-ops-2026', 'SRE Lead');
    assert.equal(claimed.ok, true);
    if (claimed.ok) {
      assert.ok(auth.validateToken(claimed.token));
      assert.equal(claimed.status.authenticated, true);
      assert.equal(claimed.status.setupRequired, false);

      // Re-claiming must be rejected (409)
      const secondClaim = auth.claimInitialPassword('another-pass-2026');
      assert.equal(secondClaim.ok, false);

      // Wrong password rejected (401)
      const badLogin = auth.login('wrong-password');
      assert.equal(badLogin.ok, false);

      // Correct password succeeds
      const goodLogin = auth.login('shield-ops-2026', 'On-Call');
      assert.equal(goodLogin.ok, true);

      // Logout revokes token
      auth.revokeToken(claimed.token);
      assert.equal(auth.validateToken(claimed.token), null);
    }
  } finally {
    if (prevRequire === undefined) delete process.env.REQUIRE_OPERATOR_AUTH;
    else process.env.REQUIRE_OPERATOR_AUTH = prevRequire;
    if (prevPass === undefined) delete process.env.OPERATOR_ADMIN_PASSWORD;
    else process.env.OPERATOR_ADMIN_PASSWORD = prevPass;
  }

  // Sliding-window rate limiter check
  const limiter = new SlidingWindowRateLimiter({
    keyPrefix: 'test',
    windowMs: 60_000,
    maxRequests: 3,
  });
  const now = Date.now();
  assert.equal(limiter.check('10.0.0.1', now).allowed, true);
  assert.equal(limiter.check('10.0.0.1', now + 10).allowed, true);
  assert.equal(limiter.check('10.0.0.1', now + 20).allowed, true);
  const blocked = limiter.check('10.0.0.1', now + 30);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  // Different client IP remains unaffected
  assert.equal(limiter.check('10.0.0.2', now + 30).allowed, true);
});

test('14. V1.1 Server-side Firebase auth, email verification, RBAC role enforcement, and workspace isolation', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';

  const makeUser = (uid: string, email: string, emailVerified: boolean) => ({
    uid,
    email,
    emailVerified,
    name: uid,
    picture: null,
    authTime: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    identityProvider: 'default-project',
    rawToken: `raw-${uid}`,
  });

  setAuthTestOverrides({
    verifyToken: async (token: string) => {
      if (token === 'token-dev-alpha') {
        return makeUser('uid-dev', 'dev@deployshield.ai', true);
      }
      if (token === 'token-viewer-alpha') {
        return makeUser('uid-viewer', 'viewer@deployshield.ai', true);
      }
      if (token === 'token-unverified') {
        return makeUser('uid-unver', 'unver@deployshield.ai', false);
      }
      if (token === 'token-owner-beta') {
        return makeUser('uid-beta', 'beta@deployshield.ai', true);
      }
      throw new Error('Invalid token');
    },
    resolveMembership: async (user, workspaceId: string) => {
      if (workspaceId === 'ws-alpha' && user.uid === 'uid-dev') return 'developer';
      if (workspaceId === 'ws-alpha' && user.uid === 'uid-viewer') return 'viewer';
      if (workspaceId === 'ws-beta' && user.uid === 'uid-beta') return 'owner';
      return null;
    },
  });

  const app = await createApp({ skipVite: true });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated access to protected API must return 401
    const unauthRes = await fetch(`${baseUrl}/api/state`);
    assert.equal(unauthRes.status, 401);

    // 2. Unverified email token must return 403
    const unverRes = await fetch(`${baseUrl}/api/state`, {
      headers: {
        Authorization: 'Bearer token-unverified',
        'X-Workspace-Id': 'ws-alpha',
      },
    });
    assert.equal(unverRes.status, 403);

    // 3. Cross-workspace access by non-member must return 403
    const crossWsRes = await fetch(`${baseUrl}/api/state`, {
      headers: {
        Authorization: 'Bearer token-dev-alpha',
        'X-Workspace-Id': 'ws-beta',
      },
    });
    assert.equal(crossWsRes.status, 403);

    // 4. Viewer role can read state (200) but cannot deploy candidate (403)
    const viewerRead = await fetch(`${baseUrl}/api/state`, {
      headers: {
        Authorization: 'Bearer token-viewer-alpha',
        'X-Workspace-Id': 'ws-alpha',
        'X-Project-Id': 'proj-1',
      },
    });
    assert.equal(viewerRead.status, 200);

    const viewerDeploy = await fetch(`${baseUrl}/api/release/deploy-candidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-viewer-alpha',
        'X-Workspace-Id': 'ws-alpha',
        'X-Project-Id': 'proj-1',
      },
      body: JSON.stringify({ faultMode: 'payment_error' }),
    });
    assert.equal(viewerDeploy.status, 403);

    // 5. Developer in ws-alpha deploys Candidate V2 on proj-1; ws-beta/proj-1 stays isolated at 100% V1
    const devDeploy = await fetch(`${baseUrl}/api/release/deploy-candidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-dev-alpha',
        'X-Workspace-Id': 'ws-alpha',
        'X-Project-Id': 'proj-1',
      },
      body: JSON.stringify({ faultMode: 'payment_error' }),
    });
    assert.equal(devDeploy.status, 200);
    const alphaPayload = (await devDeploy.json()) as { traffic: { candidatePercent: number } };
    assert.equal(alphaPayload.traffic.candidatePercent, 10);

    const betaRead = await fetch(`${baseUrl}/api/state`, {
      headers: {
        Authorization: 'Bearer token-owner-beta',
        'X-Workspace-Id': 'ws-beta',
        'X-Project-Id': 'proj-1',
      },
    });
    assert.equal(betaRead.status, 200);
    const betaState = (await betaRead.json()) as { traffic: { candidatePercent: number; stablePercent: number } };
    assert.equal(betaState.traffic.candidatePercent, 0);
    assert.equal(betaState.traffic.stablePercent, 100);
  } finally {
    workspaceEngineRegistry.stopAllSyntheticMonitors();
    server.close();
    setAuthTestOverrides({ verifyToken: null, resolveMembership: null });
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }

  // Unit check on WorkspaceEngineRegistry isolation
  const reg = new WorkspaceEngineRegistry();
  const e1 = reg.getEngine('ws-1', 'proj-a');
  const e2 = reg.getEngine('ws-2', 'proj-a');
  assert.notEqual(e1, e2);
  reg.stopAllSyntheticMonitors();
});

test('15. V1.3 5-role RBAC (including security_auditor), active session revocation, and webhook replay protection', async () => {
  const prevEnv = process.env.NODE_ENV;
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  const webhookSecret = randomBytes(24).toString('hex');
  process.env.GITHUB_WEBHOOK_SECRET = webhookSecret;
  process.env.GITHUB_WEBHOOK_REPOSITORY = 'fixture/project';
  process.env.NODE_ENV = 'test';

  const makeUser = (uid: string, email: string, authAgeSec = 10) => ({
    uid,
    email,
    emailVerified: true,
    name: uid,
    picture: null,
    authTime: Math.floor(Date.now() / 1000) - authAgeSec,
    exp: Math.floor(Date.now() / 1000) + 3600,
    identityProvider: 'default-project',
    rawToken: `raw-${uid}-${authAgeSec}`,
  });

  setAuthTestOverrides({
    verifyToken: async (token: string) => {
      if (token === 'token-owner') return makeUser('uid-owner', 'owner@deployshield.ai', 10);
      if (token === 'token-admin') return makeUser('uid-admin', 'admin@deployshield.ai', 10);
      if (token === 'token-dev') return makeUser('uid-dev', 'dev@deployshield.ai', 10);
      if (token === 'token-viewer') return makeUser('uid-viewer', 'viewer@deployshield.ai', 10);
      if (token === 'token-auditor') return makeUser('uid-auditor', 'auditor@deployshield.ai', 10);
      if (token === 'token-stale-owner') return makeUser('uid-owner-stale', 'owner-stale@deployshield.ai', 1200);
      throw new Error('Invalid token');
    },
    resolveMembership: async (user, workspaceId: string) => {
      if (workspaceId !== 'ws-v13') return null;
      if (user.uid === 'uid-owner' || user.uid === 'uid-owner-stale') return 'owner';
      if (user.uid === 'uid-admin') return 'admin';
      if (user.uid === 'uid-dev') return 'developer';
      if (user.uid === 'uid-viewer') return 'viewer';
      if (user.uid === 'uid-auditor') return 'security_auditor';
      return null;
    },
  });

  const app = await createApp({ skipVite: true });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. security_auditor can read Security Command Center and export audit evidence (200)
    const auditorCmdRes = await fetch(`${baseUrl}/api/security/command-center`, {
      headers: {
        Authorization: 'Bearer token-auditor',
        'X-Workspace-Id': 'ws-v13',
      },
    });
    assert.equal(auditorCmdRes.status, 200);
    const cmdPayload = (await auditorCmdRes.json()) as {
      rbacMatrix: Array<{ capability: string }>;
      activeSessions: Array<{ sessionId: string; uid: string; revoked: boolean }>;
    };
    assert.ok(cmdPayload.rbacMatrix.length >= 5);

    const auditorExportRes = await fetch(`${baseUrl}/api/security/audit-export?format=json`, {
      headers: {
        Authorization: 'Bearer token-auditor',
        'X-Workspace-Id': 'ws-v13',
      },
    });
    assert.equal(auditorExportRes.status, 200);

    // 2. security_auditor cannot mutate release state or deploy candidates (403)
    const auditorDeployRes = await fetch(`${baseUrl}/api/release/deploy-candidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-auditor',
        'X-Workspace-Id': 'ws-v13',
      },
      body: JSON.stringify({ faultMode: 'healthy' }),
    });
    assert.equal(auditorDeployRes.status, 403);

    // 3. viewer cannot access /api/security/audit-export (403 - restricted to owner/admin/security_auditor)
    const viewerExportRes = await fetch(`${baseUrl}/api/security/audit-export?format=json`, {
      headers: {
        Authorization: 'Bearer token-viewer',
        'X-Workspace-Id': 'ws-v13',
      },
    });
    assert.equal(viewerExportRes.status, 403);

    // 4. Session revocation: dev makes a request, owner revokes dev's session, dev's next request is rejected with 401 SESSION_REVOKED
    const devStateRes = await fetch(`${baseUrl}/api/state`, {
      headers: {
        Authorization: 'Bearer token-dev',
        'X-Workspace-Id': 'ws-v13',
      },
    });
    assert.equal(devStateRes.status, 200);

    const ownerCmdRes = await fetch(`${baseUrl}/api/security/command-center`, {
      headers: {
        Authorization: 'Bearer token-owner',
        'X-Workspace-Id': 'ws-v13',
      },
    });
    const ownerCmd = (await ownerCmdRes.json()) as {
      activeSessions: Array<{ sessionId: string; uid: string; revoked: boolean }>;
    };
    const devSession = ownerCmd.activeSessions.find((s) => s.uid === 'uid-dev' && !s.revoked);
    assert.ok(devSession, 'Expected active session for uid-dev');

    const revokeRes = await fetch(
      `${baseUrl}/api/security/sessions/${encodeURIComponent(devSession.sessionId)}/revoke`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-owner',
          'X-Workspace-Id': 'ws-v13',
          'X-Reauth-Confirmed': 'true',
        },
        body: JSON.stringify({ reason: 'Security audit session revocation test' }),
      }
    );
    assert.equal(revokeRes.status, 200);

    const devAfterRevoke = await fetch(`${baseUrl}/api/state`, {
      headers: {
        Authorization: 'Bearer token-dev',
        'X-Workspace-Id': 'ws-v13',
      },
    });
    assert.equal(devAfterRevoke.status, 401);
    const revokeErr = (await devAfterRevoke.json()) as { code: string };
    assert.equal(revokeErr.code, 'SESSION_REVOKED');

    // 5. Reauthentication requirement: stale token without X-Reauth-Confirmed is blocked on sensitive kill-switch endpoint (403 REAUTH_REQUIRED)
    const staleKillSwitch = await fetch(`${baseUrl}/api/release/kill-switch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-stale-owner',
        'X-Reauth-Confirmed': 'true',
        'X-Workspace-Id': 'ws-v13',
      },
      body: JSON.stringify({ active: true, reason: 'Stale auth test' }),
    });
    assert.equal(staleKillSwitch.status, 403);
    const stalePayload = (await staleKillSwitch.json()) as { code: string };
    assert.equal(stalePayload.code, 'REAUTHENTICATION_REQUIRED');

    // 6. Duplicate webhook delivery ID replay protection returns 409 WEBHOOK_REPLAY_DETECTED
    const deliveryId = `gh-delivery-test-${Date.now()}`;
    const webhookBody = JSON.stringify({ repository: {full_name: 'fixture/project'} });
    const signature = 'sha256=' + createHmac('sha256', webhookSecret).update(webhookBody).digest('hex');
    const wh1 = await fetch(`${baseUrl}/api/github/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': 'ping',
        'X-GitHub-Delivery': deliveryId,
        'X-Hub-Signature-256': signature,
      },
      body: webhookBody,
    });
    assert.equal(wh1.status, 200);

    const wh2 = await fetch(`${baseUrl}/api/github/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': 'ping',
        'X-GitHub-Delivery': deliveryId,
        'X-Hub-Signature-256': signature,
      },
      body: webhookBody,
    });
    assert.equal(wh2.status, 409);
    const wh2Body = (await wh2.json()) as { code: string };
    assert.equal(wh2Body.code, 'WEBHOOK_REPLAY_DETECTED');
  } finally {
    if (previousSecret === undefined) delete process.env.GITHUB_WEBHOOK_SECRET;
    else process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    workspaceEngineRegistry.stopAllSyntheticMonitors();
    server.close();
    setAuthTestOverrides({ verifyToken: null, resolveMembership: null });
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test('16. V1.3 10-Check Deployment Security Gate, Production Approval enforcement (no self-approval), and Emergency Kill Switch', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false });

  // 1. Evaluate 10-check Deployment Security Gate for viewer role -> blocked by user_authorization check
  const gateViewer = engine.evaluateDeploymentSecurityGate({
    workspaceId: 'ws-prod',
    projectId: 'proj-prod',
    environment: 'production',
    actorRole: 'viewer',
  });
  assert.equal(gateViewer.checks.length, 10);
  assert.equal(gateViewer.allowed, false);

  // Deploying in production with enforceApprovalGate=true without approval throws DeploymentGateError
  assert.throws(() =>
    engine.deployCandidate('healthy', {
      workspaceId: 'ws-prod',
      projectId: 'proj-prod',
      environment: 'production',
      enforceApprovalGate: true,
      actorRole: 'developer',
    })
  );

  // 2. Developer requests production approval
  const reqRes = engine.requestReleaseApproval({
    workspaceId: 'ws-prod',
    projectId: 'proj-prod',
    projectName: 'ShieldMart Prod',
    environment: 'production',
    candidateVersion: 'v2.0.0-rc1',
    requestedByUid: 'uid-dev',
    requestedByEmail: 'dev@deployshield.ai',
    actorRole: 'developer',
  });
  assert.equal(reqRes.approval.status, 'pending');

  // 3. Self-approval by the requesting user in production is blocked when allowAdminSelfApprovalInSingleOwnerWorkspace is false
  assert.throws(() =>
    engine.reviewReleaseApproval({
      approvalId: reqRes.approval.id,
      decision: 'approved',
      reviewerUid: 'uid-dev',
      reviewerEmail: 'dev@deployshield.ai',
      reviewerRole: 'owner',
      comments: 'Attempting self-approval',
      allowAdminSelfApprovalInSingleOwnerWorkspace: false,
    })
  );

  // 4. Distinct Owner approves the production release
  const approvedRes = engine.reviewReleaseApproval({
    approvalId: reqRes.approval.id,
    decision: 'approved',
    reviewerUid: 'uid-owner',
    reviewerEmail: 'owner@deployshield.ai',
    reviewerRole: 'owner',
    comments: 'Approved after reviewing canary verification plan',
  });
  assert.equal(approvedRes.approval.status, 'approved');

  // 5. Security Gate now passes all 10 checks and allows deployment with approvalId
  const gateAfter = engine.evaluateDeploymentSecurityGate({
    workspaceId: 'ws-prod',
    projectId: 'proj-prod',
    environment: 'production',
    actorRole: 'developer',
  });
  assert.equal(gateAfter.allowed, true);
  const deployed = engine.deployCandidate('healthy', {
    workspaceId: 'ws-prod',
    projectId: 'proj-prod',
    environment: 'production',
    approvalId: approvedRes.approval.id,
    enforceApprovalGate: true,
    actorRole: 'developer',
  });
  assert.equal(deployed.traffic.candidatePercent, 10);

  // 6. Emergency Kill Switch: freezes releases, blocks promotion, and redirects to Verified Stable V1
  const ksState = engine.setEmergencyKillSwitch({
    active: true,
    actorUid: 'uid-owner',
    actorEmail: 'owner@deployshield.ai',
    reason: 'SEV-1 security advisory on candidate build',
  });
  assert.equal(ksState.killSwitch.active, true);
  assert.equal(ksState.killSwitch.newReleasesFrozen, true);
  assert.equal(ksState.traffic.stablePercent, 100);
  assert.equal(ksState.traffic.candidatePercent, 0);

  // Deploying while Kill Switch is active is blocked
  assert.throws(() =>
    engine.deployCandidate('healthy', {
      actorRole: 'owner',
    })
  );

  // 7. Emergency Kill Switch never redirects traffic to an unhealthy Stable V1
  engine.setEmergencyKillSwitch({
    active: false,
    actorUid: 'uid-owner',
    actorEmail: 'owner@deployshield.ai',
    reason: 'Reset kill switch',
  });
  engine.runRecoveryVerification();
  engine.deployCandidate('healthy');
  engine.updatePolicy({ simulateStableDegradation: true });
  const ksUnhealthyV1 = engine.setEmergencyKillSwitch({
    active: true,
    actorUid: 'uid-owner',
    actorEmail: 'owner@deployshield.ai',
    reason: 'Kill switch during simulated V1 outage',
  });
  assert.equal(ksUnhealthyV1.phase, 'incident_escalated');
  assert.equal(ksUnhealthyV1.killSwitch.candidateTrafficDisabled, false);
  assert.equal(ksUnhealthyV1.killSwitch.stableVersionHealthyAtActivation, false);
  engine.stopSyntheticMonitor();
});

test('17. V1.3 Intelligent Circuit Breaker, concurrent rollback prevention, rollback idempotency, dual-version failure escalation, and recovery verification failure', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({
    syntheticMonitoringEnabled: false,
    autoVerifyRecovery: false,
  });
  engine.deployCandidate('payment_error');

  // 1. Trigger consecutive candidate failures -> Circuit Breaker trips to OPEN and automatic rollback executes
  engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  const rb = engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  assert.equal(rb.autoRollbackTriggered, true);
  assert.equal(rb.state.circuitBreaker.status, 'open');
  assert.ok(rb.state.rollbackHistory.length >= 1);

  // Operator resets circuit breaker -> transitions back to CLOSED
  const resetState = engine.resetCircuitBreaker();
  assert.equal(resetState.circuitBreaker.status, 'closed');

  engine.runRecoveryVerification();
  // 2. Concurrent rollback lock prevention & rollback idempotency deduplication
  engine.deployCandidate('healthy');
  assert.throws(() =>
    engine.manualRollback('Concurrent test', {
      simulateConcurrentLock: true,
    })
  );

  const idemRollback1 = engine.manualRollback('Idempotent manual rollback', {
    idempotencyKey: 'rb-idem-101',
    actorEmail: 'sre@deployshield.ai',
  });
  const historyCountAfterFirst = idemRollback1.rollbackHistory.length;

  const idemRollback2 = engine.manualRollback('Idempotent manual rollback', {
    idempotencyKey: 'rb-idem-101',
    actorEmail: 'sre@deployshield.ai',
  });
  assert.equal(idemRollback2.rollbackHistory.length, historyCountAfterFirst);

  // 3. Recovery verification failure: if Stable V1 fails during verifying_recovery, recovery is NOT marked complete
  assert.equal(engine.getState().phase, 'verifying_recovery');
  engine.updatePolicy({ simulateStableDegradation: true });
  const failedRecovery = engine.runRecoveryVerification();
  assert.equal(failedRecovery.recoveryCompleted, false);
  assert.notEqual(failedRecovery.state.phase, 'recovered');

  // 4. Both versions failing (shared dependency outage): rollback escalates dual-version SEV-1 incident instead of claiming recovery
  engine.resetSession();
  engine.updatePolicy({
    syntheticMonitoringEnabled: false,
  });
  engine.deployCandidate('payment_error');
  engine.updatePolicy({simulateStableDegradation: true});
  engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  const dualFailureRes = engine.executeCheckout({ targetVersion: 'v2', source: 'transaction_lab' });
  assert.equal(dualFailureRes.state.phase, 'incident_escalated');
  const latestRollback = dualFailureRes.state.rollbackHistory[0];
  assert.equal(latestRollback.outcome, 'escalated_dual_failure');
  assert.equal(latestRollback.stableHealthyVerified, false);
  engine.stopSyntheticMonitor();
});

test('18. V1.3 Restart Reconciliation, SLO Insufficient Data & Compliance Calculations, and Controlled Resilience Lab', () => {
  const engine = new ReleaseProtectionEngine();
  engine.updatePolicy({ syntheticMonitoringEnabled: false });

  // 1. SLO calculation reports insufficient_data when sample count < minSampleCount
  const initialSlo = engine.evaluateSloCompliance();
  assert.equal(initialSlo.status, 'insufficient_data');
  assert.equal(initialSlo.actualAvailabilityPercent, null);

  // Run 6 healthy V1 checkouts (>= minSampleCount of 5) -> SLO status becomes healthy
  for (let i = 0; i < 6; i += 1) {
    engine.executeCheckout({
      items: [{ productId: 'prod-kettle-01', quantity: 1 }],
      targetVersion: 'v1',
      source: 'shieldmart',
    });
  }
  const compliantSlo = engine.evaluateSloCompliance();
  assert.equal(compliantSlo.status, 'healthy');
  assert.equal(compliantSlo.actualAvailabilityPercent, 100);
  assert.equal(compliantSlo.actualTransactionSuccessPercent, 100);

  // 2. Restart Reconciliation: interrupted release is held and blocks new deployments until operator reconciles
  const interrupted = engine.simulateInterruptedReleaseRestart();
  assert.equal(interrupted.disasterRecovery.interruptedReleaseHeld, true);
  assert.equal(
    interrupted.disasterRecovery.restartReconciliationStatus,
    'held_for_operator_intervention'
  );

  const gateDuringInterrupt = engine.evaluateDeploymentSecurityGate({
    actorRole: 'developer',
  });
  assert.equal(gateDuringInterrupt.allowed, false);

  const reconciled = engine.reconcileInterruptedRelease(
    'rollback_to_stable',
    'sre@deployshield.ai'
  );
  assert.equal(reconciled.disasterRecovery.interruptedReleaseHeld, false);
  assert.equal(
    reconciled.disasterRecovery.restartReconciliationStatus,
    'reconciled_safe'
  );
  assert.equal(reconciled.traffic.stablePercent, 100);

  // 3. Disaster recovery configuration snapshot export & restore
  const exportedSnap = engine.exportConfigurationSnapshot();
  assert.equal(exportedSnap.schemaVersion, 'deployshield-v1.3-config');
  const restored = engine.restoreConfigurationSnapshot(exportedSnap);
  assert.ok(restored.disasterRecovery.lastConfigRestoreAt);

  // 4. Controlled Resilience Lab: strictly blocked in production, executes & auto-cleans up in staging
  const prodBlocked = engine.runResilienceExperiment({
    scenario: 'incorrect_order_amount',
    environment: 'production',
    actorEmail: 'sre@deployshield.ai',
  });
  assert.equal(prodBlocked.experiment.status, 'blocked_production');

  const expResult = engine.runResilienceExperiment({
    scenario: 'incorrect_order_amount',
    environment: 'staging',
    actorEmail: 'sre@deployshield.ai',
  });
  assert.equal(expResult.experiment.status, 'completed');
  assert.equal(expResult.experiment.detectedByEngine, true);
  assert.equal(expResult.experiment.cleanedUpAutomatically, true);
  assert.equal(expResult.state.traffic.stablePercent, 100);
  engine.stopSyntheticMonitor();
});


