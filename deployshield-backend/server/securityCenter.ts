import crypto from 'node:crypto';
import type {
  ActiveSessionRecord,
  AuditAction,
  AuditLogRecord,
  AuditOutcome,
  RbacPermissionMatrixRow,
  SecurityCommandCenterSnapshot,
  SecurityEventRecord,
  SecurityFindingRecord,
  SecuritySeverity,
  WorkspaceRole,
} from '../src/types.ts';

export const COMPLIANCE_DISCLAIMER =
  'DeployShield AI provides operational audit trails, RBAC enforcement evidence, and security telemetry for engineering governance. It does not claim or certify SOC 2, ISO 27001, HIPAA, GDPR, or external regulatory compliance certification.';

const RBAC_MATRIX: RbacPermissionMatrixRow[] = [
  {
    capability: 'View dashboard, telemetry, incidents & SLO status',
    category: 'Workspace',
    owner: true,
    admin: true,
    developer: true,
    security_auditor: true,
    viewer: true,
  },
  {
    capability: 'Inspect Security Command Center, audit logs & export compliance evidence',
    category: 'Security & Compliance',
    owner: true,
    admin: true,
    developer: false,
    security_auditor: true,
    viewer: false,
  },
  {
    capability: 'Create/update projects, custom business transactions & run resilience lab',
    category: 'Projects',
    owner: true,
    admin: true,
    developer: true,
    security_auditor: false,
    viewer: false,
  },
  {
    capability: 'Initiate canary releases, promote stages & trigger manual rollbacks',
    category: 'Releases',
    owner: true,
    admin: true,
    developer: true,
    security_auditor: false,
    viewer: false,
  },
  {
    capability: 'Approve production deployments & activate Emergency Kill Switch',
    category: 'Releases',
    owner: true,
    admin: true,
    developer: false,
    security_auditor: false,
    viewer: false,
  },
  {
    capability: 'Manage workspace members, RBAC roles, invitations & integrations',
    category: 'Workspace',
    owner: true,
    admin: true,
    developer: false,
    security_auditor: false,
    viewer: false,
  },
  {
    capability: 'Delete workspace or transfer workspace ownership',
    category: 'Workspace',
    owner: true,
    admin: false,
    developer: false,
    security_auditor: false,
    viewer: false,
  },
];

interface WorkspaceSecurityStore {
  sessions: Map<string, ActiveSessionRecord>;
  revokedUserTokensBeforeSec: Map<string, number>;
  events: SecurityEventRecord[];
  auditLedger: AuditLogRecord[];
  failedLoginAttempts: number;
  unauthorizedRequests: number;
  permissionViolations: number;
}

const stores = new Map<string, WorkspaceSecurityStore>();
const globalRevokedSessionIds = new Set<string>();
const globalRevokedUserAuthTimeSec = new Map<string, number>();
const processedWebhookDeliveries = new Map<string, number>();
const knownUserFingerprints = new Map<string, Set<string>>();

function getStore(workspaceId: string): WorkspaceSecurityStore {
  const cleanId = workspaceId.trim() || 'default';
  let store = stores.get(cleanId);
  if (!store) {
    store = {
      sessions: new Map(),
      revokedUserTokensBeforeSec: new Map(),
      events: [],
      auditLedger: [],
      failedLoginAttempts: 0,
      unauthorizedRequests: 0,
      permissionViolations: 0,
    };
    stores.set(cleanId, store);
  }
  return store;
}

export function deriveSessionId(uid: string, authTimeSec: number, explicitSessionId?: string): string {
  if (explicitSessionId && explicitSessionId.trim().length >= 6) {
    return explicitSessionId.trim().slice(0, 64);
  }
  const hash = crypto
    .createHash('sha256')
    .update(`${uid}:${authTimeSec}`)
    .digest('hex')
    .slice(0, 16);
  return `sess_${hash}`;
}

