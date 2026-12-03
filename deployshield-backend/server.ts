import { runExperiment } from './server/experiment.ts';
import express, { type Request } from 'express';
import 'dotenv/config';
import { readWebConfig } from './server/webConfig.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  diagnoseIncidentWithGemini,
  formatIncidentMarkdownReport,
  probeGeminiConnection,
} from './server/diagnosis.ts';
import {
  DeploymentGateError,
  IdempotencyConflictError,
  PromotionGateError,
  ReleaseProtectionEngine,
  releaseEngine,
  type CartItemInput,
} from './server/engine.ts';
import {
  requireUserAuth,
  hasSingleOwnerMembership,
  requireRecentReauth,
  requireWorkspaceRole,
} from './server/identity.ts';
import { getIntegrationsReport, markGeminiVerification } from './server/integrations.ts';
import { getRecentStructuredLogs, logStructured, queryStructuredLogs } from './server/logger.ts';
import { createRateLimiter } from './server/rateLimit.ts';
import { persistenceAdapter } from './server/storage.ts';
import { workspaceEngineRegistry } from './server/workspaceRegistry.ts';
import {
  buildGitHubOAuthAuthorizeUrl,
  configureWorkspaceWebhookSecret,
  connectWorkspaceGitHubToken,
  disconnectWorkspaceGitHub,
  fetchGitHubRepoDetails,
  getEffectiveWebhookSecret,
  getGitHubConnectionStatus,
  handleGitHubOAuthCallback,
  listAuthorizedGitHubRepos,
  recordVerifiedGitHubWebhook,
  verifyGitHubWebhookSignature,
} from './server/github.ts';
import {
  createDefaultTransactionJourneys,
  validateExternalTargetUrl,
} from './server/transactionBuilder.ts';
import {
  executeAwsAdapterTrafficShift,
  inspectAwsEnvironment,
  setAwsProductionAutomationApproval,
  updateAwsDeploymentTargets,
} from './server/awsExplorer.ts';
import {
  COMPLIANCE_DISCLAIMER,
  buildSecurityCommandCenterSnapshot,
  checkAndRecordWebhookDeliveryId,
  exportComplianceEvidenceCsv,
  getServerAuditLedger,
  recordSecurityEvent,
  recordServerAuditLog,
  revokeAllSessionsForUser,
  revokeSessionById,
} from './server/securityCenter.ts';
import type {
  AppVersion,
  CandidateFaultMode,
  IncidentInvestigationStatus,
  IncidentSeverity,
  ProjectEnvironment,
  RequestSource,
  ResilienceScenarioId,
  TransactionJourneyConfig,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);


const VALID_FAULT_MODES: CandidateFaultMode[] = ['missing_order',
  'payment_error',
  'order_mismatch',
  'healthy',
];

const VALID_VERSIONS: AppVersion[] = ['v1', 'v2'];

const VALID_SOURCES: RequestSource[] = [
  'shieldmart',
  'transaction_lab',
  'control_check',
  'recovery_probe',
  'synthetic_canary',
  'custom_journey',
  'resilience_lab',
];

const VALID_SCENARIOS: ResilienceScenarioId[] = [
  'checkout_failure',
  'incorrect_order_amount',
  'missing_order_persistence',
  'dependency_unavailable',
  'excessive_latency',
  'invalid_response_schema',
  'shared_dependency_failure',
];

function resolveRequestEngine(req: Request): ReleaseProtectionEngine {
  const workspaceId = req.workspaceId ?? 'default';
  const projectId = req.projectId ?? 'default';
  if (workspaceId === 'default' && projectId === 'default') {
    return releaseEngine;
  }
  return workspaceEngineRegistry.getEngine(workspaceId, projectId);
}

