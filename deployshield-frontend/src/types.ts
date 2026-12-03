export type AppVersion = 'v1' | 'v2';

export type EnginePhase =
  | 'stable_only'
  | 'canary_active'
  | 'verifying_recovery'
  | 'recovered'
  | 'incident_escalated';

export type CandidateFaultMode =
  | 'missing_order'
  | 'payment_error'
  | 'order_mismatch'
  | 'healthy';

export type RequestSource =
  | 'shieldmart'
  | 'transaction_lab'
  | 'control_check'
  | 'recovery_probe'
  | 'synthetic_canary'
  | 'custom_journey'
  | 'resilience_lab';

export type EndpointKind = 'health' | 'checkout' | 'custom_transaction';

// --- SaaS Platform Domain Types (V1.1 - V1.3) ---
export type WorkspaceRole =
  | 'owner'
  | 'admin'
  | 'developer'
  | 'security_auditor'
  | 'viewer';

export type WorkspaceType = 'personal' | 'team';

export type ProjectEnvironment = 'development' | 'staging' | 'production';

export type AppFramework =
  | 'node-express'
  | 'nextjs'
  | 'python-fastapi'
  | 'go-fiber'
  | 'java-spring'
  | 'container-generic';

export type ThemePreference = 'light' | 'dark' | 'system';

export type PublicPageId =
  | 'evaluate'
  | 'not-found'
  | 'home'
  | 'features'
  | 'how-it-works'
  | 'architecture'
  | 'docs'
  | 'api-reference'
  | 'github-guide'
  | 'aws-setup'
  | 'about'
  | 'contact'
  | 'status'
  | 'changelog'
  | 'privacy'
  | 'terms'
  | 'acceptable-use'
  | 'data-preferences'
  | 'login'
  | 'register'
  | 'forgot-password';

export type AppPageId =
  | 'overview'
  | 'projects'
  | 'repository-explorer'
  | 'releases'
  | 'approvals'
  | 'transaction-builder'
  | 'lab'
  | 'resilience-lab'
  | 'traffic'
  | 'log-explorer'
  | 'slo-management'
  | 'incidents'
  | 'ai-diagnosis'
  | 'business-impact'
  | 'security-center'
  | 'policies'
  | 'architecture-explorer'
  | 'aws-explorer'
  | 'integrations'
  | 'notifications'
  | 'audit-logs'
  | 'team'
  | 'workspace-settings'
  | 'account-settings'
  | 'shieldmart'
  | 'pipeline-builder'
  | 'api-testing'
  | 'dependency-health'
  | 'release-comparison';