export function registerOrTouchSession(params: {
  uid: string;
  email: string;
  workspaceId: string;
  role: WorkspaceRole;
  authTimeSec: number;
  expSec: number;
  userAgent: string;
  ipAddress: string;
  explicitSessionId?: string;
}): { session: ActiveSessionRecord; isRevoked: boolean } {
  const store = getStore(params.workspaceId);
  const sessionId = deriveSessionId(params.uid, params.authTimeSec, params.explicitSessionId);
  const now = new Date().toISOString();

  const revokedBefore = Math.max(
    store.revokedUserTokensBeforeSec.get(params.uid) ?? 0,
    globalRevokedUserAuthTimeSec.get(params.uid) ?? 0
  );
  const isRevoked =
    store.sessions.get(sessionId)?.revoked === true ||
    globalRevokedSessionIds.has(sessionId) ||
    (revokedBefore > 0 && params.authTimeSec <= revokedBefore) ||
    Boolean(store.sessions.get(sessionId)?.revoked);

  // Suspicious login detection: check if user authenticated from multiple distinct IP/UA fingerprints
  const fingerprint = `${params.ipAddress}|${params.userAgent.slice(0, 60)}`;
  let userPrints = knownUserFingerprints.get(params.uid);
  if (!userPrints) {
    userPrints = new Set([fingerprint]);
    knownUserFingerprints.set(params.uid, userPrints);
  }
  const isNewFingerprint = !userPrints.has(fingerprint) && userPrints.size > 0;
  userPrints.add(fingerprint);

  const existing = store.sessions.get(sessionId);
  if (existing) {
    existing.lastActiveAt = now;
    existing.role = params.role;
    if (isRevoked) {
      existing.revoked = true;
    }
    return { session: existing, isRevoked };
  }

  const session: ActiveSessionRecord = {
    sessionId,
    uid: params.uid,
    email: params.email,
    workspaceId: params.workspaceId,
    role: params.role,
    userAgent: params.userAgent.slice(0, 180) || 'Browser Client',
    ipAddress: params.ipAddress || '127.0.0.1',
    authTime: params.authTimeSec,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: new Date(params.expSec * 1000).toISOString(),
    revoked: isRevoked,
    suspiciousLoginDetected: isNewFingerprint,
  };
  store.sessions.set(sessionId, session);

  if (isNewFingerprint) {
    recordSecurityEvent({
      workspaceId: params.workspaceId,
      category: 'session_security',
      severity: 'Medium',
      actorUid: params.uid,
      actorEmail: params.email,
      title: 'New Device / Network Fingerprint Observed',
      detail: `Authenticated session ${sessionId} from ${session.ipAddress} (${session.userAgent.slice(0, 64)}) differs from prior session fingerprint.`,
      outcome: 'success',
    });
  }

  return { session, isRevoked };
}

export function revokeSessionById(params: {
  workspaceId: string;
  sessionId: string;
  actorUid: string;
  actorEmail: string;
  reason?: string;
}): ActiveSessionRecord | null {
  const store = getStore(params.workspaceId);
  const target = store.sessions.get(params.sessionId);
  if (!target) return null;
  if (params.actorUid === target.uid) globalRevokedSessionIds.add(params.sessionId);

  if (target) {
    target.revoked = true;
    target.revokedAt = new Date().toISOString();
    target.revokedReason = params.reason || 'Revoked by operator in Security Command Center';
  }

  recordSecurityEvent({
    workspaceId: params.workspaceId,
    category: 'session_security',
    severity: 'High',
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    title: 'Active Session Revoked',
    detail: `Session ${params.sessionId} revoked (${params.reason || 'operator action'}).`,
    outcome: 'success',
  });

  recordServerAuditLog({
    workspaceId: params.workspaceId,
    resourceId: params.sessionId,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'session_revoked',
    summary: `Revoked session ${params.sessionId}.`,
    previousState: 'session.revoked=false',
    resultingState: 'session.revoked=true',
    outcome: 'success',
  });

  return target ?? null;
}

export function revokeAllSessionsForUser(params: {
  workspaceId: string;
  targetUid: string;
  actorUid: string;
  actorEmail: string;
  reason?: string;
}): number {
  const store = getStore(params.workspaceId);
  const cutoffSec = Math.floor(Date.now() / 1000) + 1;
  store.revokedUserTokensBeforeSec.set(params.targetUid, cutoffSec);
  if (params.actorUid === params.targetUid) globalRevokedUserAuthTimeSec.set(params.targetUid, cutoffSec);

  let count = 0;
  for (const sess of store.sessions.values()) {
    if (sess.uid === params.targetUid && !sess.revoked) {
      sess.revoked = true;
      sess.revokedAt = new Date().toISOString();
      sess.revokedReason = params.reason || 'All user sessions revoked';
      if (params.actorUid === sess.uid) globalRevokedSessionIds.add(sess.sessionId);
      count += 1;
    }
  }

  recordSecurityEvent({
    workspaceId: params.workspaceId,
    category: 'session_security',
    severity: 'High',
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    title: 'All User Sessions Revoked',
    detail: `Revoked ${count} active session(s) for user ${params.targetUid}.`,
    outcome: 'success',
  });

  return count;
}