export async function createApp(options?: { skipVite?: boolean }) {
  await releaseEngine.hydrateFromPersistence();

  const app = express();
  app.disable('x-powered-by');
  const origins = new Set((process.env.FRONTEND_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean));
  app.use((req, res, next) => {
    const origin = req.header('origin');
    res.set('Cache-Control', 'no-store');
    res.vary('Origin');
    if (origin && origins.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Workspace-Id, X-Project-Id, Idempotency-Key, X-Reauth-Confirmed');
      if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
    } else if (req.method === 'OPTIONS' && origin) { res.sendStatus(403); return; }
    next();
  });
  app.use(
    express.json({
      limit: '256kb',
      verify: (req: Request & { rawBody?: string }, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/provider-config.js', (_req, res) => {
    res.set('Cache-Control', 'no-store').type('application/javascript')
      .send('window.deployShieldConfig = ' + JSON.stringify(readWebConfig()) + ';');
  });

  const apiReadLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 360,
    scope: 'api_read',
  });
  const apiMutationLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 150,
    scope: 'api_mutation',
  });
  const aiDiagnosisLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    scope: 'ai_diagnosis',
  });

  // Keep clients on the same origin through the frontend reverse proxy.
  // Development and production share the same relative API paths.
  // --- Unauthenticated Container / ALB Health & Metrics Probes ---
  app.get(['/health', '/healthz', '/api/health'], apiReadLimiter, (_req, res) => {
    res.json({ok: true, service: 'deployshield-ai'});
  });
  app.get(['/ready', '/readyz'], apiReadLimiter, (_req, res) => {
    const storage = persistenceAdapter.getSnapshot();
    const ok = Boolean(readWebConfig().url && readWebConfig().publishableKey) && (process.env.PERSISTENCE_BACKEND !== 'dynamodb' || storage.verified);
    res.status(ok ? 200 : 503).json({ok});
  });
  app.get('/metrics', requireUserAuth, (_req, res) => res.redirect(307, '/api/metrics/prometheus'));
  // --- GitHub OAuth Popup Callback & Verified Webhook Receiver ---
  app.get('/api/github/oauth/callback', apiReadLimiter, async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state) {
      res.status(400).send('Missing GitHub OAuth code or state parameter.');
      return;
    }

    const result = await handleGitHubOAuthCallback({ code, state });
    const payloadJson = JSON.stringify({
      type: 'DEPLOYSHIELD_GITHUB_OAUTH_COMPLETE',
      ok: result.ok,
      login: result.login ?? null,
      error: result.error ?? null,
    }).replaceAll('<', '\\u003c');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(`<!DOCTYPE html>
<html>
  <head><title>DeployShield GitHub Authorization</title></head>
  <body style="font-family: sans-serif; background: #E5E8CE; color: #151A16; padding: 2rem;">
    <h3>${result.ok ? 'GitHub connected' : 'GitHub authorization failed'}</h3>
    <p>Return to the repository explorer to see the connection status.</p>
    <script>
      if (window.opener) {
        window.opener.postMessage(${payloadJson}, ${JSON.stringify(process.env.OAUTH_FRONTEND_ORIGIN || 'http://localhost:5173').replaceAll('<', '\\u003c')});
        setTimeout(() => window.close(), 400);
      }
    </script>
  </body>
</html>`);
  });

  app.post('/api/github/webhook', apiMutationLimiter, (req: Request & { rawBody?: string }, res) => {
    const workspaceId =
      typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()
        ? req.query.workspaceId.trim()
        : (req.header('x-workspace-id')?.trim() || 'default');
    const signature = req.header('x-hub-signature-256');
    const event = req.header('x-github-event') || 'push';
    const deliveryId = req.header('x-github-delivery') || '';

    const secret = getEffectiveWebhookSecret(workspaceId);
    if (!secret) {
      res.status(401).json({
        error:
          'Webhook verification secret is not configured for this workspace. Configure GITHUB_WEBHOOK_SECRET or a workspace webhook secret before accepting webhook deliveries.',
        code: 'WEBHOOK_SECRET_NOT_CONFIGURED',
      });
      return;
    }

    if (!deliveryId || deliveryId.length > 128 || !['ping', 'deployment_status'].includes(event)) {
      res.status(400).json({error: 'Expected a deployment_status or ping delivery with an identifier.'}); return;
    }
    const rawBody = req.rawBody ?? JSON.stringify(req.body ?? {});
    const verified = verifyGitHubWebhookSignature(rawBody, signature, secret);
    if (!verified) {
      recordSecurityEvent({
        workspaceId,
        category: 'webhook_verification',
        severity: 'High',
        actorUid: 'github-webhook',
        actorEmail: 'webhook@github.com',
        title: 'Invalid GitHub Webhook HMAC Signature Rejected',
        detail: `Rejected unsigned or tampered webhook delivery "${deliveryId}".`,
        endpoint: 'POST /api/github/webhook',
        outcome: 'blocked',
      });
      res.status(401).json({
        error: 'Invalid or missing X-Hub-Signature-256 HMAC signature.',
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
      return;
    }

    // V1.3 Webhook replay protection: reject duplicate delivery IDs
    const binding = process.env.GITHUB_WEBHOOK_REPOSITORY;
    if (!binding || workspaceId !== (process.env.GITHUB_WORKSPACE_ID || 'default') || req.body?.repository?.full_name !== binding) {
      res.status(403).json({error: 'Webhook repository binding does not match.'}); return;
    }
    const replayCheck = checkAndRecordWebhookDeliveryId(workspaceId + ':' + deliveryId);
    if (replayCheck.duplicate) {
      recordSecurityEvent({
        workspaceId,
        category: 'webhook_verification',
        severity: 'High',
        actorUid: 'github-webhook',
        actorEmail: 'webhook@github.com',
        title: 'Duplicate GitHub Webhook Replay Blocked',
        detail: `Rejected duplicate X-GitHub-Delivery ID "${deliveryId}".`,
        endpoint: 'POST /api/github/webhook',
        outcome: 'blocked',
      });
      res.status(409).json({
        error: `Duplicate webhook delivery ID "${deliveryId}" rejected (replay protection).`,
        code: 'WEBHOOK_REPLAY_DETECTED',
      });
      return;
    }

    const record = recordVerifiedGitHubWebhook({
      workspaceId,
      event,
      deliveryId,
      payload: (req.body ?? {}) as Record<string, unknown>,
      signatureVerified: true,
    });

    res.status(200).json({
      ok: true,
      webhook: record,
    });
  });

  // --- Protected Authentication Identity Verification Endpoint ---
  app.get('/api/auth/session', apiReadLimiter, requireUserAuth, (req, res) => {
    res.status(200).json({
      authenticated: true,
      identity: req.authIdentity,
      workspaceId: req.workspaceId,
      projectId: req.projectId ?? null,
      workspaceRole: req.workspaceRole,
      verifiedAt: new Date().toISOString(),
    });
  });

  // All remaining /api/* routes require a verified Firebase ID token
  app.use('/api', requireUserAuth, (req, _res, next) => {
    resolveRequestEngine(req).hydrateFromPersistence().then(() => next(), next);
  });

  app.get('/api/v1/health', apiReadLimiter, (req, res) => {
    const result = resolveRequestEngine(req).executeHealthCheck('v1', 'transaction_lab');
    res.status(result.metric.httpStatus).json({
      version: 'v1',
      status: 'ok',
      metric: result.metric,
    });
  });

  app.get('/api/v2/health', apiReadLimiter, (req, res) => {
    const result = resolveRequestEngine(req).executeHealthCheck('v2', 'transaction_lab');
    res.status(result.metric.httpStatus).json({
      version: 'v2',
      status: 'ok',
      metric: result.metric,
    });
  });

  // Prometheus text-format scrape endpoint (0.0.4)
  app.get('/api/metrics/prometheus', apiReadLimiter, (req, res) => {
    const state = resolveRequestEngine(req).getState();
    const lines = [
      '# HELP deployshield_traffic_percent Current traffic routing allocation percentage by version.',
      '# TYPE deployshield_traffic_percent gauge',
      `deployshield_traffic_percent{version="v1"} ${state.traffic.stablePercent}`,
      `deployshield_traffic_percent{version="v2"} ${state.traffic.candidatePercent}`,
      '# HELP deployshield_requests_total Total requests processed by version and endpoint.',
      '# TYPE deployshield_requests_total counter',
      `deployshield_requests_total{version="v1",endpoint="health",outcome="passed"} ${state.versions.v1.healthPassed}`,
      `deployshield_requests_total{version="v1",endpoint="checkout",outcome="passed"} ${state.versions.v1.checkoutPassed}`,
      `deployshield_requests_total{version="v1",endpoint="checkout",outcome="failed"} ${state.versions.v1.checkoutFailed}`,
      `deployshield_requests_total{version="v2",endpoint="health",outcome="passed"} ${state.versions.v2.healthPassed}`,
      `deployshield_requests_total{version="v2",endpoint="checkout",outcome="passed"} ${state.versions.v2.checkoutPassed}`,
      `deployshield_requests_total{version="v2",endpoint="checkout",outcome="failed"} ${state.versions.v2.checkoutFailed}`,
      '# HELP deployshield_rollbacks_total Total automatic and manual rollbacks triggered.',
      '# TYPE deployshield_rollbacks_total counter',
      `deployshield_rollbacks_total ${state.totals.totalRollbacks}`,
      '# HELP deployshield_verified_orders_total Total verified ShieldMart checkout orders.',
      '# TYPE deployshield_verified_orders_total counter',
      `deployshield_verified_orders_total ${state.totals.totalVerifiedOrders}`,
      '# HELP deployshield_active_workspace_engines Total active isolated workspace project engines.',
      '# TYPE deployshield_active_workspace_engines gauge',
      `deployshield_active_workspace_engines 1`,
      '',
    ];
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.status(200).send(lines.join('\n'));
  });

  // ==========================================================================
  // V1.3 SECURITY COMMAND CENTER, SESSION REVOCATION & COMPLIANCE EVIDENCE
  // ==========================================================================
  app.get(
    '/api/security/command-center',
    apiReadLimiter,
    requireWorkspaceRole(['owner', 'admin', 'security_auditor']),
    async (req, res) => {
      const workspaceId = req.workspaceId ?? 'default';
      const engine = resolveRequestEngine(req);
      const state = engine.getState();
      const ghStatus = await getGitHubConnectionStatus(workspaceId);
      const awsStatus = await inspectAwsEnvironment(workspaceId);

      const snapshot = buildSecurityCommandCenterSnapshot({
        workspaceId,
        currentRole: req.workspaceRole ?? 'security_auditor',
        githubWebhookSecretConfigured: ghStatus.webhookSecretConfigured,
        githubConnected: ghStatus.connected,
        awsCredentialsConfigured: awsStatus.credentialsConfigured,
        productionApprovalEnforced: state.approvalPolicy.productionRequiresApproval,
        killSwitchActive: state.killSwitch.active,
        autoRollbackEnabled: state.policy.autoRollbackEnabled,
      });

      res.status(200).json(snapshot);
    }
  );

  app.post(
    '/api/security/sessions/:sessionId/revoke',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const workspaceId = req.workspaceId ?? 'default';
      const sessionId = String(req.params.sessionId ?? '').trim();
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;

      const revoked = revokeSessionById({
        workspaceId,
        sessionId,
        actorUid: req.authIdentity?.uid ?? 'operator',
        actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
        reason,
      });

      if (!revoked) { res.status(404).json({ error: 'Session not found in this workspace.' }); return; }
      res.status(200).json({
        ok: true,
        sessionId,
        session: revoked,
      });
    }
  );

  app.post(
    '/api/security/sessions/revoke-all',
    apiMutationLimiter,
    (req, res) => {
      const workspaceId = req.workspaceId ?? 'default';
      const targetUid =
        typeof req.body?.targetUid === 'string' && req.body.targetUid.trim()
          ? req.body.targetUid.trim()
          : (req.authIdentity?.uid ?? '');
      const callerUid = req.authIdentity?.uid ?? '';
      const role = req.workspaceRole ?? 'viewer';

      // Users can revoke their own sessions; revoking another user's sessions requires owner/admin
      if (targetUid !== callerUid && role !== 'owner' && role !== 'admin') {
        res.status(403).json({
          error: 'Only Workspace Owners or Admins can revoke sessions for other team members.',
        });
        return;
      }

      const count = revokeAllSessionsForUser({
        workspaceId,
        targetUid,
        actorUid: callerUid,
        actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
        reason: typeof req.body?.reason === 'string' ? req.body.reason : 'Revoked all active sessions',
      });

      res.status(200).json({
        ok: true,
        revokedCount: count,
      });
    }
  );

  app.get(
    '/api/security/audit-export',
    apiReadLimiter,
    requireWorkspaceRole(['owner', 'admin', 'security_auditor']),
    (req, res) => {
      const workspaceId = req.workspaceId ?? 'default';
      const format = req.query.format === 'csv' ? 'csv' : 'json';
      const records = getServerAuditLedger(workspaceId);

      if (format === 'csv') {
        const csv = exportComplianceEvidenceCsv(records);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="deployshield-audit-evidence-${workspaceId}.csv"`
        );
        res.status(200).send(csv);
        return;
      }

      res.status(200).json({
        exportedAt: new Date().toISOString(),
        workspaceId,
        disclaimer: COMPLIANCE_DISCLAIMER,
        recordCount: records.length,
        records,
      });
    }
  );

  // ==========================================================================
  // V1.3 DEPLOYMENT SECURITY GATE, PRODUCTION APPROVALS & KILL SWITCH ROUTES
  // ==========================================================================
  app.get('/api/release/gate', apiReadLimiter, (req, res) => {
    const engine = resolveRequestEngine(req);
    const environment =
      req.query.environment === 'production' ||
      req.query.environment === 'staging' ||
      req.query.environment === 'development'
        ? (req.query.environment as ProjectEnvironment)
        : 'development';

    const report = engine.evaluateDeploymentSecurityGate({
      workspaceId: req.workspaceId ?? 'default',
      projectId: req.projectId ?? null,
      environment,
      actorRole: req.workspaceRole ?? 'owner',
    });

    res.status(200).json(report);
  });

  app.post(
    '/api/release/approvals/request',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const environment: ProjectEnvironment =
        req.body?.environment === 'production' ||
        req.body?.environment === 'staging' ||
        req.body?.environment === 'development'
          ? req.body.environment
          : 'production';

      const result = engine.requestReleaseApproval({
        workspaceId,
        projectId:
          typeof req.body?.projectId === 'string' && req.body.projectId.trim()
            ? req.body.projectId.trim()
            : (req.projectId ?? 'default-project'),
        projectName:
          typeof req.body?.projectName === 'string' && req.body.projectName.trim()
            ? req.body.projectName.trim()
            : 'ShieldMart Production Service',
        environment,
        candidateVersion:
          typeof req.body?.candidateVersion === 'string'
            ? req.body.candidateVersion.trim()
            : undefined,
        requestedByUid: req.authIdentity?.uid ?? 'developer',
        requestedByEmail: req.authIdentity?.email ?? 'developer@deployshield.ai',
        actorRole: req.workspaceRole ?? 'developer',
      });

      recordServerAuditLog({
        workspaceId,
        projectId: result.approval.projectId,
        resourceId: result.approval.id,
        actorUid: req.authIdentity?.uid ?? 'developer',
        actorEmail: req.authIdentity?.email ?? 'developer@deployshield.ai',
        action: 'release_initiated',
        summary: `Requested ${environment.toUpperCase()} release approval ${result.approval.id} for ${result.approval.projectName}.`,
        previousState: 'approval=none',
        resultingState: `approval=${result.approval.id}:pending`,
        outcome: 'success',
      });

      res.status(201).json(result);
    }
  );

  app.post(
    '/api/release/approvals/:id/review',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    async (req, res) => {
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const approvalId = String(req.params.id ?? '').trim();
      const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
      const comments =
        typeof req.body?.comments === 'string' ? req.body.comments.trim() : undefined;
      const requestedOverride = Boolean(
        req.body?.allowAdminSelfApprovalInSingleOwnerWorkspace
      );

      try {
        const allowAdminSelfApprovalInSingleOwnerWorkspace = requestedOverride && await hasSingleOwnerMembership(req);
        const result = engine.reviewReleaseApproval({
          approvalId,
          decision,
          reviewerUid: req.authIdentity?.uid ?? 'admin',
          reviewerEmail: req.authIdentity?.email ?? 'admin@deployshield.ai',
          reviewerRole: req.workspaceRole ?? 'admin',
          comments,
          allowAdminSelfApprovalInSingleOwnerWorkspace,
        });

        recordServerAuditLog({
          workspaceId,
          projectId: result.approval.projectId,
          resourceId: result.approval.id,
          actorUid: req.authIdentity?.uid ?? 'admin',
          actorEmail: req.authIdentity?.email ?? 'admin@deployshield.ai',
          action: decision === 'approved' ? 'release_approved' : 'release_rejected',
          summary: `Release approval ${result.approval.id} ${decision} by ${req.authIdentity?.email}.`,
          previousState: 'status=pending',
          resultingState: `status=${decision}`,
          outcome: 'success',
        });

        res.status(200).json(result);
      } catch (err) {
        if (err instanceof IdempotencyConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to review approval request.',
        });
      }
    }
  );

  app.post(
    '/api/release/approvals/policy',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const state = engine.updateApprovalPolicy(req.body ?? {});
      res.status(200).json(state);
    }
  );

  app.post(
    '/api/release/kill-switch',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      if (!requireRecentReauth(req, res)) {
        return;
      }
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const active = Boolean(req.body?.active);
      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 300)
          : active
            ? 'Emergency operator freeze activated.'
            : 'Emergency freeze cleared.';

      const prevActive = engine.getState().killSwitch.active;
      const state = engine.setEmergencyKillSwitch({
        active,
        actorUid: req.authIdentity?.uid ?? 'admin',
        actorEmail: req.authIdentity?.email ?? 'admin@deployshield.ai',
        reason,
      });

      recordSecurityEvent({
        workspaceId,
        category: 'kill_switch',
        severity: active ? 'Critical' : 'Informational',
        actorUid: req.authIdentity?.uid ?? 'admin',
        actorEmail: req.authIdentity?.email ?? 'admin@deployshield.ai',
        title: active ? 'Emergency Kill Switch Activated' : 'Emergency Kill Switch Deactivated',
        detail: reason,
        endpoint: 'POST /api/release/kill-switch',
        outcome: 'success',
      });

      recordServerAuditLog({
        workspaceId,
        actorUid: req.authIdentity?.uid ?? 'admin',
        actorEmail: req.authIdentity?.email ?? 'admin@deployshield.ai',
        action: active ? 'kill_switch_activated' : 'kill_switch_deactivated',
        summary: `${active ? 'Activated' : 'Deactivated'} Emergency Kill Switch: ${reason}`,
        previousState: `killSwitch.active=${prevActive}`,
        resultingState: `killSwitch.active=${active}`,
        outcome: 'success',
      });

      res.status(200).json(state);
    }
  );

  app.post(
    '/api/release/circuit-breaker/reset',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const state = engine.resetCircuitBreaker();
      res.status(200).json(state);
    }
  );

  // ==========================================================================
  // V1.3 SLO MANAGEMENT, CONTROLLED RESILIENCE LAB, DR & INCIDENT ESCALATION
  // ==========================================================================
  app.post(
    '/api/slo/config',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const prev = JSON.stringify(engine.getState().sloConfig);
      const state = engine.updateSloConfig(req.body ?? {});

      recordServerAuditLog({
        workspaceId,
        actorUid: req.authIdentity?.uid ?? 'operator',
        actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
        action: 'slo_updated',
        summary: `Updated SLO targets (availability ${state.sloConfig.availabilityTargetPercent}%, P95 <= ${state.sloConfig.p95LatencyTargetMs}ms).`,
        previousState: prev,
        resultingState: JSON.stringify(state.sloConfig),
        outcome: 'success',
      });

      res.status(200).json(state);
    }
  );

  app.post(
    '/api/resilience/run',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const scenario = req.body?.scenario as ResilienceScenarioId | undefined;
      if (!scenario || !VALID_SCENARIOS.includes(scenario)) {
        res.status(400).json({
          error: `Invalid resilience scenario. Allowed: ${VALID_SCENARIOS.join(', ')}`,
        });
        return;
      }

      const environment: ProjectEnvironment =
        req.body?.environment === 'production' ||
        req.body?.environment === 'staging' ||
        req.body?.environment === 'development'
          ? req.body.environment
          : 'development';

      const result = engine.runResilienceExperiment({
        scenario,
        environment,
        actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
      });

      recordServerAuditLog({
        workspaceId,
        resourceId: result.experiment.id,
        actorUid: req.authIdentity?.uid ?? 'operator',
        actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
        action: 'resilience_experiment_run',
        summary: `${result.experiment.status === 'blocked_production' ? 'Blocked' : 'Executed'} Controlled Resilience Lab scenario "${scenario}" (${environment}).`,
        previousState: `scenario=${scenario}`,
        resultingState: `status=${result.experiment.status}`,
        outcome: result.experiment.status === 'blocked_production' ? 'blocked' : 'success',
      });

      if (result.experiment.status === 'blocked_production') {
        res.status(403).json({
          error: result.experiment.summary,
          experiment: result.experiment,
          state: result.state,
        });
        return;
      }

      res.status(200).json(result);
    }
  );

  app.post(
    '/api/incidents/:id/escalation',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      try {
        const result = engine.updateIncidentEscalation({
          incidentId: req.params.id,
          severity: req.body?.severity as IncidentSeverity | undefined,
          assigneeEmail:
            req.body?.assigneeEmail !== undefined ? req.body.assigneeEmail : undefined,
          acknowledge: Boolean(req.body?.acknowledge),
          investigationStatus: req.body?.investigationStatus as
            | IncidentInvestigationStatus
            | undefined,
          postIncidentReviewNotes:
            typeof req.body?.postIncidentReviewNotes === 'string'
              ? req.body.postIncidentReviewNotes
              : undefined,
          actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
        });
        res.status(200).json(result);
      } catch (err) {
        res.status(404).json({
          error: err instanceof Error ? err.message : 'Incident not found.',
        });
      }
    }
  );

  app.get(
    '/api/dr/export-config',
    apiReadLimiter,
    requireWorkspaceRole(['owner', 'admin', 'security_auditor']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const snapshot = engine.exportConfigurationSnapshot();
      res.status(200).json(snapshot);
    }
  );

  app.post(
    '/api/dr/restore-config',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const state = engine.restoreConfigurationSnapshot(req.body ?? {});

      recordServerAuditLog({
        workspaceId,
        actorUid: req.authIdentity?.uid ?? 'admin',
        actorEmail: req.authIdentity?.email ?? 'admin@deployshield.ai',
        action: 'config_restored',
        summary: 'Restored Disaster Recovery configuration snapshot.',
        previousState: 'snapshot=prior',
        resultingState: `restoredAt=${state.disasterRecovery.lastConfigRestoreAt}`,
        outcome: 'success',
      });

      res.status(200).json(state);
    }
  );

  app.post(
    '/api/dr/simulate-restart',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const state = engine.simulateInterruptedReleaseRestart();
      res.status(200).json(state);
    }
  );

  app.post(
    '/api/dr/reconcile',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const action =
        req.body?.action === 'resume_canary' ? 'resume_canary' : 'rollback_to_stable';
      const state = engine.reconcileInterruptedRelease(
        action,
        req.authIdentity?.email ?? 'admin@deployshield.ai'
      );
      res.status(200).json(state);
    }
  );

  // --- Read Endpoints (All Workspace Members) ---
  app.post('/api/experiments/compare', apiMutationLimiter, requireWorkspaceRole(['owner','admin','developer']), (_req,res) => res.json(runExperiment()));
  app.get('/api/state', apiReadLimiter, (req, res) => {
    const engine = resolveRequestEngine(req);
    res.json(engine.getState());
  });

  app.get('/api/integrations/status', apiReadLimiter, async (_req, res) => {
    const report = await getIntegrationsReport();
    res.status(200).json(report);
  });

  app.post(
    '/api/integrations/gemini/probe',
    aiDiagnosisLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (_req, res) => {
      const probe = await probeGeminiConnection();
      markGeminiVerification(probe.ok ? 'verified' : 'failed', probe.ok ? null : probe.message);
      res.status(200).json(probe);
    }
  );

  app.get('/api/orders/verify/:orderId', apiReadLimiter, (req, res) => {
    const engine = resolveRequestEngine(req);
    const verification = engine.verifyOrder(req.params.orderId ?? '');
    res.status(verification.found ? 200 : 404).json(verification);
  });

  app.get(['/api/incidents/:id/report.md', '/api/incidents/:id/report.json'], apiReadLimiter, (req, res) => {
    const engine = resolveRequestEngine(req);
    const incident = engine.getIncidentById(req.params.id);
    if (!incident) {
      res.status(404).json({ error: `Incident ${req.params.id} was not found.` });
      return;
    }

    if (req.path.endsWith('.json')) {
      res.attachment('deployshield-incident-' + incident.id + '.json').json(incident);
      return;
    }
    const markdown = formatIncidentMarkdownReport(incident, engine.getState());
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="deployshield-incident-${incident.id}.md"`
    );
    res.status(200).send(markdown);
  });

  // --- V1.2 GitHub Integration Endpoints ---
  app.get('/api/github/status', apiReadLimiter, async (req, res) => {
    const status = await getGitHubConnectionStatus(req.workspaceId ?? 'default');
    res.status(200).json(status);
  });

  app.get('/api/github/oauth/url', apiReadLimiter, requireWorkspaceRole(['owner','admin']), (req, res) => {
    const redirectUri = process.env.GITHUB_OAUTH_CALLBACK_URL?.trim();
    if (!redirectUri) {res.status(503).json({error:'Configure the registered GitHub OAuth callback URL.'});return;}
    try {
      const authUrl = buildGitHubOAuthAuthorizeUrl({
        workspaceId: req.workspaceId ?? 'default',
        redirectUri,
      });
      res.status(200).json(authUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'GitHub OAuth not configured.',
      });
    }
  });

  app.post(
    '/api/github/connect-token',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const token = typeof req.body?.token === 'string' ? req.body.token : '';
      const webhookSecret =
        typeof req.body?.webhookSecret === 'string' ? req.body.webhookSecret : undefined;
      try {
        const status = await connectWorkspaceGitHubToken({
          workspaceId: req.workspaceId ?? 'default',
          token,
          authMethod: 'pat',
          webhookSecret,
        });
        res.status(200).json(status);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'GitHub token verification failed.',
        });
      }
    }
  );

  app.post(
    '/api/github/webhook-secret',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    async (req, res) => {
      const secret = typeof req.body?.webhookSecret === 'string' ? req.body.webhookSecret : '';
      try {
        configureWorkspaceWebhookSecret(req.workspaceId ?? 'default', secret);
        const status = await getGitHubConnectionStatus(req.workspaceId ?? 'default');
        res.status(200).json(status);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid webhook secret.',
        });
      }
    }
  );

  app.post(
    '/api/github/disconnect',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const status = await disconnectWorkspaceGitHub(req.workspaceId ?? 'default');
      res.status(200).json(status);
    }
  );

  app.get('/api/github/repos', apiReadLimiter, async (req, res) => {
    const q =
      typeof req.query.q === 'string'
        ? req.query.q
        : typeof req.query.query === 'string'
          ? req.query.query
          : undefined;
    try {
      const status = await getGitHubConnectionStatus(req.workspaceId ?? 'default');
      let repos: Awaited<ReturnType<typeof listAuthorizedGitHubRepos>> = [];
      try {
        repos = await listAuthorizedGitHubRepos(req.workspaceId ?? 'default', q);
      } catch (innerErr) {
        if (q || status.connected) {
          throw innerErr;
        }
      }
      res.status(200).json({ status, repos });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to list GitHub repositories.',
      });
    }
  });

  app.get('/api/github/repos/:owner/:repo/details', apiReadLimiter, async (req, res) => {
    const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;
    try {
      const [status, details] = await Promise.all([
        getGitHubConnectionStatus(req.workspaceId ?? 'default'),
        fetchGitHubRepoDetails(
          req.workspaceId ?? 'default',
          req.params.owner,
          req.params.repo,
          branch
        ),
      ]);
      res.status(200).json({ status, ...details });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to fetch repository details.',
      });
    }
  });

  // --- V1.2 Custom Business Transaction Builder & SSRF Validation Endpoints ---
  app.get('/api/transactions/journeys', apiReadLimiter, (req, res) => {
    const engine = resolveRequestEngine(req);
    res.status(200).json({
      journeys: engine.getTransactionJourneys(),
      templates: createDefaultTransactionJourneys(),
    });
  });

  app.post(
    '/api/transactions/validate-url',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      let allowed=false;
      try {allowed=(process.env.AUTHORIZED_TEST_ORIGINS ?? '').split(',').map(v=>v.trim()).includes(new URL(url).origin);} catch {}
      if (!allowed) {res.status(403).json({valid:false,reason:'Origin has not been approved.'});return;}
      const check = await validateExternalTargetUrl(url);
      res.status(check.valid ? 200 : 400).json(check);
    }
  );

  app.post(
    '/api/transactions/journeys',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const engine = resolveRequestEngine(req);
      const body = req.body as Partial<TransactionJourneyConfig> | undefined;
      if (!body || typeof body.name !== 'string' || !Array.isArray(body.steps)) {
        res.status(400).json({
          error: 'Journey name and steps array are required.',
        });
        return;
      }

      if (body.steps.length > 16 || body.steps.length < 1) {res.status(400).json({error:'Use 1 to 16 steps.'});return;}
      if (body.targetMode === 'external_authorized') {
        if (!req.registeredTargets || !body.isolatedTestEnvironmentConfirmed || ![body.stableBaseUrl,body.candidateBaseUrl].every(url => url && req.registeredTargets?.includes(url))) {
          res.status(403).json({error:'Use registered isolated project targets.'});return;
        }
        if (body.stableBaseUrl) {
          const check = await validateExternalTargetUrl(body.stableBaseUrl);
          if (!check.valid) {
            res.status(400).json({ error: `Stable Base URL rejected: ${check.reason}` });
            return;
          }
        }
        if (body.candidateBaseUrl) {
          const check = await validateExternalTargetUrl(body.candidateBaseUrl);
          if (!check.valid) {
            res.status(400).json({ error: `Candidate Base URL rejected: ${check.reason}` });
            return;
          }
        }
      }

      const saved = engine.upsertTransactionJourney({
        id: body.id || '',
        name: body.name,
        description: body.description ?? '',
        templateId: body.templateId ?? 'ecommerce_checkout',
        targetMode: body.targetMode ?? 'internal_shieldmart',
        stableBaseUrl: body.stableBaseUrl,
        candidateBaseUrl: body.candidateBaseUrl,
        isolatedTestEnvironmentConfirmed: Boolean(
          body.isolatedTestEnvironmentConfirmed ?? body.isolatedTestEnvironmentApproved ?? true
        ),
        steps: body.steps,
      });

      res.status(200).json(saved);
    }
  );

  app.delete(
    '/api/transactions/journeys/:id',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const state = engine.deleteTransactionJourney(req.params.id);
      res.status(200).json(state);
    }
  );

  app.post(
    '/api/transactions/journeys/:id/execute',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const engine = resolveRequestEngine(req);
      const targetVersion =
        req.body?.targetVersion === 'v1' || req.body?.targetVersion === 'v2'
          ? (req.body.targetVersion as AppVersion)
          : 'auto';
      try {
        const journey=engine.getTransactionJourneys().find(j=>j.id===req.params.id);
        if(journey?.targetMode==='external_authorized' && (!journey.isolatedTestEnvironmentConfirmed ||
          ![journey.stableBaseUrl,journey.candidateBaseUrl].every(url=>url && req.registeredTargets?.includes(url)))) {
          res.status(403).json({error:'External targets are not approved for this project.'});return;
        }
        const out = await engine.executeTransactionJourney(req.params.id, targetVersion);
        res.status(200).json(out);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to execute transaction journey.',
        });
      }
    }
  );

  // --- V1.2 AWS Integration Centre & Resource Explorer Endpoints ---
  app.get('/api/aws/environment', apiReadLimiter, async (req, res) => {
    const report = await inspectAwsEnvironment(req.workspaceId ?? 'default');
    res.status(200).json(report);
  });

  app.post(
    '/api/aws/targets',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const updated = updateAwsDeploymentTargets({
        workspaceId: req.workspaceId ?? 'default',
        ecsClusterArn: req.body?.ecsClusterArn,
        clusterArn: req.body?.clusterArn,
        ecsServiceName: req.body?.ecsServiceName,
        serviceArn: req.body?.serviceArn,
        albListenerArn: req.body?.albListenerArn,
        stableTargetGroupArn: req.body?.stableTargetGroupArn,
        candidateTargetGroupArn: req.body?.candidateTargetGroupArn,
      });
      res.status(200).json(updated);
    }
  );

  app.post(
    '/api/aws/approve',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      const updated = setAwsProductionAutomationApproval({
        workspaceId: req.workspaceId ?? 'default',
        approved: Boolean(req.body?.approved),
        actorEmail: req.authIdentity?.email ?? 'admin@workspace',
        clusterArn: req.body?.clusterArn,
        serviceArn: req.body?.serviceArn,
        stableTargetGroupArn: req.body?.stableTargetGroupArn,
        candidateTargetGroupArn: req.body?.candidateTargetGroupArn,
      });
      res.status(200).json({ deploymentControl: updated, ...updated });
    }
  );

  app.post(
    '/api/aws/shift-traffic',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      try {
        const candidateWeight = Number(
          req.body?.candidateWeight ?? req.body?.candidatePercent ?? 0
        );
        const actionType =
          req.body?.actionType === 'emergency_rollback' || candidateWeight === 0
            ? 'emergency_rollback'
            : 'weight_shift';
        const updated = executeAwsAdapterTrafficShift({
          workspaceId: req.workspaceId ?? 'default',
          candidateWeight,
          actionType,
          actorEmail: req.authIdentity?.email ?? 'admin@workspace',
        });

        const engine = resolveRequestEngine(req);
        const nextState =
          actionType === 'emergency_rollback'
            ? engine.manualRollback('AWS ALB adapter emergency rollback triggered.')
            : engine.updateTrafficSplit(updated.activeCandidateWeight);

        res.status(200).json({
          control: updated,
          adapter: updated,
          state: nextState,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'AWS adapter traffic shift failed.',
        });
      }
    }
  );

  // --- V1.2 Centralized Log Explorer Endpoint ---
  app.get('/api/logs', apiReadLimiter, (req, res) => {
    const level =
      req.query.level === 'info' ||
      req.query.level === 'warn' ||
      req.query.level === 'error'
        ? (req.query.level as 'info' | 'warn' | 'error')
        : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const correlationId =
      typeof req.query.correlationId === 'string' ? req.query.correlationId : undefined;
    const sinceIso =
      typeof req.query.sinceIso === 'string'
        ? req.query.sinceIso
        : typeof req.query.since === 'string'
          ? req.query.since
          : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 150;

    const logs = queryStructuredLogs({
      workspaceId: req.workspaceId,
      sinceIso,
      level,
      search,
      correlationId,
      limit,
    });
    res.status(200).json({ logs });
  });

  // --- Release & Policy Mutations (Owner, Admin, Developer) ---
  app.post(
    '/api/release/deploy-candidate',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const workspaceId = req.workspaceId ?? 'default';
      const faultMode = req.body?.faultMode as CandidateFaultMode | undefined;
      if (faultMode !== undefined && !VALID_FAULT_MODES.includes(faultMode)) {
        res.status(400).json({
          error: `Invalid faultMode. Must be one of: ${VALID_FAULT_MODES.join(', ')}.`,
        });
        return;
      }

      const environment: ProjectEnvironment | undefined =
        req.body?.environment === 'production' ||
        req.body?.environment === 'staging' ||
        req.body?.environment === 'development'
          ? req.body.environment
          : undefined;

      try {
        const state = engine.deployCandidate(faultMode, {
          environment,
          approvalId:
            typeof req.body?.approvalId === 'string' ? req.body.approvalId : undefined,
          enforceApprovalGate: Boolean(req.body?.enforceApprovalGate),
          actorRole: req.workspaceRole ?? 'developer',
          workspaceId,
          projectId: req.projectId ?? null,
        });

        recordServerAuditLog({
          workspaceId,
          projectId: req.projectId,
          actorUid: req.authIdentity?.uid ?? 'operator',
          actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
          action: 'release_initiated',
          summary: `Deployed Candidate V2 at ${state.traffic.candidatePercent}% canary traffic.`,
          previousState: 'phase=stable_only',
          resultingState: `phase=${state.phase},candidatePercent=${state.traffic.candidatePercent}`,
          outcome: 'success',
        });

        res.json(state);
      } catch (err) {
        if (err instanceof DeploymentGateError) {
          recordSecurityEvent({
            workspaceId,
            category: 'deployment_gate',
            severity: 'High',
            actorUid: req.authIdentity?.uid ?? 'operator',
            actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
            title: 'Deployment Blocked by Security Gate',
            detail: err.message,
            endpoint: 'POST /api/release/deploy-candidate',
            outcome: 'blocked',
          });
          recordServerAuditLog({
            workspaceId,
            projectId: req.projectId,
            actorUid: req.authIdentity?.uid ?? 'operator',
            actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
            action: 'deployment_gate_blocked',
            summary: err.message,
            outcome: 'blocked',
          });
          res.status(err.statusCode).json({
            error: err.message,
            code: 'DEPLOYMENT_GATE_BLOCKED',
            gateReport: err.gateReport,
          });
          return;
        }
        if (err instanceof IdempotencyConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to deploy candidate.',
        });
      }
    }
  );

  app.post(
    '/api/release/promote-stage',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      try {
        const result = engine.promoteCandidateStage();
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof PromotionGateError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Stage promotion failed.',
        });
      }
    }
  );

  app.post(
    '/api/release/synthetic-tick',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const engine = resolveRequestEngine(req);
      const tickResult = await engine.runSyntheticCanaryTick();
      res.status(200).json({
        executed: tickResult !== null,
        result: tickResult,
        state: engine.getState(),
      });
    }
  );

  app.post(
    '/api/release/traffic',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const candidatePercent = Number(req.body?.candidatePercent);
      if (!Number.isFinite(candidatePercent) || candidatePercent < 0 || candidatePercent > 100) {
        res.status(400).json({
          error: 'candidatePercent must be a number between 0 and 100.',
        });
        return;
      }

      try {
        const state = engine.updateTrafficSplit(candidatePercent);
        res.json(state);
      } catch (err) {
        if (err instanceof PromotionGateError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Traffic update failed.',
        });
      }
    }
  );

  app.post(
    '/api/release/fault-mode',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const faultMode = req.body?.faultMode as CandidateFaultMode;
      if (!VALID_FAULT_MODES.includes(faultMode)) {
        res.status(400).json({
          error: `faultMode must be one of: ${VALID_FAULT_MODES.join(', ')}.`,
        });
        return;
      }

      const state = engine.setCandidateFaultMode(faultMode);
      res.json(state);
    }
  );

  app.post(
    '/api/release/policy',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const state = engine.updatePolicy({
        initialCanaryPercent:
          req.body?.initialCanaryPercent !== undefined
            ? Number(req.body.initialCanaryPercent)
            : undefined,
        consecutiveFailureThreshold:
          req.body?.consecutiveFailureThreshold !== undefined
            ? Number(req.body.consecutiveFailureThreshold)
            : undefined,
        recoveryChecksRequired:
          req.body?.recoveryChecksRequired !== undefined
            ? Number(req.body.recoveryChecksRequired)
            : undefined,
        autoRollbackEnabled:
          req.body?.autoRollbackEnabled !== undefined
            ? Boolean(req.body.autoRollbackEnabled)
            : undefined,
        requireStableControlPass:
          req.body?.requireStableControlPass !== undefined
            ? Boolean(req.body.requireStableControlPass)
            : undefined,
        autoVerifyRecovery:
          req.body?.autoVerifyRecovery !== undefined
            ? Boolean(req.body.autoVerifyRecovery)
            : undefined,
        syntheticMonitoringEnabled:
          req.body?.syntheticMonitoringEnabled !== undefined
            ? Boolean(req.body.syntheticMonitoringEnabled)
            : undefined,
        syntheticIntervalMs:
          req.body?.syntheticIntervalMs !== undefined
            ? Number(req.body.syntheticIntervalMs)
            : undefined,
        autoPromoteEnabled:
          req.body?.autoPromoteEnabled !== undefined
            ? Boolean(req.body.autoPromoteEnabled)
            : undefined,
        minSamplesPerStage:
          req.body?.minSamplesPerStage !== undefined
            ? Number(req.body.minSamplesPerStage)
            : undefined,
        maxErrorRatePercent:
          req.body?.maxErrorRatePercent !== undefined
            ? Number(req.body.maxErrorRatePercent)
            : undefined,
        maxP95LatencyMs:
          req.body?.maxP95LatencyMs !== undefined
            ? Number(req.body.maxP95LatencyMs)
            : undefined,
        requestTimeoutMs:
          req.body?.requestTimeoutMs !== undefined
            ? Number(req.body.requestTimeoutMs)
            : undefined,
        escalateOnDualFailure:
          req.body?.escalateOnDualFailure !== undefined
            ? Boolean(req.body.escalateOnDualFailure)
            : undefined,
        simulateStableDegradation:
          req.body?.simulateStableDegradation !== undefined
            ? Boolean(req.body.simulateStableDegradation)
            : undefined,
      });
      res.json(state);
    }
  );

  app.post(
    '/api/release/rollback',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim().length > 0
          ? req.body.reason.trim().slice(0, 240)
          : undefined;
      const idempotencyKey =
        req.header('Idempotency-Key')?.trim() ||
        (typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey.trim()
          : undefined);

      try {
        const state = engine.manualRollback(reason, {
          idempotencyKey,
          actorEmail: req.authIdentity?.email ?? 'operator@deployshield.ai',
          simulateConcurrentLock: Boolean(req.body?.simulateConcurrentLock),
        });
        res.json(state);
      } catch (err) {
        if (err instanceof IdempotencyConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Rollback failed.',
        });
      }
    }
  );

  app.post(
    '/api/release/verify-recovery',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const response = engine.runRecoveryVerification();
      res.json(response);
    }
  );

  app.post(
    '/api/release/reset',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const state = engine.resetSession();
      res.json(state);
    }
  );

  // --- Transaction Lab & ShieldMart Execution Endpoints ---
  app.post(
    '/api/test/health',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const version = req.body?.version as AppVersion;
      if (!VALID_VERSIONS.includes(version)) {
        res.status(400).json({ error: 'version must be "v1" or "v2".' });
        return;
      }
      const source: RequestSource = VALID_SOURCES.includes(req.body?.source)
        ? req.body.source
        : 'transaction_lab';

      const result = engine.executeHealthCheck(version, source);
      res.json(result);
    }
  );

  app.post(
    '/api/test/compare',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const productId =
        typeof req.body?.productId === 'string' ? req.body.productId : undefined;
      try {
        const result = engine.runSideBySideComparison(productId);
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Comparison execution failed.',
        });
      }
    }
  );

  app.post(
    '/api/test/batch',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const count = Number(req.body?.count ?? 5);
      if (!Number.isFinite(count) || count < 1 || count > 25) {
        res.status(400).json({ error: 'count must be between 1 and 25.' });
        return;
      }
      const result = engine.runBatchTraffic(count);
      res.json(result);
    }
  );

  app.post(
    '/api/test/guided-drill',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      const result = engine.runGuidedProtectionDrill();
      res.json(result);
    }
  );

  app.post(
    '/api/checkout',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    (req, res) => {
      const engine = resolveRequestEngine(req);
      try {
        const items = Array.isArray(req.body?.items)
          ? (req.body.items as CartItemInput[])
          : undefined;
        const targetVersion =
          req.body?.targetVersion === 'v1' || req.body?.targetVersion === 'v2'
            ? (req.body.targetVersion as AppVersion)
            : 'auto';
        const source: RequestSource = VALID_SOURCES.includes(req.body?.source)
          ? req.body.source
          : 'shieldmart';
        const idempotencyKey =
          req.header('Idempotency-Key')?.trim() ||
          (typeof req.body?.idempotencyKey === 'string'
            ? req.body.idempotencyKey.trim()
            : undefined);

        const result = engine.executeCheckout({
          items,
          customerName:
            typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
          customerEmail:
            typeof req.body?.customerEmail === 'string' ? req.body.customerEmail : undefined,
          targetVersion,
          source,
          idempotencyKey,
        });

        res.status(200).json(result);
      } catch (err) {
        if (err instanceof IdempotencyConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid checkout request.',
        });
      }
    }
  );

  app.post(
    '/api/incidents/:id/diagnose',
    aiDiagnosisLimiter,
    requireWorkspaceRole(['owner', 'admin', 'developer']),
    async (req, res) => {
      const engine = resolveRequestEngine(req);
      const incidentId = req.params.id;
      const incident = engine.getIncidentById(incidentId);
      if (!incident) {
        res.status(404).json({ error: `Incident ${incidentId} was not found.` });
        return;
      }

      const diagnosis = await diagnoseIncidentWithGemini(incident, engine.getState());
      const updated = engine.saveIncidentDiagnosis(incidentId, diagnosis);

      res.json({
        incident: updated,
        diagnosis,
        state: engine.getState(),
      });
    }
  );

  // --- Workspace & Project Lifecycle Cleanup Endpoints ---
  app.delete(
    '/api/workspaces/:workspaceId/projects/:projectId/engine',
    apiMutationLimiter,
    requireWorkspaceRole(['owner', 'admin']),
    (req, res) => {
      if (req.params.workspaceId !== req.workspaceId) { res.status(403).json({ error: 'Workspace mismatch.' }); return; }
      const removed = workspaceEngineRegistry.deleteProjectEngine(
        req.params.workspaceId,
        req.params.projectId
      );
      res.status(200).json({ ok: true, removed });
    }
  );

  app.delete(
    '/api/workspaces/:workspaceId/engines',
    apiMutationLimiter,
    requireWorkspaceRole(['owner']),
    (req, res) => {
      if (req.params.workspaceId !== req.workspaceId) { res.status(403).json({ error: 'Workspace mismatch.' }); return; }
      const removedCount = workspaceEngineRegistry.deleteWorkspaceEngines(
        req.params.workspaceId
      );
      res.status(200).json({ ok: true, removedCount });
    }
  );

  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Unknown API endpoint.' }); });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';
  const PORT = Number(process.env.PORT) || 3000;
  createApp()
    .then((app) => {
      const server = app.listen(PORT, '0.0.0.0', () => {
        logStructured(
          'info',
          'server_started',
          `DeployShield API listening on http://0.0.0.0:${PORT}`,
          { port: PORT, nodeEnv: process.env.NODE_ENV ?? 'development' }
        );
      });

      const handleShutdown = (signal: string) => {
        logStructured('info', 'server_stopping', `Received ${signal}; shutting down cleanly.`);
        releaseEngine.stopSyntheticMonitor();
        workspaceEngineRegistry.stopAllSyntheticMonitors();
        server.close(() => {
          process.exit(0);
        });
      };

      process.on('SIGTERM', () => handleShutdown('SIGTERM'));
      process.on('SIGINT', () => handleShutdown('SIGINT'));
    })
    .catch((err) => {
      logStructured('error', 'server_startup_failed', 'Failed to start DeployShield AI server', {
        error: err instanceof Error ? err.message : String(err),
      });
      process.exit(1);
    });
}
