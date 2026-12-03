import type {
  AppVersion,
  ApprovalPolicyConfig,
  AuditLogRecord,
  AwsDeploymentControlState,
  AwsEnvironmentReport,
  CandidateFaultMode,
  CheckoutExecutionResponse,
  DeploymentGateReport,
  GitHubBranchSummary,
  GitHubCommitSummary,
  GitHubConnectionStatus,
  GitHubReleaseSummary,
  GitHubRepoSummary,
  GitHubWorkflowRunSummary,
  GuidedDrillResponse,
  IncidentDiagnosis,
  IncidentInvestigationStatus,
  IncidentRecord,
  IncidentSeverity,
  IntegrationsReport,
  OrderRecord,
  ProductionApprovalRequest,
  ProjectEnvironment,
  ReleasePolicy,
  RequestMetricRecord,
  RequestSource,
  ResilienceExperimentRun,
  ResilienceScenarioId,
  SecurityCommandCenterSnapshot,
  ServerAuthIdentity,
  SloConfig,
  StructuredLogItem,
  SystemState,
  TransactionJourneyConfig,
  TransactionJourneyExecutionResult,
  WorkspaceRole,
} from '../types';
import { getClientAuth } from './identity';

let activeWorkspaceIdHeader: string | null = null;
let activeProjectIdHeader: string | null = null;
export function apiUrl(path: string): string {
  if (!path.startsWith('/api/') || path.includes('\\')) throw new Error('Invalid API path');
  const base = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!base) return path;
  const url = new URL(base);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('API requires HTTPS');
  return url.origin + path;
}

function fetchApi(path: string, init: RequestInit) {
  return fetch(apiUrl(path), { ...init, redirect: 'error', cache: 'no-store' });
}

export function setApiWorkspaceContext(
  workspaceId: string | null,
  projectId: string | null,
  role?: WorkspaceRole | null
): void {
  activeWorkspaceIdHeader = workspaceId;
  activeProjectIdHeader = projectId;

}

export class ApiAuthError extends Error {
  public readonly status: number;
  public readonly code?: string;
  constructor(message: string, status = 401, code?: string) {
    super(message);
    this.name = 'ApiAuthError';
    this.status = status;
    this.code = code;
  }
}

export const ApiError = ApiAuthError;
export type ApiError = ApiAuthError;