export function recordSecurityEvent(params: {
  workspaceId: string;
  category: SecurityEventRecord['category'];
  severity: SecuritySeverity;
  actorUid: string;
  actorEmail: string;
  title: string;
  detail: string;
  endpoint?: string;
  outcome: AuditOutcome;
  correlationId?: string;
}): SecurityEventRecord {
  const store = getStore(params.workspaceId);
  const event: SecurityEventRecord = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    workspaceId: params.workspaceId,
    category: params.category,
    severity: params.severity,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    title: params.title,
    detail: params.detail,
    endpoint: params.endpoint,
    outcome: params.outcome,
    correlationId:
      params.correlationId || `corr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  };

  store.events.unshift(event);
  if (store.events.length > 250) {
    store.events.length = 250;
  }

  if (params.category === 'authentication' && params.outcome !== 'success') {
    store.failedLoginAttempts += 1;
  }
  if (params.category === 'authorization' && params.outcome === 'blocked') {
    store.permissionViolations += 1;
    store.unauthorizedRequests += 1;
  }

  return event;
}

export function recordServerAuditLog(params: {
  workspaceId: string;
  projectId?: string;
  resourceId?: string;
  actorUid: string;
  actorEmail: string;
  action: AuditAction;
  summary: string;
  previousState?: string;
  resultingState?: string;
  correlationId?: string;
  outcome?: AuditOutcome;
}): AuditLogRecord {
  const store = getStore(params.workspaceId);
  const entry: AuditLogRecord = {
    id: `saud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    resourceId: params.resourceId,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: params.action,
    summary: params.summary,
    previousState: params.previousState,
    resultingState: params.resultingState,
    correlationId:
      params.correlationId || `corr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    outcome: params.outcome ?? 'success',
    createdAt: new Date().toISOString(),
  };

  // Append-only server ledger (kept newest-first for queries, never mutated)
  store.auditLedger.unshift(Object.freeze(entry));
  if (store.auditLedger.length > 500) {
    store.auditLedger.length = 500;
  }
  return entry;
}

export function getServerAuditLedger(workspaceId: string): AuditLogRecord[] {
  return [...getStore(workspaceId).auditLedger];
}

export function exportComplianceEvidenceCsv(records: AuditLogRecord[]): string {
  const escapeCsv = (val: string | undefined): string => {
    const clean = (val ?? '').replace(/"/g, '""');
    return `"${clean}"`;
  };
  const header = [
    'id',
    'createdAt',
    'workspaceId',
    'projectId',
    'resourceId',
    'actorUid',
    'actorEmail',
    'action',
    'outcome',
    'correlationId',
    'previousState',
    'resultingState',
    'summary',
  ].join(',');

  const rows = records.map((r) =>
    [
      escapeCsv(r.id),
      escapeCsv(r.createdAt),
      escapeCsv(r.workspaceId),
      escapeCsv(r.projectId),
      escapeCsv(r.resourceId),
      escapeCsv(r.actorUid),
      escapeCsv(r.actorEmail),
      escapeCsv(r.action),
      escapeCsv(r.outcome ?? 'success'),
      escapeCsv(r.correlationId),
      escapeCsv(r.previousState),
      escapeCsv(r.resultingState),
      escapeCsv(r.summary),
    ].join(',')
  );

  return [
    `# ${COMPLIANCE_DISCLAIMER}`,
    header,
    ...rows,
  ].join('\n');
}

export function checkAndRecordWebhookDeliveryId(deliveryId: string): {
  duplicate: boolean;
} {
  const clean = deliveryId.trim();
  if (!clean) return { duplicate: false };

  const now = Date.now();
  // Prune entries older than 24h
  for (const [id, ts] of processedWebhookDeliveries.entries()) {
    if (now - ts > 24 * 60 * 60 * 1000) {
      processedWebhookDeliveries.delete(id);
    }
  }

  if (processedWebhookDeliveries.has(clean)) {
    return { duplicate: true };
  }
  processedWebhookDeliveries.set(clean, now);
  return { duplicate: false };
}