export interface UserProfileRecord {
  termsVersion?: string;
  uid: string;
  fullName: string;
  photoUrl?: string;
  roleTitle?: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  themePreference: ThemePreference;
  activeWorkspaceId?: string;
  notifyDeployments: boolean;
  notifyRollbacks: boolean;
  notifyIncidents: boolean;
  notifyInvitations: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserPrivateRecord {
  uid: string;
  email: string;
  lastLoginAt: string;
  sessionDevice: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  type: WorkspaceType;
  ownerId: string;
  description?: string;
  defaultEnvironment: ProjectEnvironment;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMemberRecord {
  uid: string;
  workspaceId: string;
  displayName: string;
  email: string;
  role: WorkspaceRole;
  invitedBy: string;
  invitationId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMembershipRecord {
  id: string;
  uid: string;
  workspaceId: string;
  workspaceName: string;
  workspaceType: WorkspaceType;
  role: WorkspaceRole;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceInvitationRecord {
  id: string;
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: Exclude<WorkspaceRole, 'owner'>;
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  invitedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRecord {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description?: string;
  framework?: AppFramework | string;
  githubRepoFullName?: string;
  githubBranch?: string;
  githubLastCommitSha?: string;
  environment: ProjectEnvironment;
  stableVersion: string;
  candidateVersion: string;
  targetUrl?: string;
  candidateUrl?: string;
  healthCheckPath?: string;
  transactionTemplateId?: TransactionJourneyTemplateId;
  authorizedTarget: boolean;
  status: 'active' | 'archived';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'deployment_started'
  | 'deployment_promoted'
  | 'transaction_failed'
  | 'auto_rollback'
  | 'recovery_verified'
  | 'incident_escalated'
  | 'team_invitation'
  | 'integration_failure'
  | 'security_alert'
  | 'approval_requested';

export interface NotificationRecord {
  id: string;
  workspaceId: string;
  projectId?: string;
  type: NotificationType;
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  read: boolean;
  actorUid: string;
  createdAt: string;
  updatedAt: string;
}

export type AuditAction =
  | 'login'
  | 'project_created'
  | 'project_updated'
  | 'project_archived'
  | 'project_deleted'
  | 'policy_changed'
  | 'release_initiated'
  | 'stage_promoted'
  | 'manual_rollback'
  | 'auto_rollback'
  | 'recovery_verified'
  | 'incident_escalated'
  | 'transaction_journey_saved'
  | 'workspace_created'
  | 'workspace_updated'
  | 'member_invited'
  | 'member_updated'
  | 'member_removed'
  | 'integration_updated'
  | 'release_approved'
  | 'release_rejected'
  | 'deployment_gate_blocked'
  | 'kill_switch_activated'
  | 'kill_switch_deactivated'
  | 'circuit_breaker_tripped'
  | 'slo_updated'
  | 'resilience_experiment_run'
  | 'session_revoked'
  | 'config_restored';

export type AuditOutcome = 'success' | 'blocked' | 'failed';

export interface AuditLogRecord {
  id: string;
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
  createdAt: string;
}

export type IntegrationProviderId =
  | 'aws'
  | 'github'
  | 'gemini'
  | 'docker'
  | 'cloudwatch'
  | 'grafana'
  | 'prometheus'
  | 'dynamodb';

export interface IntegrationConfigRecord {
  id: string;
  workspaceId: string;
  provider: IntegrationProviderId;
  enabled: boolean;
  region?: string;
  endpoint?: string;
  repository?: string;
  notes?: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerAuthIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
  authTime: number;
  exp: number;
  identityProvider: string;
  sessionId?: string;
}

// --- V1.2 Custom Business Transaction Builder Types ---
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type TransactionAssertionOperator =
  | 'exists'
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte';

export type AssertionOperator = TransactionAssertionOperator;

export interface TransactionAssertion {
  id: string;
  label?: string;
  fieldPath: string;
  operator: TransactionAssertionOperator;
  expectedValue?: string | number | boolean;
  critical: boolean;
}

export interface TransactionStepConfig {
  id: string;
  name: string;
  method: HttpMethod;
  path: string;
  pathOrUrl?: string;
  headers: Record<string, string>;
  bodyJson: string;
  expectedStatus: number;
  maxLatencyMs: number;
  allowDeleteInIsolatedEnv?: boolean;
  allowDeleteMethod?: boolean;
  assertions: TransactionAssertion[];
}

export type TransactionStepDefinition = TransactionStepConfig;

export type TransactionJourneyTemplateId =
  | 'ecommerce_checkout'
  | 'user_login'
  | 'appointment_booking'
  | 'order_creation'
  | 'api_availability'
  | 'db_order_verification';

export type TransactionTemplateId = TransactionJourneyTemplateId;

export interface TransactionJourneyConfig {
  id: string;
  name: string;
  description: string;
  templateId: TransactionJourneyTemplateId;
  targetMode: 'internal_shieldmart' | 'external_authorized';
  stableBaseUrl?: string;
  candidateBaseUrl?: string;
  isolatedTestEnvironmentConfirmed: boolean;
  isolatedTestEnvironmentApproved?: boolean;
  steps: TransactionStepConfig[];
  updatedAt: string;
}

export type CustomTransactionJourney = TransactionJourneyConfig;

export interface TransactionAssertionResult {
  assertionId: string;
  label: string;
  fieldPath: string;
  operator?: TransactionAssertionOperator;
  expectedValue?: string | number | boolean;
  critical: boolean;
  passed: boolean;
  actualValue: unknown;
  reason: string;
  message?: string;
}

export interface TransactionStepExecutionResult {
  stepId: string;
  stepName: string;
  method: HttpMethod;
  resolvedTarget: string;
  url?: string;
  httpStatus: number;
  latencyMs: number;
  statusPassed: boolean;
  latencyPassed: boolean;
  assertions: TransactionAssertionResult[];
  assertionResults?: TransactionAssertionResult[];
  criticalPassed: boolean;
  nonCriticalFailures: number;
  nonCriticalWarnings?: number;
  passed?: boolean;
  error: string | null;
  responsePreview: string;
}

export interface TransactionJourneyExecutionResult {
  runId: string;
  journeyId: string;
  journeyName: string;
  version: AppVersion;
  timestamp: string;
  executedAt?: string;
  overallPassed: boolean;
  passed?: boolean;
  failureReason?: string | null;
  criticalFailureCount?: number;
  nonCriticalWarningCount?: number;
  totalLatencyMs: number;
  steps: TransactionStepExecutionResult[];
  stepResults?: TransactionStepExecutionResult[];
  triggeredRollback: boolean;
  autoRollbackTriggered?: boolean;
  escalatedIncident: boolean;
  incidentId: string | null;
  triggeredIncidentId?: string | null;
}

// --- V1.2 Release Risk Assessment Types ---
export interface ReleaseRiskFactor {
  id: string;
  label: string;
  category:
    | 'history'
    | 'ci_cd'
    | 'health_checks'
    | 'business_transactions'
    | 'incidents'
    | 'change_scope';
  weight: number;
  scoreContribution: number;
  impactScore: number;
  maxScore: number;
  status: 'clear' | 'warning' | 'critical';
  evidence: string;
  explanation: string;
}

export interface ReleaseRiskAssessment {
  score: number;
  level: 'low' | 'moderate' | 'elevated' | 'high';
  calculatedAt: string;
  disclaimer: string;
  deterministicRecommendation: string;
  recommendation: string;
  factors: ReleaseRiskFactor[];
}

// --- V1.2 Advanced Observability Summary ---
export interface ObservabilitySummary {
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  p99LatencyMs: number | null;
  overallErrorRatePercent: number;
  errorRatePercent: number;
  throughputPerMin: number;
  throughputPerMinute: number;
  businessTransactionSuccessRatePercent: number;
  avgDetectionTimeSec: number | null;
  avgDetectionTimeSeconds: number | null;
  avgRecoveryTimeSec: number | null;
  avgRecoveryTimeSeconds: number | null;
  deploymentSuccessRatePercent: number | null;
  incidentFrequencyPerHour: number;
  customJourneysExecuted: number;
  customJourneysPassed: number;
  customJourneysFailed: number;
}

// --- V1.2 GitHub Integration Types ---
export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  htmlUrl: string;
  updatedAt: string;
  language: string | null;
}

export interface GitHubBranchSummary {
  name: string;
  commitSha: string;
  protected: boolean;
}
export type GitHubBranchItem = GitHubBranchSummary;

export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  authorLogin: string | null;
  committedAt: string;
  htmlUrl: string;
}
export type GitHubCommitItem = GitHubCommitSummary;

export interface GitHubReleaseSummary {
  id: number;
  tagName: string;
  name: string;
  draft: boolean;
  prerelease: boolean;
  publishedAt: string | null;
  authorLogin: string | null;
  htmlUrl: string;
}
export type GitHubReleaseItem = GitHubReleaseSummary;

export interface GitHubWorkflowRunSummary {
  id: number;
  name: string;
  headBranch: string;
  headSha: string;
  status: string;
  conclusion: string | null;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
}
export type GitHubWorkflowRunItem = GitHubWorkflowRunSummary;

export interface GitHubWebhookDeliveryRecord {
  id: string;
  event: string;
  deliveryId: string;
  repository: string;
  ref: string | null;
  commitSha: string | null;
  sender: string | null;
  signatureVerified: boolean;
  receivedAt: string;
  summary: string;
}

export interface GitHubConnectionStatus {
  connected: boolean;
  authMethod: 'oauth' | 'pat' | 'env_token' | 'none';
  oauthClientConfigured: boolean;
  webhookSecretConfigured: boolean;
  login: string | null;
  username?: string | null;
  name: string | null;
  avatarUrl: string | null;
  scopes: string[];
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  error: string | null;
  recentWebhooks: GitHubWebhookDeliveryRecord[];
}

// --- V1.2 AWS Integration Centre Types ---
export interface AwsResourceServiceStatus {
  id: string;
  service:
    | 'ECS'
    | 'Fargate'
    | 'ECR'
    | 'ALB'
    | 'CloudWatch'
    | 'DynamoDB'
    | 'SNS';
  displayName: string;
  status: 'connected' | 'unverified' | 'not_configured';
  region: string;
  resourceIdentifier: string | null;
  identifier: string;
  detail: string;
  verifiedAt: string | null;
}

export interface AwsDeploymentControlState {
  productionAutomationApproved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  ecsClusterArn: string | null;
  clusterArn: string | null;
  ecsServiceName: string | null;
  serviceArn: string | null;
  albListenerArn: string | null;
  stableTargetGroupArn: string | null;
  candidateTargetGroupArn: string | null;
  activeStableWeight: number;
  activeCandidateWeight: number;
  lastAdapterAction: string | null;
  lastActionSummary: string | null;
  lastAdapterActionAt: string | null;
  lastActionAt: string | null;
  scopeNotice: string;
}

export interface AwsEnvironmentReport {
  checkedAt: string;
  credentialsConfigured: boolean;
  region: string;
  callerIdentityArn: string | null;
  callerAccountId: string | null;
  services: AwsResourceServiceStatus[];
  resources: AwsResourceServiceStatus[];
  deploymentControl: AwsDeploymentControlState;
}

export type AwsResourceExplorerSnapshot = AwsEnvironmentReport;

// --- V1.2 Centralized Log Explorer Types ---
export interface StructuredLogItem {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  service: string;
  environment: string;
  event: string;
  message: string;
  correlationId: string;
  workspaceId?: string;
  projectId?: string;
  meta: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

// ============================================================================
// V1.3 ADVANCED SECURITY & ENTERPRISE RELIABILITY TYPES
// ============================================================================

export type SecuritySeverity =
  | 'Critical'
  | 'High'
  | 'Medium'
  | 'Low'
  | 'Informational';

export interface ActiveSessionRecord {
  sessionId: string;
  uid: string;
  email: string;
  workspaceId: string;
  role: WorkspaceRole;
  userAgent: string;
  ipAddress: string;
  authTime: number;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  revoked: boolean;
  revokedAt?: string;
  revokedReason?: string;
  suspiciousLoginDetected: boolean;
}

export interface SecurityEventRecord {
  id: string;
  timestamp: string;
  workspaceId: string;
  category:
    | 'authentication'
    | 'authorization'
    | 'deployment_gate'
    | 'integration_security'
    | 'workspace_access'
    | 'session_security'
    | 'kill_switch'
    | 'webhook_verification';
  severity: SecuritySeverity;
  actorUid: string;
  actorEmail: string;
  title: string;
  detail: string;
  endpoint?: string;
  outcome: AuditOutcome;
  correlationId: string;
}

export interface SecurityFindingRecord {
  id: string;
  category:
    | 'Authentication'
    | 'Access Control'
    | 'Integration Credentials'
    | 'Release Governance'
    | 'Webhook Integrity'
    | 'Runtime Protection';
  severity: SecuritySeverity;
  status: 'open' | 'verified_secure';
  title: string;
  evidence: string;
  remediation: string;
  checkedAt: string;
}

export interface RbacPermissionMatrixRow {
  capability: string;
  category: 'Workspace' | 'Projects' | 'Releases' | 'Security & Compliance';
  owner: boolean;
  admin: boolean;
  developer: boolean;
  security_auditor: boolean;
  viewer: boolean;
}

export interface SecurityCommandCenterSnapshot {
  checkedAt: string;
  workspaceId: string;
  currentRole: WorkspaceRole;
  activeSessions: ActiveSessionRecord[];
  findings: SecurityFindingRecord[];
  recentSecurityEvents: SecurityEventRecord[];
  failedLoginAttemptsCount: number;
  unauthorizedRequestCount: number;
  permissionViolationCount: number;
  rbacMatrix: RbacPermissionMatrixRow[];
  complianceDisclaimer: string;
}

// --- V1.3 Section 4: Deployment Security Gate ---
export type DeploymentGateCheckId =
  | 'user_authorization'
  | 'workspace_membership'
  | 'application_configuration'
  | 'candidate_endpoint_authorization'
  | 'stable_application_availability'
  | 'required_ci_checks'
  | 'business_transaction_definitions'
  | 'release_policy_validity'
  | 'integration_connectivity'
  | 'active_release_and_freeze_check';

export interface DeploymentGateCheckItem {
  id: DeploymentGateCheckId;
  label: string;
  passed: boolean;
  blocking: boolean;
  reason: string;
  evidence: string;
}

export interface DeploymentGateReport {
  evaluatedAt: string;
  workspaceId: string;
  projectId: string | null;
  environment: ProjectEnvironment;
  allowed: boolean;
  blockedReason: string | null;
  checks: DeploymentGateCheckItem[];
}

// --- V1.3 Section 5: Production Approval System ---
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export interface ApprovalPolicyConfig {
  developmentRequiresApproval: boolean;
  stagingRequiresApproval: boolean;
  productionRequiresApproval: boolean; // Always enforced true for production releases
  allowSelfApprovalInStaging: boolean;
}

export interface ProductionApprovalRequest {
  id: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  environment: ProjectEnvironment;
  candidateVersion: string;
  initialCanaryPercent: number;
  requestedByUid: string;
  requestedByEmail: string;
  requestedAt: string;
  status: ApprovalStatus;
  reviewedByUid: string | null;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  reviewComments: string | null;
  gateSnapshotPassed: boolean;
}

// --- V1.3 Section 6: Intelligent Circuit Breaker ---
export type CircuitBreakerStatus = 'closed' | 'open' | 'half_open';

export interface CircuitBreakerState {
  status: CircuitBreakerStatus;
  consecutiveFailures: number;
  failureThreshold: number;
  openedAt: string | null;
  lastStateChangeAt: string;
  cooldownMs: number;
  halfOpenProbesExecuted: number;
  halfOpenProbesPassed: number;
  halfOpenProbesRequired: number;
  boundedRetryLimit: number;
  retriesAttemptedInWindow: number;
  rollbackLoopCount: number;
  maxRollbackLoopsBeforeLock: number;
  loopLocked: boolean;
  lastTripReason: string | null;
}

// --- V1.3 Section 7: Rollback History & State ---
export interface RollbackHistoryEntry {
  id: string;
  timestamp: string;
  idempotencyKey: string;
  triggerType:
    | 'auto_rollback'
    | 'manual_rollback'
    | 'kill_switch'
    | 'circuit_breaker'
    | 'dual_version_escalation';
  actorEmail: string;
  fromCandidatePercent: number;
  toStablePercent: number;
  restoredStableVersion: string;
  stableHealthyVerified: boolean;
  recoveryTransactionsPassed: boolean;
  outcome: 'completed' | 'escalated_dual_failure' | 'blocked_concurrent';
  reason: string;
}

// --- V1.3 Section 8: Emergency Kill Switch ---
export interface EmergencyKillSwitchState {
  active: boolean;
  canaryPromotionStopped: boolean;
  newReleasesFrozen: boolean;
  candidateTrafficDisabled: boolean;
  syntheticTrafficPaused: boolean;
  productionAutomationSuspended: boolean;
  stableVersionHealthyAtActivation: boolean;
  activatedByUid: string | null;
  activatedByEmail: string | null;
  activatedAt: string | null;
  reason: string | null;
  incidentId: string | null;
}

// --- V1.3 Section 9: Disaster Recovery & Resilience ---
export interface DisasterRecoveryState {
  lastSnapshotSavedAt: string | null;
  snapshotVersion: string;
  restartReconciliationStatus:
    | 'clean_startup'
    | 'reconciled_safe'
    | 'held_for_operator_intervention';
  interruptedReleaseHeld: boolean;
  reconciliationMessage: string;
  duplicateEventPreventionCount: number;
  lastConfigExportAt: string | null;
  lastConfigRestoreAt: string | null;
  backupProcedureStatus: 'verified_snapshot_ready' | 'in_memory_only';
}

// --- V1.3 Section 10: Service Level Objectives (SLO Management) ---
export interface SloConfig {
  availabilityTargetPercent: number;
  transactionSuccessTargetPercent: number;
  maxErrorRatePercent: number;
  p95LatencyTargetMs: number;
  measurementWindowMinutes: number;
  minSampleCount: number;
  holdDeploymentsOnExhaustedBudget: boolean;
}

export interface SloEvaluationReport {
  evaluatedAt: string;
  status: 'healthy' | 'warning' | 'breached' | 'insufficient_data';
  sampleCount: number;
  minSamplesRequired: number;
  dataCoveragePercent: number;
  windowMinutes: number;
  actualAvailabilityPercent: number | null;
  actualTransactionSuccessPercent: number | null;
  actualErrorRatePercent: number | null;
  actualP95LatencyMs: number | null;
  errorBudgetTotalPercent: number;
  errorBudgetConsumedPercent: number;
  errorBudgetRemainingPercent: number;
  deploymentHoldRecommended: boolean;
  holdReason: string | null;
  honestScopeNotice: string;
}

// --- V1.3 Section 11: Controlled Resilience Lab ---
export type ResilienceScenarioId =
  | 'checkout_failure'
  | 'incorrect_order_amount'
  | 'missing_order_persistence'
  | 'dependency_unavailable'
  | 'excessive_latency'
  | 'invalid_response_schema'
  | 'shared_dependency_failure';

export interface ResilienceExperimentRun {
  id: string;
  scenario: ResilienceScenarioId;
  title: string;
  targetEnvironment: 'isolated_shieldmart_harness';
  startedAt: string;
  completedAt: string;
  actorEmail: string;
  status: 'completed' | 'cancelled' | 'blocked_production';
  detectedByEngine: boolean;
  triggeredCircuitBreaker: boolean;
  triggeredRollback: boolean;
  escalatedDualFailure: boolean;
  cleanedUpAutomatically: boolean;
  summary: string;
  evidenceLog: string[];
}

// --- V1.3 Section 12: Incident Escalation System ---
export type IncidentSeverity = 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4';

export type IncidentInvestigationStatus =
  | 'open'
  | 'acknowledged'
  | 'investigating'
  | 'mitigated'
  | 'resolved';

export interface IncidentNotificationDelivery {
  channel: 'in_app_workspace' | 'aws_sns';
  status: 'delivered' | 'not_configured';
  timestamp: string;
  detail: string;
}

export interface IncidentEscalationDetails {
  severity: IncidentSeverity;
  assigneeEmail: string | null;
  acknowledgedAt: string | null;
  acknowledgedByEmail: string | null;
  investigationStatus: IncidentInvestigationStatus;
  resolvedAt: string | null;
  postIncidentReviewNotes: string;
  notificationDeliveries: IncidentNotificationDelivery[];
}

// --- Release Protection Engine & ShieldMart Types ---
export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  priceCents: number;
  inStock: number;
  illustrationKey: 'kettle' | 'lamp' | 'keyboard' | 'tumbler';
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface OrderRecord {
  id: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  items: OrderItem[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  servedByVersion: AppVersion;
  verified: boolean;
  verifiedAt: string;
  source: RequestSource;
}

export interface RequestMetricRecord {
  releaseId?: string;
  id: string;
  timestamp: string;
  source: RequestSource;
  endpoint: EndpointKind;
  version: AppVersion;
  httpStatus: number;
  success: boolean;
  latencyMs: number;
  orderId: string | null;
  orderVerified: boolean | null;
  errorCode: string | null;
  errorMessage: string | null;
  amountCents: number | null;
  itemCount: number | null;
  correlationId?: string;
  journeyName?: string;
}

export interface RecoveryCheckEntry {
  step: number;
  requestId: string;
  orderId: string | null;
  timestamp: string;
  latencyMs: number;
}

export interface IncidentEvidenceSnapshot {
  failingRequests: RequestMetricRecord[];
  stableControlRequest: RequestMetricRecord | null;
  recoveryRequests: RequestMetricRecord[];
}

export interface IncidentDiagnosis {
  source: 'gemini' | 'rule_based_fallback';
  model: string;
  generatedAt: string;
  fallbackNotice: string | null;
  summary: string;
  probableRootCauses: string[];
  supportingEvidence: string[];
  affectedBusinessFunctionality?: string[];
  correctiveActions: string[];
  recommendedActions?: string[];
  preventionStrategies: string[];
  recoveryVerificationSteps?: string[];
  verificationSteps?: string[];
  knownUncertainties?: string[];
  securityPolicyAdvisory?: string[];
  confidence: 'high' | 'medium';
}

export interface IncidentRecord {
  id: string;
  detectedAt: string;
  rolledBackAt: string;
  recoveryVerifiedAt: string | null;
  escalatedAt?: string | null;
  status: 'verifying_recovery' | 'recovered' | 'escalated';
  triggerType: 'auto_rollback' | 'manual_rollback' | 'dual_version_escalation';
  title: string;
  reason: string;
  faultMode: CandidateFaultMode;
  previousCandidatePercent: number;
  failingRequestIds: string[];
  stableControlRequestId: string | null;
  recoveryChecks: RecoveryCheckEntry[];
  requiredRecoveryChecks: number;
  evidenceSnapshot: IncidentEvidenceSnapshot;
  diagnosis: IncidentDiagnosis | null;
  escalation?: IncidentEscalationDetails;
}

export interface ReleaseEvent {
  releaseId?: string;
  id: string;
  timestamp: string;
  type:
    | 'candidate_deployed'
    | 'traffic_updated'
    | 'stage_promoted'
    | 'fault_mode_changed'
    | 'policy_updated'
    | 'auto_rollback'
    | 'manual_rollback'
    | 'recovery_verified'
    | 'incident_escalated'
    | 'transaction_journey_executed'
    | 'kill_switch_changed'
    | 'circuit_breaker_changed'
    | 'approval_reviewed'
    | 'resilience_experiment'
    | 'session_reset';
  summary: string;
  stablePercent: number;
  candidatePercent: number;
}

export interface ReleasePolicy {
  initialCanaryPercent: number;
  consecutiveFailureThreshold: number;
  recoveryChecksRequired: number;
  autoRollbackEnabled: boolean;
  requireStableControlPass: boolean;
  autoVerifyRecovery: boolean;
  syntheticMonitoringEnabled: boolean;
  syntheticIntervalMs: number;
  autoPromoteEnabled: boolean;
  minSamplesPerStage: number;
  progressiveStages: number[];
  maxErrorRatePercent: number;
  maxP95LatencyMs: number;
  requestTimeoutMs: number;
  escalateOnDualFailure: boolean;
  simulateStableDegradation: boolean;
}

export interface SyntheticMonitorStatus {
  active: boolean;
  inFlight: boolean;
  intervalMs: number;
  ticksExecuted: number;
  lastTickAt: string | null;
}

export interface CanaryStageProgress {
  currentPercent: number;
  nextStagePercent: number | null;
  stageSamples: number;
  stagePassed: number;
  stageFailed: number;
  minSamplesRequired: number;
  eligibleForPromotion: boolean;
  eligibilityReason: string;
  stageStartedAt: string | null;
}

export interface VersionStats {
  healthTotal: number;
  healthPassed: number;
  healthFailed: number;
  lastHealthStatus: 'passed' | 'failed' | 'untested';
  lastHealthAt: string | null;
  checkoutTotal: number;
  checkoutPassed: number;
  checkoutFailed: number;
  checkoutSuccessRate: number | null;
  avgCheckoutLatencyMs: number | null;
  p50LatencyMs?: number | null;
  p95LatencyMs?: number | null;
  p99LatencyMs?: number | null;
  errorRatePercent?: number | null;
}

export interface SystemState {
  serverStartedAt: string;
  updatedAt?: string;
  phase: EnginePhase;
  lastKnownVerifiedStableVersion: string;
  rollbackInProgress: boolean;
  traffic: {
    stablePercent: number;
    candidatePercent: number;
  };
  policy: ReleasePolicy;
  syntheticMonitor: SyntheticMonitorStatus;
  canaryProgress: CanaryStageProgress;
  candidateFaultMode: CandidateFaultMode;
  consecutiveCandidateFailures: number;
  consecutiveFailureThreshold: number;
  recoverySuccessCount: number;
  recoveryRequiredCount: number;
  activeIncidentId: string | null;
  geminiConfigured: boolean;
  geminiModel: string;
  versions: {
    v1: VersionStats;
    v2: VersionStats;
  };
  totals: {
    totalRequests: number;
    totalCheckouts: number;
    totalHealthChecks: number;
    totalRollbacks: number;
    totalVerifiedOrders: number;
  };
  observability: ObservabilitySummary;
  riskAssessment: ReleaseRiskAssessment;
  transactionJourneys: TransactionJourneyConfig[];
  customJourneys: TransactionJourneyConfig[];
  recentJourneyRuns: TransactionJourneyExecutionResult[];
  lastJourneyResults: TransactionJourneyExecutionResult[];
  // V1.3 State Extensions
  circuitBreaker: CircuitBreakerState;
  killSwitch: EmergencyKillSwitchState;
  sloConfig: SloConfig;
  sloReport: SloEvaluationReport;
  approvalPolicy: ApprovalPolicyConfig;
  approvalRequests: ProductionApprovalRequest[];
  lastGateReport: DeploymentGateReport;
  rollbackHistory: RollbackHistoryEntry[];
  resilienceRuns: ResilienceExperimentRun[];
  disasterRecovery: DisasterRecoveryState;
  incidents: IncidentRecord[];
  releaseEvents: ReleaseEvent[];
  recentRequests: RequestMetricRecord[];
  orders: OrderRecord[];
  products: Product[];
  state?: SystemState;
}

export interface CheckoutExecutionResponse {
  request: RequestMetricRecord;
  order: OrderRecord | null;
  autoRollbackTriggered: boolean;
  triggeredIncidentId: string | null;
  controlCheckRequest: RequestMetricRecord | null;
  recoveryExecuted: RequestMetricRecord[];
  recoveryCompleted: boolean;
  idempotentReplay: boolean;
  state: SystemState;
}

export interface GuidedDrillStep {
  step: number;
  label: string;
  detail: string;
  outcome: 'passed' | 'detected' | 'rolled_back' | 'verified';
  timestamp: string;
}

export interface GuidedDrillResponse {
  steps: GuidedDrillStep[];
  incidentId: string | null;
  state: SystemState;
}

export interface OperatorAuthStatus {
  authRequired: boolean;
  authMode: 'local_demo' | 'operator_session';
  authenticated: boolean;
  setupRequired: boolean;
  operatorName: string | null;
}

export type IntegrationState =
  | 'connected'
  | 'unverified'
  | 'not_configured'
  | 'planned';

export interface IntegrationItem {
  id: string;
  name: string;
  category: string;
  status: IntegrationState;
  summary: string;
  evidence: string;
  requiredEnv: string[];
  artifactPaths: string[];
  lastCheckedAt: string;
}

export interface IntegrationsReport {
  checkedAt: string;
  runtimeMode: 'aws_ecs_fargate' | 'local_or_preview';
  awsCredentialsRequired: boolean;
  persistence: {
    configuredMode: 'in_memory' | 'dynamodb';
    activeMode: 'in_memory' | 'dynamodb';
    tableName: string | null;
    region: string | null;
    verified: boolean;
    restoredOnStartup: boolean;
    restoredCounts: {
      incidents: number;
      orders: number;
      releaseEvents: number;
    };
    lastSyncAt: string | null;
    lastError: string | null;
  };
  counts: {
    connected: number;
    unverified: number;
    not_configured: number;
    planned: number;
  };
  items: IntegrationItem[];
}

// --- V1.5 Automation Edition Types ---
export type PipelineStageId =
  | 'source_checkout'
  | 'dependency_install'
  | 'build'
  | 'unit_testing'
  | 'integration_testing'
  | 'container_build'
  | 'deployment'
  | 'health_validation'
  | 'business_transaction_validation'
  | 'release_approval'
  | 'promotion'
  | 'rollback';

export interface PipelineStageConfig {
  id: PipelineStageId;
  label: string;
  enabled: boolean;
  timeoutSeconds: number;
  critical: boolean;
  parameters?: Record<string, string>;
}

export interface PipelineConfig {
  id: string;
  name: string;
  description: string;
  environment: ProjectEnvironment;
  stages: PipelineStageConfig[];
  updatedAt: string;
}

export interface ApiAssertionRule {
  id: string;
  fieldPath: string;
  operator: 'equals' | 'contains' | 'exists' | 'gt' | 'lt';
  expectedValue: string | number | boolean;
}

export interface ApiTestCase {
  id: string;
  name: string;
  method: HttpMethod;
  endpointPath: string;
  headers: Record<string, string>;
  bodyJson: string;
  expectedStatus: number;
  maxLatencyMs: number;
  assertions: ApiAssertionRule[];
  lastResult?: {
    success: boolean;
    status: number;
    latencyMs: number;
    executedAt: string;
    responsePreview: string;
  };
}

export interface DependencyHealthNode {
  id: string;
  name: string;
  category: 'Application Server' | 'Authentication' | 'Database' | 'External API' | 'Storage' | 'Payment Service' | 'Monitoring';
  status: 'healthy' | 'degraded' | 'unavailable' | 'unknown' | 'not_configured';
  associatedFailuresCount: number;
  latencyMs: number;
  lastCheckedAt: string;
  detail: string;
}

export interface BusinessProtectionScoreRecord {
  score: number;
  factors: {
    transactionCorrectnessWeight: number;
    transactionCorrectnessScore: number;
    requestReliabilityWeight: number;
    requestReliabilityScore: number;
    responseLatencyWeight: number;
    responseLatencyScore: number;
    recoveryVerificationWeight: number;
    recoveryVerificationScore: number;
    releaseChecksWeight: number;
    releaseChecksScore: number;
  };
  sufficientEvidence: boolean;
  calculatedAt: string;
}