export async function getAuthHeaders(extraHeaders?: HeadersInit): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders as Record<string, string> | undefined),
  };

  const currentUser = getClientAuth().currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  }

  if (activeWorkspaceIdHeader) {
    headers['X-Workspace-Id'] = activeWorkspaceIdHeader;
  }
  if (activeProjectIdHeader) {
    headers['X-Project-Id'] = activeProjectIdHeader;
  }


  return headers;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = await getAuthHeaders(options?.headers);
  const response = await fetchApi(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMessage = `Request failed with HTTP ${response.status}`;
    let errorCode: string | undefined;
    try {
      const data = (await response.json()) as { error?: string; code?: string };
      if (data?.error) {
        errorMessage = data.error;
      }
      if (data?.code) {
        errorCode = data.code;
      }
    } catch {
      // Ignore parse failures
    }
    if (response.status === 401 || response.status === 403) {
      throw new ApiAuthError(errorMessage, response.status, errorCode);
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as T;
}

function withSelfState(s: SystemState): SystemState & { state: SystemState } {
  return { ...s, state: s };
}

export interface SideBySideComparisonResponse {
  v1Health: RequestMetricRecord;
  v2Health: RequestMetricRecord;
  v1Checkout: CheckoutExecutionResponse;
  v2Checkout: CheckoutExecutionResponse;
  state: SystemState;
}

export interface ExperimentReport {
  methodology: string;
  arms: {protectedRelease:boolean; startedAt:string; total:number; succeeded:number; failed:number; candidateExposure:number;
    phase:string; detectedAt:string|null; rolledBackAt:string|null; recoveredAt:string|null; recoveryChecks:number;
    requests:{id:string; version:string; success:boolean; timestamp:string}[]}[];
}

export const api = {
  experiment: () => requestJson<ExperimentReport>('/api/experiments/compare', {method:'POST'}),
  verifyServerSession: () =>
    requestJson<{
      authenticated: boolean;
      identity: ServerAuthIdentity;
      workspaceId: string;
      projectId: string | null;
      workspaceRole: WorkspaceRole;
      verifiedAt: string;
    }>('/api/auth/session'),

  getServerIdentity: async () => {
    const res = await requestJson<{
      authenticated: boolean;
      identity: ServerAuthIdentity;
      workspaceId: string;
      projectId: string | null;
      workspaceRole: WorkspaceRole;
      verifiedAt: string;
    }>('/api/auth/session');
    return res.identity;
  },

  getState: async () => withSelfState(await requestJson<SystemState>('/api/state')),

  getIntegrationsStatus: () =>
    requestJson<IntegrationsReport>('/api/integrations/status'),

  getIntegrations: () =>
    requestJson<IntegrationsReport>('/api/integrations/status'),

  probeGemini: () =>
    requestJson<{
      ok: boolean;
      model: string;
      checkedAt: string;
      message: string;
    }>('/api/integrations/gemini/probe', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  verifyGeminiIntegration: () =>
    requestJson<{
      ok: boolean;
      model: string;
      checkedAt: string;
      message: string;
    }>('/api/integrations/gemini/probe', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  deployCandidate: async (
    faultMode?: CandidateFaultMode,
    options?: {
      environment?: ProjectEnvironment;
      approvalId?: string;
      enforceApprovalGate?: boolean;
    }
  ) =>
    withSelfState(
      await requestJson<SystemState>('/api/release/deploy-candidate', {
        method: 'POST',
        body: JSON.stringify({
          faultMode,
          ...options,
        }),
      })
    ),

  promoteCandidateStage: () =>
    requestJson<{
      promotedToPercent: number;
      state: SystemState;
    }>('/api/release/promote-stage', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  runSyntheticCanaryTick: () =>
    requestJson<{
      executed: boolean;
      result: CheckoutExecutionResponse | null;
      state: SystemState;
    }>('/api/release/synthetic-tick', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  runSyntheticTick: () =>
    requestJson<{
      executed: boolean;
      result: CheckoutExecutionResponse | null;
      state: SystemState;
    }>('/api/release/synthetic-tick', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  updateTraffic: async (candidatePercent: number) =>
    withSelfState(
      await requestJson<SystemState>('/api/release/traffic', {
        method: 'POST',
        body: JSON.stringify({ candidatePercent }),
      })
    ),

  setFaultMode: async (faultMode: CandidateFaultMode) =>
    withSelfState(
      await requestJson<SystemState>('/api/release/fault-mode', {
        method: 'POST',
        body: JSON.stringify({ faultMode }),
      })
    ),

  updatePolicy: async (patch: Partial<ReleasePolicy>) =>
    withSelfState(
      await requestJson<SystemState>('/api/release/policy', {
        method: 'POST',
        body: JSON.stringify(patch),
      })
    ),

  manualRollback: async (reason?: string, idempotencyKey?: string) =>
    withSelfState(
      await requestJson<SystemState>('/api/release/rollback', {
        method: 'POST',
        body: JSON.stringify({ reason, idempotencyKey }),
      })
    ),

  verifyRecovery: () =>
    requestJson<{
      executed: RequestMetricRecord[];
      recoveryCompleted: boolean;
      state: SystemState;
    }>('/api/release/verify-recovery', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  resetSession: async () =>
    withSelfState(
      await requestJson<SystemState>('/api/release/reset', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    ),

  runHealthCheck: async (
    version: AppVersion | 'both',
    source: RequestSource = 'transaction_lab'
  ) => {
    if (version === 'both') {
      const r1 = await requestJson<{ metric: RequestMetricRecord; state: SystemState }>(
        '/api/test/health',
        {
          method: 'POST',
          body: JSON.stringify({ version: 'v1', source }),
        }
      );
      const r2 = await requestJson<{ metric: RequestMetricRecord; state: SystemState }>(
        '/api/test/health',
        {
          method: 'POST',
          body: JSON.stringify({ version: 'v2', source }),
        }
      );
      return {
        metric: r2.metric,
        metrics: [r1.metric, r2.metric],
        checks: [r1.metric, r2.metric],
        state: r2.state,
      };
    }
    const res = await requestJson<{ metric: RequestMetricRecord; state: SystemState }>(
      '/api/test/health',
      {
        method: 'POST',
        body: JSON.stringify({ version, source }),
      }
    );
    return {
      metric: res.metric,
      metrics: [res.metric],
      checks: [res.metric],
      state: res.state,
    };
  },

  runComparison: (productId?: string) =>
    requestJson<SideBySideComparisonResponse>('/api/test/compare', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    }),

  runSideBySideCompare: (productId?: string) =>
    requestJson<SideBySideComparisonResponse>('/api/test/compare', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    }),

  runBatchTraffic: (count: number) =>
    requestJson<{
      executed: RequestMetricRecord[];
      autoRollbackTriggered: boolean;
      triggeredIncidentId: string | null;
      state: SystemState;
    }>('/api/test/batch', {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),

  runGuidedDrill: () =>
    requestJson<GuidedDrillResponse>('/api/test/guided-drill', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  executeCheckout: (payload: {
    items?: { productId: string; quantity: number }[];
    customerName?: string;
    customerEmail?: string;
    targetVersion?: 'auto' | AppVersion;
    source: RequestSource;
    idempotencyKey?: string;
  }) =>
    requestJson<CheckoutExecutionResponse>('/api/checkout', {
      method: 'POST',
      headers: payload.idempotencyKey
        ? { 'Idempotency-Key': payload.idempotencyKey }
        : undefined,
      body: JSON.stringify(payload),
    }),

  runLabCheckout: (payload: {
    targetVersion?: 'auto' | AppVersion;
    items?: { productId: string; quantity: number }[];
    productId?: string;
    customerName?: string;
    customerEmail?: string;
  }) =>
    requestJson<CheckoutExecutionResponse>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({
        targetVersion: payload.targetVersion ?? 'auto',
        items:
          payload.items ??
          (payload.productId ? [{ productId: payload.productId, quantity: 1 }] : undefined),
        customerName: payload.customerName,
        customerEmail: payload.customerEmail,
        source: 'transaction_lab',
      }),
    }),

  submitShieldMartOrder: (payload: {
    customerName?: string;
    customerEmail?: string;
    items: { productId: string; quantity: number }[];
    targetVersion?: 'auto' | AppVersion;
    idempotencyKey?: string;
  }) =>
    requestJson<CheckoutExecutionResponse>('/api/checkout', {
      method: 'POST',
      headers: payload.idempotencyKey
        ? { 'Idempotency-Key': payload.idempotencyKey }
        : undefined,
      body: JSON.stringify({
        ...payload,
        targetVersion: payload.targetVersion ?? 'auto',
        source: 'shieldmart',
      }),
    }),

  verifyOrder: (orderId: string) =>
    requestJson<{
      found: boolean;
      verified: boolean;
      order: OrderRecord | null;
      checkedAt: string;
      message: string;
    }>(`/api/orders/verify/${encodeURIComponent(orderId.trim())}`),

  verifyShieldMartOrder: (orderId: string) =>
    requestJson<{
      found: boolean;
      verified: boolean;
      order: OrderRecord | null;
      checkedAt: string;
      message: string;
    }>(`/api/orders/verify/${encodeURIComponent(orderId.trim())}`),

  diagnoseIncident: (incidentId: string) =>
    requestJson<{
      incident: IncidentRecord;
      diagnosis: IncidentDiagnosis;
      state: SystemState;
    }>(`/api/incidents/${encodeURIComponent(incidentId)}/diagnose`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getIncidentMarkdownReport: async (incidentId: string): Promise<string> => {
    const headers = await getAuthHeaders();
    const response = await fetchApi(
      `/api/incidents/${encodeURIComponent(incidentId)}/report.md`,
      { headers }
    );
    if (!response.ok) {
      throw new Error(`Failed to export incident report (HTTP ${response.status}).`);
    }
    return response.text();
  },

  downloadIncidentReport: async (incidentId: string, format: 'md' | 'json') => {
    const headers = await getAuthHeaders();
    const ext = format === 'json' ? 'json' : 'md';
    const response = await fetchApi(
      `/api/incidents/${encodeURIComponent(incidentId)}/report.${ext}`,
      { headers }
    );
    if (!response.ok) {
      throw new Error(`Failed to export incident report (HTTP ${response.status}).`);
    }
    const text = await response.text();
    const blob = new Blob([text], {
      type: format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deployshield-${incidentId}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  deleteProjectEngine: (workspaceId: string, projectId: string) =>
    requestJson<{ ok: boolean; removed: boolean }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/engine`,
      { method: 'DELETE' }
    ),

  clearProjectEngine: (workspaceId: string, projectId: string) =>
    requestJson<{ ok: boolean; removed: boolean }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/engine`,
      { method: 'DELETE' }
    ),

  deleteWorkspaceEngines: (workspaceId: string) =>
    requestJson<{ ok: boolean; removedCount: number }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/engines`,
      { method: 'DELETE' }
    ),

  // --- V1.2 GitHub Integration APIs ---
  getGitHubStatus: () => requestJson<GitHubConnectionStatus>('/api/github/status'),

  getGitHubOAuthUrl: (redirectUri?: string) =>
    requestJson<{ url: string; state: string }>(
      `/api/github/oauth/url${redirectUri ? `?redirectUri=${encodeURIComponent(redirectUri)}` : ''}`
    ),

  connectGitHubToken: (token: string, webhookSecret?: string) =>
    requestJson<GitHubConnectionStatus>('/api/github/connect-token', {
      method: 'POST',
      body: JSON.stringify({ token, webhookSecret }),
    }),

  configureGitHubWebhookSecret: (webhookSecret: string) =>
    requestJson<GitHubConnectionStatus>('/api/github/webhook-secret', {
      method: 'POST',
      body: JSON.stringify({ webhookSecret }),
    }),

  disconnectGitHub: () =>
    requestJson<GitHubConnectionStatus>('/api/github/disconnect', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getGitHubRepos: (query?: string) =>
    requestJson<{ status: GitHubConnectionStatus; repos: GitHubRepoSummary[] }>(
      `/api/github/repos${query ? `?q=${encodeURIComponent(query)}` : ''}`
    ),

  listGitHubRepos: async (query?: string) => {
    const res = await requestJson<{
      status: GitHubConnectionStatus;
      repos: GitHubRepoSummary[];
    }>(`/api/github/repos${query ? `?q=${encodeURIComponent(query)}` : ''}`);
    return res.repos;
  },

  getGitHubRepoDetails: (owner: string, repo: string, branch?: string) =>
    requestJson<{
      status: GitHubConnectionStatus;
      repository: GitHubRepoSummary;
      branches: GitHubBranchSummary[];
      commits: GitHubCommitSummary[];
      releases: GitHubReleaseSummary[];
      workflowRuns: GitHubWorkflowRunSummary[];
      detailError?: string | null;
    }>(
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/details${
        branch ? `?branch=${encodeURIComponent(branch)}` : ''
      }`
    ),

  // --- V1.2 Custom Business Transaction Builder APIs ---
  getTransactionJourneys: () =>
    requestJson<{
      journeys: TransactionJourneyConfig[];
      templates: TransactionJourneyConfig[];
    }>('/api/transactions/journeys'),

  validateExternalUrl: async (url: string) => {
    const res = await requestJson<{
      valid: boolean;
      normalizedUrl?: string;
      resolvedIp?: string;
      reason?: string;
    }>('/api/transactions/validate-url', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
    return { ...res, allowed: res.valid };
  },

  validateTargetUrl: async (url: string) => {
    const res = await requestJson<{
      valid: boolean;
      normalizedUrl?: string;
      resolvedIp?: string;
      reason?: string;
    }>('/api/transactions/validate-url', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
    return { ...res, allowed: res.valid };
  },

  saveTransactionJourney: (
    journey: Omit<
      TransactionJourneyConfig,
      'updatedAt' | 'isolatedTestEnvironmentConfirmed' | 'isolatedTestEnvironmentApproved'
    > & {
      id?: string;
      isolatedTestEnvironmentConfirmed?: boolean;
      isolatedTestEnvironmentApproved?: boolean;
    }
  ) =>
    requestJson<{ journey: TransactionJourneyConfig; state: SystemState }>(
      '/api/transactions/journeys',
      {
        method: 'POST',
        body: JSON.stringify(journey),
      }
    ),

  deleteTransactionJourney: (journeyId: string) =>
    requestJson<SystemState>(
      `/api/transactions/journeys/${encodeURIComponent(journeyId)}`,
      { method: 'DELETE' }
    ),

  executeTransactionJourney: async (
    journeyIdOrPayload:
      | string
      | { journeyId: string; targetVersion?: 'auto' | AppVersion },
    targetVersionArg: 'auto' | AppVersion = 'auto'
  ) => {
    const journeyId =
      typeof journeyIdOrPayload === 'string'
        ? journeyIdOrPayload
        : journeyIdOrPayload.journeyId;
    const targetVersion =
      typeof journeyIdOrPayload === 'string'
        ? targetVersionArg
        : (journeyIdOrPayload.targetVersion ?? 'auto');
    const res = await requestJson<{
      result: TransactionJourneyExecutionResult;
      state: SystemState;
    }>(`/api/transactions/journeys/${encodeURIComponent(journeyId)}/execute`, {
      method: 'POST',
      body: JSON.stringify({ targetVersion }),
    });
    return {
      ...res,
      execution: res.result,
    };
  },

  // --- V1.2 AWS Integration Centre & Resource Explorer APIs ---
  getAwsEnvironment: () => requestJson<AwsEnvironmentReport>('/api/aws/environment'),
  getAwsExplorer: () => requestJson<AwsEnvironmentReport>('/api/aws/environment'),

  updateAwsTargets: (targets: {
    ecsClusterArn?: string;
    clusterArn?: string;
    ecsServiceName?: string;
    serviceArn?: string;
    albListenerArn?: string;
    stableTargetGroupArn?: string;
    candidateTargetGroupArn?: string;
  }) =>
    requestJson<AwsDeploymentControlState>('/api/aws/targets', {
      method: 'POST',
      body: JSON.stringify(targets),
    }),

  approveAwsAutomation: (approved: boolean) =>
    requestJson<AwsDeploymentControlState & { deploymentControl: AwsDeploymentControlState }>(
      '/api/aws/approve',
      {
        method: 'POST',
        body: JSON.stringify({ approved }),
      }
    ),

  setAwsApproval: (payload: {
    approved: boolean;
    clusterArn?: string;
    serviceArn?: string;
    stableTargetGroupArn?: string;
    candidateTargetGroupArn?: string;
  }) =>
    requestJson<{ deploymentControl: AwsDeploymentControlState }>('/api/aws/approve', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeAwsTrafficShift: (
    candidateWeight: number,
    actionType: 'weight_shift' | 'emergency_rollback'
  ) =>
    requestJson<{
      control: AwsDeploymentControlState;
      adapter: AwsDeploymentControlState;
      state: SystemState;
    }>('/api/aws/shift-traffic', {
      method: 'POST',
      body: JSON.stringify({ candidateWeight, actionType }),
    }),

  shiftAwsTraffic: (candidatePercent: number) =>
    requestJson<{
      control: AwsDeploymentControlState;
      adapter: AwsDeploymentControlState;
      state: SystemState;
    }>('/api/aws/shift-traffic', {
      method: 'POST',
      body: JSON.stringify({
        candidateWeight: candidatePercent,
        actionType: candidatePercent === 0 ? 'emergency_rollback' : 'weight_shift',
      }),
    }),

  // --- V1.2 Centralized Log Explorer API ---
  queryLogs: (params?: {
    level?: 'all' | 'info' | 'warn' | 'error';
    search?: string;
    correlationId?: string;
    sinceIso?: string;
    since?: string;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.level) q.set('level', params.level);
    if (params?.search) q.set('search', params.search);
    if (params?.correlationId) q.set('correlationId', params.correlationId);
    if (params?.sinceIso || params?.since) {
      q.set('sinceIso', (params.sinceIso ?? params.since) as string);
    }
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return requestJson<{ logs: StructuredLogItem[] }>(`/api/logs${qs ? `?${qs}` : ''}`);
  },

  getLogs: (params?: {
    level?: 'all' | 'info' | 'warn' | 'error';
    search?: string;
    correlationId?: string;
    since?: string;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.level) q.set('level', params.level);
    if (params?.search) q.set('search', params.search);
    if (params?.correlationId) q.set('correlationId', params.correlationId);
    if (params?.since) q.set('sinceIso', params.since);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return requestJson<{ logs: StructuredLogItem[] }>(`/api/logs${qs ? `?${qs}` : ''}`);
  },

  // ==========================================================================
  // V1.3 ADVANCED SECURITY & ENTERPRISE RELIABILITY CLIENT APIs
  // ==========================================================================
  getSecurityCommandCenter: () =>
    requestJson<SecurityCommandCenterSnapshot>('/api/security/command-center'),

  revokeSession: (sessionId: string, reason?: string) =>
    requestJson<{ ok: boolean; sessionId: string }>(
      `/api/security/sessions/${encodeURIComponent(sessionId)}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  revokeAllUserSessions: (targetUid?: string, reason?: string) =>
    requestJson<{ ok: boolean; revokedCount: number }>(
      '/api/security/sessions/revoke-all',
      {
        method: 'POST',
        body: JSON.stringify({ targetUid, reason }),
      }
    ),

  exportServerAuditEvidenceJson: () =>
    requestJson<{
      exportedAt: string;
      workspaceId: string;
      disclaimer: string;
      recordCount: number;
      records: AuditLogRecord[];
    }>('/api/security/audit-export?format=json'),

  exportServerAuditEvidenceCsv: async (): Promise<string> => {
    const headers = await getAuthHeaders();
    const res = await fetchApi('/api/security/audit-export?format=csv', { headers });
    if (!res.ok) {
      throw new Error(`Failed to export compliance evidence CSV (HTTP ${res.status})`);
    }
    return res.text();
  },

  evaluateDeploymentGate: (environment: ProjectEnvironment = 'development') =>
    requestJson<DeploymentGateReport>(
      `/api/release/gate?environment=${encodeURIComponent(environment)}`
    ),

  requestReleaseApproval: (payload: {
    projectId?: string;
    projectName?: string;
    environment: ProjectEnvironment;
    candidateVersion?: string;
  }) =>
    requestJson<{ approval: ProductionApprovalRequest; state: SystemState }>(
      '/api/release/approvals/request',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  reviewReleaseApproval: (
    approvalId: string,
    payload: {
      decision: 'approved' | 'rejected';
      comments?: string;
      allowAdminSelfApprovalInSingleOwnerWorkspace?: boolean;
    }
  ) =>
    requestJson<{ approval: ProductionApprovalRequest; state: SystemState }>(
      `/api/release/approvals/${encodeURIComponent(approvalId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateApprovalPolicy: (patch: Partial<ApprovalPolicyConfig>) =>
    requestJson<SystemState>('/api/release/approvals/policy', {
      method: 'POST',
      body: JSON.stringify(patch),
    }),

  setEmergencyKillSwitch: (payload: {
    active: boolean;
    reason: string;
    reauthConfirmed?: boolean;
  }) =>
    requestJson<SystemState>('/api/release/kill-switch', {
      method: 'POST',
      headers: payload.reauthConfirmed ? { 'X-Reauth-Confirmed': 'true' } : undefined,
      body: JSON.stringify(payload),
    }),

  resetCircuitBreaker: () =>
    requestJson<SystemState>('/api/release/circuit-breaker/reset', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  updateSloConfig: (patch: Partial<SloConfig>) =>
    requestJson<SystemState>('/api/slo/config', {
      method: 'POST',
      body: JSON.stringify(patch),
    }),

  runResilienceExperiment: (payload: {
    scenario: ResilienceScenarioId;
    environment?: ProjectEnvironment;
  }) =>
    requestJson<{ experiment: ResilienceExperimentRun; state: SystemState }>(
      '/api/resilience/run',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateIncidentEscalation: (
    incidentId: string,
    payload: {
      severity?: IncidentSeverity;
      assigneeEmail?: string | null;
      acknowledge?: boolean;
      investigationStatus?: IncidentInvestigationStatus;
      postIncidentReviewNotes?: string;
    }
  ) =>
    requestJson<{ incident: IncidentRecord; state: SystemState }>(
      `/api/incidents/${encodeURIComponent(incidentId)}/escalation`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  exportDrConfig: () =>
    requestJson<{
      exportedAt: string;
      schemaVersion: string;
      lastKnownVerifiedStableVersion: string;
      policy: ReleasePolicy;
      sloConfig: SloConfig;
      approvalPolicy: ApprovalPolicyConfig;
      transactionJourneys: TransactionJourneyConfig[];
    }>('/api/dr/export-config'),

  restoreDrConfig: (payload: Record<string, unknown>) =>
    requestJson<SystemState>('/api/dr/restore-config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  simulateInterruptedReleaseRestart: () =>
    requestJson<SystemState>('/api/dr/simulate-restart', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  reconcileInterruptedRelease: (action: 'rollback_to_stable' | 'resume_canary') =>
    requestJson<SystemState>('/api/dr/reconcile', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  clearWorkspaceEngines: (workspaceId: string) =>
    requestJson<SystemState>(`/api/workspaces/${encodeURIComponent(workspaceId)}/engines`, {
      method: 'DELETE',
    }),
};