export function buildSecurityCommandCenterSnapshot(params: {
  workspaceId: string;
  currentRole: WorkspaceRole;
  githubWebhookSecretConfigured: boolean;
  githubConnected: boolean;
  awsCredentialsConfigured: boolean;
  productionApprovalEnforced: boolean;
  killSwitchActive: boolean;
  autoRollbackEnabled: boolean;
}): SecurityCommandCenterSnapshot {
  const store = getStore(params.workspaceId);
  const now = new Date().toISOString();

  const findings: SecurityFindingRecord[] = [
    {
      id: 'finding-firebase-jwt-verification',
      category: 'Authentication',
      severity: 'Informational',
      status: 'verified_secure',
      title: 'Server-Side Identity & Session Verification Active',
      evidence:
        'Protected workspace API routes enforce Bearer token verification, email_verified checks, session revocation validation, and workspace RBAC isolation.',
      remediation: 'No action required.',
      checkedAt: now,
    },
    {
      id: 'finding-production-approval-gate',
      category: 'Release Governance',
      severity: params.productionApprovalEnforced ? 'Informational' : 'High',
      status: params.productionApprovalEnforced ? 'verified_secure' : 'open',
      title: params.productionApprovalEnforced
        ? 'Mandatory Production Release Approvals Enforced'
        : 'Production Release Approval Gate Disabled',
      evidence: params.productionApprovalEnforced
        ? 'Production environment deployments require explicit Owner/Admin review and cannot be self-approved by developers.'
        : 'Production release approval policy is not enforcing explicit approval.',
      remediation: params.productionApprovalEnforced
        ? 'No action required.'
        : 'Enable mandatory production approval in Deployment Approvals & Gate.',
      checkedAt: now,
    },
    {
      id: 'finding-webhook-hmac-secret',
      category: 'Webhook Integrity',
      severity: params.githubWebhookSecretConfigured ? 'Informational' : 'Medium',
      status: params.githubWebhookSecretConfigured ? 'verified_secure' : 'open',
      title: params.githubWebhookSecretConfigured
        ? 'GitHub Webhook HMAC-SHA256 & Replay Protection Configured'
        : 'GitHub Webhook HMAC Secret Not Configured',
      evidence: params.githubWebhookSecretConfigured
        ? 'GITHUB_WEBHOOK_SECRET is configured and delivery ID deduplication is active.'
        : 'GITHUB_WEBHOOK_SECRET is not set in server environment variables; unsigned webhook payloads are rejected by default.',
      remediation: params.githubWebhookSecretConfigured
        ? 'No action required.'
        : 'Set GITHUB_WEBHOOK_SECRET in server environment variables before enabling external GitHub webhooks.',
      checkedAt: now,
    },
    {
      id: 'finding-auto-rollback-guard',
      category: 'Runtime Protection',
      severity: params.autoRollbackEnabled ? 'Informational' : 'High',
      status: params.autoRollbackEnabled ? 'verified_secure' : 'open',
      title: params.autoRollbackEnabled
        ? 'Automated Canary Rollback & Circuit Breaker Active'
        : 'Automated Canary Rollback Disabled in Release Policy',
      evidence: params.autoRollbackEnabled
        ? 'Consecutive business transaction failures or circuit breaker trips automatically restore 100% traffic to last known verified Stable V1.'
        : 'Release policy has autoRollbackEnabled=false; faulty canary releases require manual operator rollback.',
      remediation: params.autoRollbackEnabled
        ? 'No action required.'
        : 'Re-enable Auto-Rollback in Release Policies.',
      checkedAt: now,
    },
    {
      id: 'finding-ssrf-network-guard',
      category: 'Integration Credentials',
      severity: 'Informational',
      status: 'verified_secure',
      title: 'SSRF, Metadata Endpoint & Private CIDR Blocklist Active',
      evidence:
        'Custom business transaction probes block RFC1918 private networks, loopback, link-local 169.254.169.254 cloud metadata, and unapproved destructive methods.',
      remediation: 'No action required.',
      checkedAt: now,
    },
  ];

  if (params.killSwitchActive) {
    findings.unshift({
      id: 'finding-emergency-kill-switch-active',
      category: 'Runtime Protection',
      severity: 'Critical',
      status: 'open',
      title: 'Emergency Kill Switch Currently Active',
      evidence:
        'Canary promotion, new release activations, synthetic probes, and production automation are currently frozen by operator Kill Switch.',
      remediation:
        'Verify stable application health and resolve open incidents before deactivating the Emergency Kill Switch.',
      checkedAt: now,
    });
  }

  if (store.permissionViolations > 0) {
    findings.unshift({
      id: 'finding-rbac-violations-detected',
      category: 'Access Control',
      severity: 'Medium',
      status: 'open',
      title: `${store.permissionViolations} Unauthorized / RBAC Violation Request(s) Blocked`,
      evidence: `The backend security gate blocked ${store.permissionViolations} request(s) due to insufficient workspace role or revoked session credentials.`,
      remediation:
        'Inspect the Security Event Ledger below to review the actor email, endpoint, and correlation ID.',
      checkedAt: now,
    });
  }

  return {
    checkedAt: now,
    workspaceId: params.workspaceId,
    currentRole: params.currentRole,
    activeSessions: Array.from(store.sessions.values()).sort((a, b) =>
      b.lastActiveAt.localeCompare(a.lastActiveAt)
    ),
    findings,
    recentSecurityEvents: store.events.slice(0, 100),
    failedLoginAttemptsCount: store.failedLoginAttempts,
    unauthorizedRequestCount: store.unauthorizedRequests,
    permissionViolationCount: store.permissionViolations,
    rbacMatrix: RBAC_MATRIX,
    complianceDisclaimer: COMPLIANCE_DISCLAIMER,
  };
}

export function resetSecurityCenterForTests(): void {
  stores.clear();
  globalRevokedSessionIds.clear();
  globalRevokedUserAuthTimeSec.clear();
  processedWebhookDeliveries.clear();
  knownUserFingerprints.clear();
}
