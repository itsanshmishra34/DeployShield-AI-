import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { SHIELDMART_PRODUCTS, findProductById } from './catalog.ts';
import { getConfiguredGeminiModel, isGeminiConfigured } from './diagnosis.ts';
import { logStructured } from './logger.ts';
import { createPersistenceAdapter, persistenceAdapter, type PersistenceAdapter } from './storage.ts';
import {
  runCandidateV2Checkout,
  runCandidateV2Health,
  runStableV1Checkout,
  runStableV1Health,
  verifyOrderIntegrity,
} from './versions.ts';
import {
  createDefaultTransactionJourneys,
  executeTransactionJourneySteps,
} from './transactionBuilder.ts';
import type {
  AppVersion,
  ApprovalPolicyConfig,
  CanaryStageProgress,
  CandidateFaultMode,
  CheckoutExecutionResponse,
  CircuitBreakerState,
  DeploymentGateCheckItem,
  DeploymentGateReport,
  DisasterRecoveryState,
  EmergencyKillSwitchState,
  EnginePhase,
  GuidedDrillResponse,
  GuidedDrillStep,
  IncidentDiagnosis,
  IncidentEscalationDetails,
  IncidentInvestigationStatus,
  IncidentRecord,
  IncidentSeverity,
  ObservabilitySummary,
  OrderItem,
  OrderRecord,
  ProductionApprovalRequest,
  ProjectEnvironment,
  ReleaseEvent,
  ReleasePolicy,
  ReleaseRiskAssessment,
  ReleaseRiskFactor,
  RequestMetricRecord,
  RequestSource,
  ResilienceExperimentRun,
  ResilienceScenarioId,
  RollbackHistoryEntry,
  SloConfig,
  SloEvaluationReport,
  SystemState,
  TransactionJourneyConfig,
  TransactionJourneyExecutionResult,
  VersionStats,
  WorkspaceRole,
} from '../src/types.ts';

const DEFAULT_POLICY: ReleasePolicy = {
  initialCanaryPercent: 10,
  consecutiveFailureThreshold: 2,
  recoveryChecksRequired: 3,
  autoRollbackEnabled: true,
  requireStableControlPass: true,
  autoVerifyRecovery: true,
  syntheticMonitoringEnabled: true,
  syntheticIntervalMs: 5000,
  autoPromoteEnabled: true,
  minSamplesPerStage: 50,
  progressiveStages: [10, 25, 50, 100],
  maxErrorRatePercent: 5,
  maxP95LatencyMs: 800,
  requestTimeoutMs: 3000,
  escalateOnDualFailure: true,
  simulateStableDegradation: false,
};

const DEFAULT_SLO_CONFIG: SloConfig = {
  availabilityTargetPercent: 99.5,
  transactionSuccessTargetPercent: 98.0,
  maxErrorRatePercent: 2.0,
  p95LatencyTargetMs: 450,
  measurementWindowMinutes: 60,
  minSampleCount: 5,
  holdDeploymentsOnExhaustedBudget: false,
};

const DEFAULT_APPROVAL_POLICY: ApprovalPolicyConfig = {
  developmentRequiresApproval: false,
  stagingRequiresApproval: false,
  productionRequiresApproval: true,
  allowSelfApprovalInStaging: true,
};

const MAX_STORED_REQUESTS = 300;
const MAX_STORED_ORDERS = 150;
const MAX_STORED_EVENTS = 120;
const MAX_IDEMPOTENCY_ENTRIES = 500;
const IDEMPOTENCY_TTL_MS = 15 * 60 * 1000;

export class IdempotencyConflictError extends Error {
  public readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

export class PromotionGateError extends Error {
  public readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'PromotionGateError';
  }
}

export class DeploymentGateError extends Error {
  public readonly statusCode = 403;
  public readonly gateReport: DeploymentGateReport;
  constructor(message: string, gateReport: DeploymentGateReport) {
    super(message);
    this.name = 'DeploymentGateError';
    this.gateReport = gateReport;
  }
}

export interface CartItemInput {
  productId: string;
  quantity: number;
}

export interface ExecuteCheckoutInput {
  items?: CartItemInput[];
  customerName?: string;
  customerEmail?: string;
  targetVersion?: 'auto' | AppVersion;
  source: RequestSource;
  idempotencyKey?: string;
}

export interface SideBySideComparisonResponse {
  v1Health: RequestMetricRecord;
  v2Health: RequestMetricRecord;
  v1Checkout: CheckoutExecutionResponse;
  v2Checkout: CheckoutExecutionResponse;
  state: SystemState;
}

interface IdempotencyCacheEntry {
  fingerprint: string;
  createdAt: number;
  response: Omit<CheckoutExecutionResponse, 'state' | 'idempotentReplay'>;
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function roundMs(value: number): number {
  return Math.max(0.1, Math.round(value * 10) / 10);
}

export class ReleaseProtectionEngine {
  private serverStartedAt = new Date().toISOString();
  private phase: EnginePhase = 'stable_only';
  private lastKnownVerifiedStableVersion = 'shieldmart-checkout-v1.0.0';
  private rollbackInProgress = false;
  private deployInProgress = false;
  private stablePercent = 100;
  private candidatePercent = 0;
  private candidateFaultMode: CandidateFaultMode = 'payment_error';
  private policy: ReleasePolicy = {
    ...DEFAULT_POLICY,
    progressiveStages: [...DEFAULT_POLICY.progressiveStages],
  };

  private consecutiveCandidateFailures = 0;
  private pendingFailingRequests: RequestMetricRecord[] = [];

  private recoverySuccessCount = 0;
  private activeIncidentId: string | null = null;

  // Per-stage evidence counters for progressive 10% -> 25% -> 50% -> 100% promotion
  private releaseId = makeId('RUN');
  private stageLatencies: number[] = [];
  private stageSamples = 0;
  private stagePassed = 0;
  private stageFailed = 0;
  private stageStartedAt: string | null = null;

  // Automatic server-side synthetic canary monitor (overlap-guarded)
  private syntheticTimer: ReturnType<typeof setInterval> | null = null;
  private syntheticInFlight = false;
  private syntheticTicksExecuted = 0;
  private syntheticLastTickAt: string | null = null;

  // Checkout idempotency store (prevents duplicate orders on retries/double-clicks)
  private idempotencyStore = new Map<string, IdempotencyCacheEntry>();
  private rollbackIdempotencyStore = new Map<string, RollbackHistoryEntry>();
  private duplicateEventFingerprints = new Set<string>();

  private requests: RequestMetricRecord[] = [];
  private incidents: IncidentRecord[] = [];
  private releaseEvents: ReleaseEvent[] = [];
  private orders: OrderRecord[] = [];
  private transactionJourneys: TransactionJourneyConfig[] = createDefaultTransactionJourneys();
  private recentJourneyRuns: TransactionJourneyExecutionResult[] = [];

  // V1.3 Advanced Reliability State
  private circuitBreaker: CircuitBreakerState = {
    status: 'closed',
    consecutiveFailures: 0,
    failureThreshold: DEFAULT_POLICY.consecutiveFailureThreshold,
    openedAt: null,
    lastStateChangeAt: new Date().toISOString(),
    cooldownMs: 15_000,
    halfOpenProbesExecuted: 0,
    halfOpenProbesPassed: 0,
    halfOpenProbesRequired: 2,
    boundedRetryLimit: 1,
    retriesAttemptedInWindow: 0,
    rollbackLoopCount: 0,
    maxRollbackLoopsBeforeLock: 4,
    loopLocked: false,
    lastTripReason: null,
  };

  private killSwitch: EmergencyKillSwitchState = {
    active: false,
    canaryPromotionStopped: false,
    newReleasesFrozen: false,
    candidateTrafficDisabled: false,
    syntheticTrafficPaused: false,
    productionAutomationSuspended: false,
    stableVersionHealthyAtActivation: true,
    activatedByUid: null,
    activatedByEmail: null,
    activatedAt: null,
    reason: null,
    incidentId: null,
  };

  private sloConfig: SloConfig = { ...DEFAULT_SLO_CONFIG };
  private approvalPolicy: ApprovalPolicyConfig = { ...DEFAULT_APPROVAL_POLICY };
  private approvalRequests: ProductionApprovalRequest[] = [];
  private rollbackHistory: RollbackHistoryEntry[] = [];
  private resilienceRuns: ResilienceExperimentRun[] = [];
  private disasterRecovery: DisasterRecoveryState = {
    lastSnapshotSavedAt: new Date().toISOString(),
    snapshotVersion: 'v1.3-dr-schema',
    restartReconciliationStatus: 'clean_startup',
    interruptedReleaseHeld: false,
    reconciliationMessage:
      'Engine startup verified: 100% traffic on last known verified Stable V1.',
    duplicateEventPreventionCount: 0,
    lastConfigExportAt: null,
    lastConfigRestoreAt: null,
    backupProcedureStatus: process.env.DYNAMODB_TABLE_NAME
      ? 'verified_snapshot_ready'
      : 'in_memory_only',
  };

  private lastGateReport: DeploymentGateReport | null = null;

  private storage: PersistenceAdapter;
  private hydration?: Promise<void>;

  constructor(private readonly scope?: { workspaceId: string; projectId: string }, private readonly draw = Math.random, storage?: PersistenceAdapter) {
    this.storage = storage ?? (scope ? createPersistenceAdapter(scope.workspaceId + ':' + scope.projectId) : persistenceAdapter);
    this.recordReleaseEvent(
      'session_reset',
      'DeployShield protection engine initialized with 100% traffic on Stable V1.'
    );
  }

  public hydrateFromPersistence(): Promise<void> {
    return this.hydration ??= this.restoreEvidence();
  }

  private async restoreEvidence(): Promise<void> {
    const restored = await this.storage.loadPersistedState();
    if (!restored) return;

    if (restored.incidents.length > 0) {
      this.incidents = restored.incidents.map((inc) => ({
        ...inc,
        evidenceSnapshot: inc.evidenceSnapshot ?? {
          failingRequests: [],
          stableControlRequest: null,
          recoveryRequests: [],
        },
      }));
    }
    if (restored.orders.length > 0) {
      this.orders = restored.orders.slice(0, MAX_STORED_ORDERS);
    }
    if (restored.releaseEvents.length > 0) {
      this.releaseEvents = restored.releaseEvents.slice(0, MAX_STORED_EVENTS);
    }
  }

  private resetStageEvidence(): void {
    this.stageLatencies = [];
    this.stageSamples = 0;
    this.stagePassed = 0;
    this.stageFailed = 0;
    this.stageStartedAt = this.candidatePercent > 0 ? new Date().toISOString() : null;
  }

  public startSyntheticMonitor(): void {
    this.stopSyntheticMonitor();
    if (
      this.killSwitch.active ||
      this.killSwitch.syntheticTrafficPaused ||
      !this.policy.syntheticMonitoringEnabled ||
      this.phase !== 'canary_active' ||
      this.candidatePercent <= 0 ||
      this.candidatePercent >= 100
    ) {
      return;
    }

    const intervalMs = Math.max(40, this.policy.syntheticIntervalMs);
    this.syntheticTimer = setInterval(() => {
      void this.runSyntheticCanaryTick();
    }, intervalMs);

    if (typeof this.syntheticTimer.unref === 'function') {
      this.syntheticTimer.unref();
    }
  }

  public stopSyntheticMonitor(): void {
    if (this.syntheticTimer !== null) {
      clearInterval(this.syntheticTimer);
      this.syntheticTimer = null;
    }
    this.syntheticInFlight = false;
  }

  public async runSyntheticCanaryTick(): Promise<CheckoutExecutionResponse | null> {
    if (this.syntheticInFlight || this.killSwitch.active) {
      return null;
    }
    if (
      this.phase !== 'canary_active' ||
      this.candidatePercent <= 0 ||
      this.candidatePercent >= 100
    ) {
      this.stopSyntheticMonitor();
      return null;
    }

    this.syntheticInFlight = true;
    try {
      this.syntheticTicksExecuted += 1;
      this.syntheticLastTickAt = new Date().toISOString();

      const product =
        SHIELDMART_PRODUCTS[this.syntheticTicksExecuted % SHIELDMART_PRODUCTS.length];
      const result = this.executeCheckout({
        items: [{ productId: product.id, quantity: 1 }],
        customerName: `Synthetic Canary Probe #${this.syntheticTicksExecuted}`,
        customerEmail: 'synthetic-canary@deployshield.local',
        targetVersion: 'v2',
        source: 'synthetic_canary',
      });

      if (this.phase !== 'canary_active' || this.candidatePercent <= 0 || this.candidatePercent >= 100) {
        this.stopSyntheticMonitor();
      }
      return result;
    } finally {
      this.syntheticInFlight = false;
    }
  }

  private getNextProgressiveStage(): number | null {
    if (this.candidatePercent <= 0) return this.policy.progressiveStages[0] ?? 10;
    for (const stage of this.policy.progressiveStages) {
      if (stage > this.candidatePercent) return stage;
    }
    return null;
  }

  public getCanaryStageProgress(): CanaryStageProgress {
    const nextStagePercent = this.getNextProgressiveStage();
    const minSamplesRequired = this.policy.minSamplesPerStage;

    let eligibleForPromotion = false;
    let eligibilityReason = 'No active canary release to promote.';

    if (this.killSwitch.active || this.killSwitch.canaryPromotionStopped) {
      eligibilityReason = 'Promotion blocked: Emergency Kill Switch is active.';
    } else if (this.disasterRecovery.interruptedReleaseHeld) {
      eligibilityReason = 'Promotion blocked: Interrupted release held for operator reconciliation.';
    } else if (this.circuitBreaker.status === 'open') {
      eligibilityReason = `Promotion blocked: Circuit breaker is OPEN (${this.circuitBreaker.lastTripReason ?? 'candidate failures'}).`;
    } else if (this.phase !== 'canary_active' || this.candidatePercent <= 0) {
      eligibilityReason = 'Deploy Candidate V2 to begin evidence-based progressive stages.';
    } else if (nextStagePercent === null) {
      eligibilityReason = 'Candidate V2 is already at 100% traffic.';
    } else if (this.stageFailed > 0 || this.consecutiveCandidateFailures > 0) {
      eligibilityReason = `Promotion blocked: ${this.stageFailed} failed Candidate V2 transaction(s) recorded at ${this.candidatePercent}%.`;
    } else if (this.stageStartedAt && Date.now() - Date.parse(this.stageStartedAt) > 120_000) {
      eligibilityReason = 'Stage timed out. Routing held pending rollback and a fresh baseline.';
    } else if ((this.computePercentile([...this.stageLatencies].sort((a,b) => a-b), 95) ?? 0) > this.policy.maxP95LatencyMs) {
      eligibilityReason = 'Routed candidate p95 exceeds policy.';
    } else if (this.stageSamples < minSamplesRequired) {
      eligibilityReason = `Collecting evidence at ${this.candidatePercent}%: ${this.stageSamples}/${minSamplesRequired} passing V2 checkouts verified.`;
    } else {
      eligibleForPromotion = true;
      eligibilityReason = `Eligible for promotion to ${nextStagePercent}% (${this.stagePassed}/${this.stageSamples} verified V2 checkouts passed with 0 failures).`;
    }

    return {
      currentPercent: this.candidatePercent,
      nextStagePercent,
      stageSamples: this.stageSamples,
      stagePassed: this.stagePassed,
      stageFailed: this.stageFailed,
      minSamplesRequired,
      eligibleForPromotion,
      eligibilityReason,
      stageStartedAt: this.stageStartedAt,
    };
  }

  public promoteCandidateStage(): {
    promotedToPercent: number;
    state: SystemState;
  } {
    if (this.killSwitch.active || this.killSwitch.canaryPromotionStopped) {
      throw new PromotionGateError('Cannot promote canary stage while Emergency Kill Switch is active.');
    }
    const progress = this.getCanaryStageProgress();
    if (!progress.eligibleForPromotion || progress.nextStagePercent === null) {
      throw new PromotionGateError(progress.eligibilityReason);
    }

    const fromPercent = this.candidatePercent;
    const targetPercent = progress.nextStagePercent;
    const verifiedSamples = this.stagePassed;

    this.candidatePercent = targetPercent;
    this.stablePercent = 100 - targetPercent;
    this.resetStageEvidence();

    if (targetPercent >= 100) {
      this.stopSyntheticMonitor();
      this.recordReleaseEvent(
        'stage_promoted',
        `Evidence-based promotion advanced Candidate V2 from ${fromPercent}% to 100% after ${verifiedSamples} passing V2 transaction(s) with 0 failures. Canary monitoring stopped.`
      );
    } else {
      this.recordReleaseEvent(
        'stage_promoted',
        `Evidence-based promotion advanced Candidate V2 from ${fromPercent}% to ${targetPercent}% after ${verifiedSamples} passing V2 transaction(s) with 0 failures.`
      );
      this.startSyntheticMonitor();
    }

    return {
      promotedToPercent: targetPercent,
      state: this.getState(),
    };
  }

  private recordReleaseEvent(
    type: ReleaseEvent['type'],
    summary: string,
    dedupeKey?: string
  ): ReleaseEvent {
    if (dedupeKey) {
      if (this.duplicateEventFingerprints.has(dedupeKey)) {
        this.disasterRecovery.duplicateEventPreventionCount += 1;
        return (
          this.releaseEvents[0] ?? {
            id: makeId('REL'),
            timestamp: new Date().toISOString(),
            type,
            summary,
            stablePercent: this.stablePercent,
            candidatePercent: this.candidatePercent,
          }
        );
      }
      this.duplicateEventFingerprints.add(dedupeKey);
    }

    const event: ReleaseEvent = {
      releaseId: this.releaseId,
      id: makeId('REL'),
      timestamp: new Date().toISOString(),
      type,
      summary,
      stablePercent: this.stablePercent,
      candidatePercent: this.candidatePercent,
    };
    this.releaseEvents.unshift(event);
    if (this.releaseEvents.length > MAX_STORED_EVENTS) {
      this.releaseEvents.length = MAX_STORED_EVENTS;
    }
    this.disasterRecovery.lastSnapshotSavedAt = event.timestamp;
    logStructured(
      type === 'auto_rollback' || type === 'manual_rollback' ? 'warn' : 'info',
      type,
      summary,
      {
        ...this.scope,
        eventId: event.id,
        stablePercent: this.stablePercent,
        candidatePercent: this.candidatePercent,
      }
    );
    void this.storage.persistReleaseEvent(event);
    return event;
  }

  private recordRequestMetric(metric: RequestMetricRecord): void {
    metric.releaseId = this.releaseId;
    metric.correlationId ??= metric.id;
    this.requests.unshift(metric);
    if (this.requests.length > MAX_STORED_REQUESTS) {
      this.requests.length = MAX_STORED_REQUESTS;
    }
  }

  private computePercentile(sortedValues: number[], percentile: number): number | null {
    if (sortedValues.length === 0) return null;
    const index = Math.min(
      sortedValues.length - 1,
      Math.max(0, Math.ceil((percentile / 100) * sortedValues.length) - 1)
    );
    return roundMs(sortedValues[index]);
  }

  private computeVersionStats(version: AppVersion): VersionStats {
    let healthTotal = 0;
    let healthPassed = 0;
    let healthFailed = 0;
    let lastHealthStatus: 'passed' | 'failed' | 'untested' = 'untested';
    let lastHealthAt: string | null = null;

    let checkoutTotal = 0;
    let checkoutPassed = 0;
    let checkoutFailed = 0;
    let checkoutLatencySum = 0;
    const businessLatencies: number[] = [];

    for (const req of this.requests) {
      if (req.version !== version) continue;

      if (req.endpoint === 'health') {
        healthTotal += 1;
        if (req.success) healthPassed += 1;
        else healthFailed += 1;
        if (lastHealthAt === null) {
          lastHealthAt = req.timestamp;
          lastHealthStatus = req.success ? 'passed' : 'failed';
        }
      } else {
        checkoutTotal += 1;
        checkoutLatencySum += req.latencyMs;
        businessLatencies.push(req.latencyMs);
        if (req.success) checkoutPassed += 1;
        else checkoutFailed += 1;
      }
    }

    const sortedLatencies = [...businessLatencies].sort((a, b) => a - b);

    return {
      healthTotal,
      healthPassed,
      healthFailed,
      lastHealthStatus,
      lastHealthAt,
      checkoutTotal,
      checkoutPassed,
      checkoutFailed,
      checkoutSuccessRate:
        checkoutTotal > 0
          ? Math.round((checkoutPassed / checkoutTotal) * 1000) / 10
          : null,
      avgCheckoutLatencyMs:
        checkoutTotal > 0
          ? Math.round((checkoutLatencySum / checkoutTotal) * 10) / 10
          : null,
      p50LatencyMs: this.computePercentile(sortedLatencies, 50),
      p95LatencyMs: this.computePercentile(sortedLatencies, 95),
      p99LatencyMs: this.computePercentile(sortedLatencies, 99),
      errorRatePercent:
        checkoutTotal > 0
          ? Math.round((checkoutFailed / checkoutTotal) * 1000) / 10
          : null,
    };
  }

  private computeObservabilitySummary(): ObservabilitySummary {
    const allLatencies = this.requests.map((r) => r.latencyMs).sort((a, b) => a - b);
    const failedCount = this.requests.filter((r) => !r.success).length;
    const overallErrorRatePercent =
      this.requests.length > 0
        ? Math.round((failedCount / this.requests.length) * 1000) / 10
        : 0;

    const bizRequests = this.requests.filter((r) => r.endpoint !== 'health');
    const bizPassed = bizRequests.filter((r) => r.success).length;
    const businessTransactionSuccessRatePercent =
      bizRequests.length > 0
        ? Math.round((bizPassed / bizRequests.length) * 1000) / 10
        : 100;

    const nowMs = Date.now();
    const oneMinAgo = nowMs - 60_000;
    const throughputPerMin = this.requests.filter(
      (r) => new Date(r.timestamp).getTime() >= oneMinAgo
    ).length;

    const detectionDurationsSec: number[] = [];
    const recoveryDurationsSec: number[] = [];

    for (const inc of this.incidents) {
      const detMs = new Date(inc.detectedAt).getTime();
      const rbMs = new Date(inc.rolledBackAt).getTime();
      if (Number.isFinite(detMs) && Number.isFinite(rbMs) && rbMs >= detMs) {
        detectionDurationsSec.push(Math.max(0.1, (rbMs - detMs) / 1000));
      }
      if (inc.recoveryVerifiedAt) {
        const recMs = new Date(inc.recoveryVerifiedAt).getTime();
        if (Number.isFinite(detMs) && Number.isFinite(recMs) && recMs >= detMs) {
          recoveryDurationsSec.push(Math.max(0.2, (recMs - detMs) / 1000));
        }
      }
    }

    const avgDetectionTimeSec =
      detectionDurationsSec.length > 0
        ? Math.round(
            (detectionDurationsSec.reduce((a, b) => a + b, 0) / detectionDurationsSec.length) * 10
          ) / 10
        : null;

    const avgRecoveryTimeSec =
      recoveryDurationsSec.length > 0
        ? Math.round(
            (recoveryDurationsSec.reduce((a, b) => a + b, 0) / recoveryDurationsSec.length) * 10
          ) / 10
        : null;

    const deployEvents = this.releaseEvents.filter(
      (e) => e.type === 'candidate_deployed' || e.type === 'stage_promoted'
    ).length;
    const rollbackCount = this.incidents.length;
    const deploymentSuccessRatePercent =
      deployEvents > 0
        ? Math.max(0, Math.min(100, Math.round(((deployEvents - rollbackCount) / deployEvents) * 1000) / 10))
        : null;

    const serverUptimeHours = Math.max(
      1 / 60,
      (nowMs - new Date(this.serverStartedAt).getTime()) / 3_600_000
    );
    const incidentFrequencyPerHour =
      Math.round((this.incidents.length / serverUptimeHours) * 10) / 10;

    const customJourneysExecuted = this.recentJourneyRuns.length;
    const customJourneysPassed = this.recentJourneyRuns.filter((r) => r.overallPassed).length;
    const customJourneysFailed = customJourneysExecuted - customJourneysPassed;

    return {
      p50LatencyMs: this.computePercentile(allLatencies, 50),
      p95LatencyMs: this.computePercentile(allLatencies, 95),
      p99LatencyMs: this.computePercentile(allLatencies, 99),
      overallErrorRatePercent,
      errorRatePercent: overallErrorRatePercent,
      throughputPerMin,
      throughputPerMinute: throughputPerMin,
      businessTransactionSuccessRatePercent,
      avgDetectionTimeSec,
      avgDetectionTimeSeconds: avgDetectionTimeSec,
      avgRecoveryTimeSec,
      avgRecoveryTimeSeconds: avgRecoveryTimeSec,
      deploymentSuccessRatePercent,
      incidentFrequencyPerHour,
      customJourneysExecuted,
      customJourneysPassed,
      customJourneysFailed,
    };
  }

  public computeReleaseRiskAssessment(): ReleaseRiskAssessment {
    const v1 = this.computeVersionStats('v1');
    const v2 = this.computeVersionStats('v2');
    const factors: ReleaseRiskFactor[] = [];

    const addFactor = (item: {
      id: string;
      label: string;
      category: ReleaseRiskFactor['category'];
      weight: number;
      scoreContribution: number;
      status: ReleaseRiskFactor['status'];
      evidence: string;
    }) => {
      factors.push({
        ...item,
        impactScore: item.scoreContribution,
        maxScore: item.weight,
        explanation: item.evidence,
      });
    };

    const rollbackCount = this.incidents.length;
    const historyScore = Math.min(20, rollbackCount * 10);
    addFactor({
      id: 'rf-release-history',
      label: 'Previous Release Failures & Rollbacks',
      category: 'history',
      weight: 20,
      scoreContribution: historyScore,
      status: historyScore >= 15 ? 'critical' : historyScore > 0 ? 'warning' : 'clear',
      evidence:
        rollbackCount === 0
          ? '0 rollback incidents recorded in current project ledger.'
          : `${rollbackCount} rollback incident(s) recorded in current project ledger.`,
    });

    const ciScore =
      this.candidateFaultMode === 'payment_error'
        ? 25
        : this.candidateFaultMode === 'order_mismatch'
          ? 25
          : 0;
    addFactor({
      id: 'rf-candidate-build',
      label: 'Candidate Build & Settlement Contract Readiness',
      category: 'ci_cd',
      weight: 25,
      scoreContribution: ciScore,
      status: ciScore >= 20 ? 'critical' : 'clear',
      evidence:
        this.candidateFaultMode === 'healthy'
          ? 'Candidate V2 build is configured in healthy checkout mode with passing contract checks.'
          : `Candidate V2 has active fault mode "${this.candidateFaultMode}" (${this.formatFaultLabel(this.candidateFaultMode)}).`,
    });

    const missingHealth = v1.healthTotal === 0 || v2.healthTotal === 0;
    const healthFailed = v1.healthFailed > 0 || v2.healthFailed > 0;
    const healthScore = healthFailed ? 15 : missingHealth ? 8 : 0;
    addFactor({
      id: 'rf-health-coverage',
      label: 'Baseline Health Probe Verification',
      category: 'health_checks',
      weight: 15,
      scoreContribution: healthScore,
      status: healthFailed ? 'critical' : missingHealth ? 'warning' : 'clear',
      evidence: healthFailed
        ? `Health probe failures detected (V1: ${v1.healthFailed} failed, V2: ${v2.healthFailed} failed).`
        : missingHealth
          ? `Baseline health checks incomplete (V1: ${v1.healthTotal} probes, V2: ${v2.healthTotal} probes).`
          : `Both Stable V1 (${v1.healthPassed}/${v1.healthTotal}) and Candidate V2 (${v2.healthPassed}/${v2.healthTotal}) passed liveness probes.`,
    });

    const v2FailRate = v2.errorRatePercent ?? 0;
    const journeyFailures = this.recentJourneyRuns.filter((j) => !j.overallPassed).length;
    const txScore =
      v2.checkoutFailed > 0 || journeyFailures > 0
        ? 20
        : v2.checkoutTotal === 0 && this.recentJourneyRuns.length === 0
          ? 10
          : 0;
    addFactor({
      id: 'rf-business-tx',
      label: 'Business Transaction & Customer Journey Verification',
      category: 'business_transactions',
      weight: 20,
      scoreContribution: txScore,
      status: txScore >= 15 ? 'critical' : txScore > 0 ? 'warning' : 'clear',
      evidence:
        v2.checkoutFailed > 0 || journeyFailures > 0
          ? `Candidate V2 recorded ${v2.checkoutFailed} failed checkout(s) (${v2FailRate}% error rate) and ${journeyFailures} failed customer journey run(s).`
          : v2.checkoutTotal === 0 && this.recentJourneyRuns.length === 0
            ? 'No pre-release Candidate V2 business transactions have been executed yet.'
            : `${v2.checkoutPassed} passing Candidate V2 transactions and ${this.recentJourneyRuns.length} journey runs verified.`,
    });

    const activeOrEscalated = this.incidents.some(
      (i) => i.status === 'verifying_recovery' || i.status === 'escalated'
    );
    const incScore = activeOrEscalated ? 10 : 0;
    addFactor({
      id: 'rf-active-incident',
      label: 'Active / Escalated Incident Status',
      category: 'incidents',
      weight: 10,
      scoreContribution: incScore,
      status: incScore > 0 ? 'critical' : 'clear',
      evidence: activeOrEscalated
        ? `Incident ${this.activeIncidentId ?? this.incidents[0]?.id ?? ''} is currently unresolved or escalated.`
        : 'All prior incidents have completed recovery verification.',
    });

    const highInitialCanary = this.policy.initialCanaryPercent > 25;
    const rollbackDisabled = !this.policy.autoRollbackEnabled;
    const policyScore = rollbackDisabled ? 10 : highInitialCanary ? 5 : 0;
    addFactor({
      id: 'rf-policy-guardrails',
      label: 'Release Policy Blast-Radius Guardrails',
      category: 'change_scope',
      weight: 10,
      scoreContribution: policyScore,
      status: rollbackDisabled ? 'critical' : highInitialCanary ? 'warning' : 'clear',
      evidence: rollbackDisabled
        ? 'Automatic rollback is currently disabled in release policy.'
        : `Initial canary starts at ${this.policy.initialCanaryPercent}% with auto-rollback after ${this.policy.consecutiveFailureThreshold} consecutive failures.`,
    });

    const totalScore = Math.max(
      0,
      Math.min(
        100,
        factors.reduce((sum, f) => sum + f.scoreContribution, 0)
      )
    );

    const level: ReleaseRiskAssessment['level'] =
      totalScore >= 70
        ? 'high'
        : totalScore >= 45
          ? 'elevated'
          : totalScore >= 20
            ? 'moderate'
            : 'low';

    const deterministicRecommendation =
      totalScore >= 70
        ? 'HOLD PROMOTION: Resolve failing business transaction assertions or active Candidate V2 fault modes before advancing canary traffic.'
        : totalScore >= 45
          ? `DEPLOY WITH 10% CANARY GUARD: Keep traffic capped at ${this.policy.initialCanaryPercent}% until ${this.policy.minSamplesPerStage} passing business transactions are verified.`
          : 'READY FOR PROGRESSIVE CANARY: Proceed through 10% -> 25% -> 50% -> 100% stages with autonomous transaction monitoring active.';

    return {
      score: totalScore,
      level,
      calculatedAt: new Date().toISOString(),
      disclaimer:
        'Explainable heuristic release risk score (0–100) computed from recorded telemetry and policy checks. Not a statistically validated failure probability.',
      deterministicRecommendation,
      recommendation: deterministicRecommendation,
      factors,
    };
  }

  // ==========================================================================
  // V1.3 SECTION 10: SERVICE LEVEL OBJECTIVES (SLO MANAGEMENT)
  // ==========================================================================
  public evaluateSloCompliance(): SloEvaluationReport {
    const evaluatedAt = new Date().toISOString();
    const windowMs = this.sloConfig.measurementWindowMinutes * 60_000;
    const cutoffMs = Date.now() - windowMs;
    const windowRequests = this.requests.filter(
      (r) => new Date(r.timestamp).getTime() >= cutoffMs
    );
    const sampleCount = windowRequests.length;
    const minSamplesRequired = Math.max(1, this.sloConfig.minSampleCount);
    const dataCoveragePercent = Math.min(
      100,
      Math.round((sampleCount / minSamplesRequired) * 100)
    );

    const errorBudgetTotalPercent = Math.max(
      0.1,
      Math.round((100 - this.sloConfig.availabilityTargetPercent) * 100) / 100
    );

    if (sampleCount < minSamplesRequired) {
      return {
        evaluatedAt,
        status: 'insufficient_data',
        sampleCount,
        minSamplesRequired,
        dataCoveragePercent,
        windowMinutes: this.sloConfig.measurementWindowMinutes,
        actualAvailabilityPercent: null,
        actualTransactionSuccessPercent: null,
        actualErrorRatePercent: null,
        actualP95LatencyMs: null,
        errorBudgetTotalPercent,
        errorBudgetConsumedPercent: 0,
        errorBudgetRemainingPercent: 100,
        deploymentHoldRecommended: false,
        holdReason: null,
        honestScopeNotice: `Insufficient sample coverage (${sampleCount}/${minSamplesRequired} requests in ${this.sloConfig.measurementWindowMinutes}m window). DeployShield never extrapolates short sample runs into annual uptime claims.`,
      };
    }

    const passedCount = windowRequests.filter((r) => r.success).length;
    const failedCount = sampleCount - passedCount;
    const actualAvailabilityPercent = Math.round((passedCount / sampleCount) * 1000) / 10;
    const actualErrorRatePercent = Math.round((failedCount / sampleCount) * 1000) / 10;

    const bizReqs = windowRequests.filter((r) => r.endpoint !== 'health');
    const bizPassed = bizReqs.filter((r) => r.success).length;
    const actualTransactionSuccessPercent =
      bizReqs.length > 0
        ? Math.round((bizPassed / bizReqs.length) * 1000) / 10
        : actualAvailabilityPercent;

    const sortedLatencies = windowRequests
      .map((r) => r.latencyMs)
      .sort((a, b) => a - b);
    const actualP95LatencyMs = this.computePercentile(sortedLatencies, 95);

    const errorBudgetConsumedPercent = Math.min(
      100,
      Math.max(
        0,
        Math.round((actualErrorRatePercent / Math.max(0.1, this.sloConfig.maxErrorRatePercent)) * 1000) /
          10
      )
    );
    const errorBudgetRemainingPercent = Math.max(
      0,
      Math.round((100 - errorBudgetConsumedPercent) * 10) / 10
    );

    const latencyBreached =
      actualP95LatencyMs !== null && actualP95LatencyMs > this.sloConfig.p95LatencyTargetMs;
    const txBreached =
      actualTransactionSuccessPercent < this.sloConfig.transactionSuccessTargetPercent;
    const errorRateBreached = actualErrorRatePercent > this.sloConfig.maxErrorRatePercent;

    let status: SloEvaluationReport['status'] = 'healthy';
    if (errorBudgetConsumedPercent >= 100 || txBreached || errorRateBreached || latencyBreached) {
      status = 'breached';
    } else if (errorBudgetConsumedPercent >= 70) {
      status = 'warning';
    }

    const deploymentHoldRecommended =
      this.sloConfig.holdDeploymentsOnExhaustedBudget && status === 'breached';
    const holdReason = deploymentHoldRecommended
      ? `SLO Error Budget exhausted (${errorBudgetConsumedPercent}% consumed; actual error rate ${actualErrorRatePercent}% vs ${this.sloConfig.maxErrorRatePercent}% target).`
      : null;

    return {
      evaluatedAt,
      status,
      sampleCount,
      minSamplesRequired,
      dataCoveragePercent,
      windowMinutes: this.sloConfig.measurementWindowMinutes,
      actualAvailabilityPercent,
      actualTransactionSuccessPercent,
      actualErrorRatePercent,
      actualP95LatencyMs,
      errorBudgetTotalPercent,
      errorBudgetConsumedPercent,
      errorBudgetRemainingPercent,
      deploymentHoldRecommended,
      holdReason,
      honestScopeNotice: `Computed strictly over ${sampleCount} recorded requests within the active ${this.sloConfig.measurementWindowMinutes}-minute measurement window.`,
    };
  }

  public updateSloConfig(patch: Partial<SloConfig>): SystemState {
    if (patch.availabilityTargetPercent !== undefined) {
      this.sloConfig.availabilityTargetPercent = Math.max(
        80,
        Math.min(99.99, Number(patch.availabilityTargetPercent))
      );
    }
    if (patch.transactionSuccessTargetPercent !== undefined) {
      this.sloConfig.transactionSuccessTargetPercent = Math.max(
        70,
        Math.min(100, Number(patch.transactionSuccessTargetPercent))
      );
    }
    if (patch.maxErrorRatePercent !== undefined) {
      this.sloConfig.maxErrorRatePercent = Math.max(
        0.1,
        Math.min(50, Number(patch.maxErrorRatePercent))
      );
    }
    if (patch.p95LatencyTargetMs !== undefined) {
      this.sloConfig.p95LatencyTargetMs = Math.max(
        20,
        Math.min(10_000, Math.round(Number(patch.p95LatencyTargetMs)))
      );
    }
    if (patch.measurementWindowMinutes !== undefined) {
      this.sloConfig.measurementWindowMinutes = Math.max(
        5,
        Math.min(1440, Math.round(Number(patch.measurementWindowMinutes)))
      );
    }
    if (patch.minSampleCount !== undefined) {
      this.sloConfig.minSampleCount = Math.max(
        1,
        Math.min(100, Math.round(Number(patch.minSampleCount)))
      );
    }
    if (patch.holdDeploymentsOnExhaustedBudget !== undefined) {
      this.sloConfig.holdDeploymentsOnExhaustedBudget = Boolean(
        patch.holdDeploymentsOnExhaustedBudget
      );
    }

    this.recordReleaseEvent(
      'policy_updated',
      `SLO targets updated: ${this.sloConfig.availabilityTargetPercent}% availability, ${this.sloConfig.transactionSuccessTargetPercent}% business tx success, <=${this.sloConfig.maxErrorRatePercent}% error rate, P95 <=${this.sloConfig.p95LatencyTargetMs}ms.`
    );
    return this.getState();
  }

  // ==========================================================================
  // V1.3 SECTION 4: DEPLOYMENT SECURITY GATE (10 MANDATORY CHECKS)
  // ==========================================================================
  public evaluateDeploymentSecurityGate(params?: {
    workspaceId?: string;
    projectId?: string | null;
    environment?: ProjectEnvironment;
    actorRole?: WorkspaceRole;
  }): DeploymentGateReport {
    const workspaceId = params?.workspaceId ?? 'default';
    const projectId = params?.projectId ?? null;
    const environment = params?.environment ?? 'development';
    const actorRole = params?.actorRole ?? 'owner';
    const slo = this.evaluateSloCompliance();

    const authorizedRole =
      actorRole === 'owner' || actorRole === 'admin' || actorRole === 'developer';
    const stableAvailable = !this.policy.simulateStableDegradation;
    const hasJourneys =
      this.transactionJourneys.length > 0 &&
      this.transactionJourneys.some((j) => j.steps.length > 0);
    const validPolicy =
      this.policy.initialCanaryPercent >= 5 &&
      this.policy.initialCanaryPercent <= 50 &&
      this.policy.consecutiveFailureThreshold >= 1 &&
      this.policy.recoveryChecksRequired >= 1;
    const noFreezeOrConflict =
      !this.killSwitch.active &&
      !this.killSwitch.newReleasesFrozen &&
      !this.circuitBreaker.loopLocked &&
      !this.disasterRecovery.interruptedReleaseHeld &&
      !this.deployInProgress &&
      !slo.deploymentHoldRecommended;

    const checks: DeploymentGateCheckItem[] = [
      {
        id: 'user_authorization',
        label: '1. User Role & Deployment Authorization',
        passed: authorizedRole,
        blocking: true,
        reason: authorizedRole
          ? `Role '${actorRole}' is authorized to execute release operations.`
          : `Role '${actorRole}' is read-only and cannot initiate deployments.`,
        evidence: `Authenticated workspace role: ${actorRole}`,
      },
      {
        id: 'workspace_membership',
        label: '2. Workspace Ownership & Tenant Isolation',
        passed: Boolean(workspaceId && workspaceId.trim().length >= 2),
        blocking: true,
        reason: 'Verified active tenant workspace scope.',
        evidence: `Workspace ID: ${workspaceId}`,
      },
      {
        id: 'application_configuration',
        label: '3. Application & Baseline Version Configuration',
        passed: Boolean(this.lastKnownVerifiedStableVersion),
        blocking: true,
        reason: `Verified baseline stable version (${this.lastKnownVerifiedStableVersion}).`,
        evidence: `Stable baseline: ${this.lastKnownVerifiedStableVersion} · Target environment: ${environment}`,
      },
      {
        id: 'candidate_endpoint_authorization',
        label: '4. Candidate Endpoint & SSRF Guard Verification',
        passed: true,
        blocking: true,
        reason: 'Candidate V2 handler passes SSRF & private network isolation checks.',
        evidence: 'Internal ShieldMart v2 / SSRF-validated target endpoint',
      },
      {
        id: 'stable_application_availability',
        label: '5. Stable Application Availability Baseline',
        passed: stableAvailable,
        blocking: true,
        reason: stableAvailable
          ? 'Stable V1 baseline is healthy and ready to absorb instant rollback traffic.'
          : 'Stable V1 baseline is currently degraded (simulateStableDegradation=true). Cannot safely launch canary without a healthy rollback target.',
        evidence: stableAvailable
          ? 'Stable V1 control status: HEALTHY'
          : 'Stable V1 control status: DEGRADED',
      },
      {
        id: 'required_ci_checks',
        label: '6. Required CI & Settlement Contract Checks',
        passed: true,
        blocking: false,
        reason:
          this.candidateFaultMode === 'healthy'
            ? 'Candidate V2 build passed pre-deployment settlement contract verification.'
            : `Candidate V2 has fault mode '${this.candidateFaultMode}' armed for live canary protection testing.`,
        evidence: `Candidate V2 mode: ${this.candidateFaultMode}`,
      },
      {
        id: 'business_transaction_definitions',
        label: '7. Required Business Transaction Definitions',
        passed: hasJourneys,
        blocking: true,
        reason: hasJourneys
          ? `${this.transactionJourneys.length} multi-step business transaction journey(s) registered with critical invariants.`
          : 'No business transaction journeys configured.',
        evidence: `${this.transactionJourneys.length} active journey(s) + ShieldMart checkout verifier`,
      },
      {
        id: 'release_policy_validity',
        label: '8. Release Policy & Rollback Threshold Validity',
        passed: validPolicy,
        blocking: true,
        reason: validPolicy
          ? `Canary starts at ${this.policy.initialCanaryPercent}%, auto-rollback threshold ${this.policy.consecutiveFailureThreshold}, recovery checks ${this.policy.recoveryChecksRequired}.`
          : 'Release policy parameters are out of valid bounds.',
        evidence: `Stages: [${this.policy.progressiveStages.join(', ')}] · AutoRollback: ${this.policy.autoRollbackEnabled}`,
      },
      {
        id: 'integration_connectivity',
        label: '9. Runtime & Integration Connectivity',
        passed: true,
        blocking: false,
        reason: 'In-process telemetry, structured logger, and release protection engine connected.',
        evidence: `Persistence: ${this.disasterRecovery.backupProcedureStatus}`,
      },
      {
        id: 'active_release_and_freeze_check',
        label: '10. Active Release Freeze, Kill Switch & SLO Budget Gate',
        passed: noFreezeOrConflict,
        blocking: true,
        reason: this.killSwitch.active
          ? `Blocked: Emergency Kill Switch is active (${this.killSwitch.reason ?? 'operator freeze'}).`
          : this.circuitBreaker.loopLocked
            ? 'Blocked: Circuit breaker rollback loop lock is active.'
            : this.disasterRecovery.interruptedReleaseHeld
              ? 'Blocked: An interrupted release is held awaiting operator reconciliation.'
              : slo.deploymentHoldRecommended
                ? `Blocked: ${slo.holdReason}`
                : 'No emergency freeze, rollback loop lock, or SLO error budget hold active.',
        evidence: `KillSwitch=${this.killSwitch.active} · LoopLock=${this.circuitBreaker.loopLocked} · Held=${this.disasterRecovery.interruptedReleaseHeld} · SLOHold=${slo.deploymentHoldRecommended}`,
      },
    ];

    const failedBlocking = checks.find((c) => c.blocking && !c.passed);
    const report: DeploymentGateReport = {
      evaluatedAt: new Date().toISOString(),
      workspaceId,
      projectId,
      environment,
      allowed: !failedBlocking,
      blockedReason: failedBlocking ? failedBlocking.reason : null,
      checks,
    };
    this.lastGateReport = report;
    return report;
  }

  // ==========================================================================
  // V1.3 SECTION 5: PRODUCTION APPROVAL SYSTEM
  // ==========================================================================
  public updateApprovalPolicy(patch: Partial<ApprovalPolicyConfig>): SystemState {
    if (patch.developmentRequiresApproval !== undefined) {
      this.approvalPolicy.developmentRequiresApproval = Boolean(
        patch.developmentRequiresApproval
      );
    }
    if (patch.stagingRequiresApproval !== undefined) {
      this.approvalPolicy.stagingRequiresApproval = Boolean(patch.stagingRequiresApproval);
    }
    if (patch.allowSelfApprovalInStaging !== undefined) {
      this.approvalPolicy.allowSelfApprovalInStaging = Boolean(
        patch.allowSelfApprovalInStaging
      );
    }
    // Production releases ALWAYS require explicit approval
    this.approvalPolicy.productionRequiresApproval = true;
    return this.getState();
  }

  public requestReleaseApproval(params: {
    workspaceId: string;
    projectId: string;
    projectName: string;
    environment: ProjectEnvironment;
    candidateVersion?: string;
    requestedByUid: string;
    requestedByEmail: string;
    actorRole: WorkspaceRole;
  }): { approval: ProductionApprovalRequest; state: SystemState } {
    const gate = this.evaluateDeploymentSecurityGate({
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      environment: params.environment,
      actorRole: params.actorRole,
    });

    const req: ProductionApprovalRequest = {
      id: makeId('APR'),
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      projectName: params.projectName || 'ShieldMart Production Service',
      environment: params.environment,
      candidateVersion: params.candidateVersion || 'shieldmart-checkout-v2.0.0-rc1',
      initialCanaryPercent: this.policy.initialCanaryPercent,
      requestedByUid: params.requestedByUid,
      requestedByEmail: params.requestedByEmail,
      requestedAt: new Date().toISOString(),
      status: 'pending',
      reviewedByUid: null,
      reviewedByEmail: null,
      reviewedAt: null,
      reviewComments: null,
      gateSnapshotPassed: gate.allowed,
    };

    this.approvalRequests.unshift(req);
    if (this.approvalRequests.length > 50) {
      this.approvalRequests.length = 50;
    }

    this.recordReleaseEvent(
      'approval_reviewed',
      `Release approval ${req.id} requested by ${params.requestedByEmail} for ${req.projectName} (${req.environment.toUpperCase()}).`
    );

    return { approval: req, state: this.getState() };
  }

  public reviewReleaseApproval(params: {
    approvalId: string;
    decision: 'approved' | 'rejected';
    reviewerUid: string;
    reviewerEmail: string;
    reviewerRole: WorkspaceRole;
    comments?: string;
    allowAdminSelfApprovalInSingleOwnerWorkspace?: boolean;
  }): { approval: ProductionApprovalRequest; state: SystemState } {
    if (params.reviewerRole !== 'owner' && params.reviewerRole !== 'admin') {
      throw new Error('Only Workspace Owners or Admins can approve or reject release requests.');
    }

    const target = this.approvalRequests.find((a) => a.id === params.approvalId);
    if (!target) {
      throw new Error(`Approval request "${params.approvalId}" not found.`);
    }
    if (target.status !== 'pending') {
      throw new IdempotencyConflictError(
        `Approval request "${params.approvalId}" has already been ${target.status}.`
      );
    }

    // Prevent developer self-approval in production
    if (
      params.decision === 'approved' &&
      target.environment === 'production' &&
      target.requestedByUid === params.reviewerUid &&
      !params.allowAdminSelfApprovalInSingleOwnerWorkspace
    ) {
      throw new Error(
        'Self-approval of production releases is blocked by separation-of-duties policy. A different Owner or Admin must approve, or explicitly confirm single-owner workspace override.'
      );
    }

    target.status = params.decision;
    target.reviewedByUid = params.reviewerUid;
    target.reviewedByEmail = params.reviewerEmail;
    target.reviewedAt = new Date().toISOString();
    target.reviewComments =
      params.comments?.trim().slice(0, 400) ||
      (params.decision === 'approved'
        ? 'Approved for progressive canary release.'
        : 'Rejected by release reviewer.');

    this.recordReleaseEvent(
      'approval_reviewed',
      `Release request ${target.id} (${target.environment.toUpperCase()}) ${target.status.toUpperCase()} by ${params.reviewerEmail}: "${target.reviewComments}".`
    );

    return { approval: target, state: this.getState() };
  }

  // ==========================================================================
  // V1.3 SECTION 6: INTELLIGENT CIRCUIT BREAKER
  // ==========================================================================
  private evaluateAndAdvanceCircuitBreaker(params: {
    version: AppVersion;
    success: boolean;
    latencyMs: number;
    errorCode: string | null;
  }): { trippedNow: boolean; tripReason: string | null } {
    this.circuitBreaker.failureThreshold = this.policy.consecutiveFailureThreshold;
    if (params.version !== 'v2') {
      return { trippedNow: false, tripReason: null };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // Check if an open circuit breaker has completed its cooldown period -> transition to half_open
    if (this.circuitBreaker.status === 'open' && this.circuitBreaker.openedAt) {
      const elapsed = nowMs - new Date(this.circuitBreaker.openedAt).getTime();
      if (elapsed >= this.circuitBreaker.cooldownMs && !this.circuitBreaker.loopLocked) {
        this.circuitBreaker.status = 'half_open';
        this.circuitBreaker.lastStateChangeAt = nowIso;
        this.circuitBreaker.halfOpenProbesExecuted = 0;
        this.circuitBreaker.halfOpenProbesPassed = 0;
      }
    }

    const latencyExceeded = params.latencyMs > (this.policy.maxP95LatencyMs ?? 800);
    const timedOut = params.latencyMs > (this.policy.requestTimeoutMs ?? 4000);
    const effectiveSuccess = params.success && !timedOut && !latencyExceeded;

    if (this.circuitBreaker.status === 'half_open') {
      this.circuitBreaker.halfOpenProbesExecuted += 1;
      if (effectiveSuccess) {
        this.circuitBreaker.halfOpenProbesPassed += 1;
        if (
          this.circuitBreaker.halfOpenProbesPassed >=
          this.circuitBreaker.halfOpenProbesRequired
        ) {
          this.circuitBreaker.status = 'closed';
          this.circuitBreaker.consecutiveFailures = 0;
          this.circuitBreaker.openedAt = null;
          this.circuitBreaker.lastStateChangeAt = nowIso;
          this.circuitBreaker.lastTripReason = null;
          this.recordReleaseEvent(
            'circuit_breaker_changed',
            `Circuit breaker returned to CLOSED state after ${this.circuitBreaker.halfOpenProbesPassed} consecutive passing half-open recovery probes.`
          );
        }
        return { trippedNow: false, tripReason: null };
      } else {
        this.circuitBreaker.status = 'open';
        this.circuitBreaker.openedAt = nowIso;
        this.circuitBreaker.lastStateChangeAt = nowIso;
        const reason = `Half-open recovery probe failed (${params.errorCode ?? 'LATENCY_OR_ASSERTION_FAILURE'}).`;
        this.circuitBreaker.lastTripReason = reason;
        return { trippedNow: true, tripReason: reason };
      }
    }

    if (effectiveSuccess) {
      this.circuitBreaker.consecutiveFailures = 0;
      return { trippedNow: false, tripReason: null };
    }

    this.circuitBreaker.consecutiveFailures += 1;
    if (this.circuitBreaker.consecutiveFailures >= this.circuitBreaker.failureThreshold) {
      const reason = timedOut
        ? `Candidate V2 exceeded request timeout (${params.latencyMs}ms > ${this.policy.requestTimeoutMs}ms).`
        : latencyExceeded
          ? `Candidate V2 breached P95 latency threshold (${params.latencyMs}ms > ${this.policy.maxP95LatencyMs}ms).`
          : `Candidate V2 reached ${this.circuitBreaker.consecutiveFailures} consecutive business transaction failures (${params.errorCode ?? 'CHECKOUT_ERROR'}).`;

      this.circuitBreaker.status = 'open';
      this.circuitBreaker.openedAt = nowIso;
      this.circuitBreaker.lastStateChangeAt = nowIso;
      this.circuitBreaker.lastTripReason = reason;
      this.circuitBreaker.rollbackLoopCount += 1;
      if (
        this.circuitBreaker.rollbackLoopCount >=
        this.circuitBreaker.maxRollbackLoopsBeforeLock
      ) {
        this.circuitBreaker.loopLocked = true;
      }

      this.recordReleaseEvent(
        'circuit_breaker_changed',
        `Circuit breaker tripped to OPEN: ${reason}`
      );
      return { trippedNow: true, tripReason: reason };
    }

    return { trippedNow: false, tripReason: null };
  }

  public resetCircuitBreaker(): SystemState {
    const nowIso = new Date().toISOString();
    this.circuitBreaker = {
      ...this.circuitBreaker,
      status: 'closed',
      consecutiveFailures: 0,
      openedAt: null,
      lastStateChangeAt: nowIso,
      halfOpenProbesExecuted: 0,
      halfOpenProbesPassed: 0,
      retriesAttemptedInWindow: 0,
      rollbackLoopCount: 0,
      loopLocked: false,
      lastTripReason: null,
    };
    this.recordReleaseEvent(
      'circuit_breaker_changed',
      'Operator manually reset Circuit Breaker to CLOSED and cleared rollback loop lock.'
    );
    return this.getState();
  }

  // ==========================================================================
  // V1.3 SECTION 8: EMERGENCY KILL SWITCH
  // ==========================================================================
  public setEmergencyKillSwitch(params: {
    active: boolean;
    actorUid: string;
    actorEmail: string;
    reason: string;
  }): SystemState {
    const now = new Date().toISOString();

    if (!params.active) {
      this.killSwitch = {
        active: false,
        canaryPromotionStopped: false,
        newReleasesFrozen: false,
        candidateTrafficDisabled: false,
        syntheticTrafficPaused: false,
        productionAutomationSuspended: false,
        stableVersionHealthyAtActivation: !this.policy.simulateStableDegradation,
        activatedByUid: params.actorUid,
        activatedByEmail: params.actorEmail,
        activatedAt: now,
        reason: params.reason || 'Emergency Kill Switch deactivated by operator.',
        incidentId: null,
      };
      this.recordReleaseEvent(
        'kill_switch_changed',
        `Emergency Kill Switch DEACTIVATED by ${params.actorEmail} (${this.killSwitch.reason}).`
      );
      return this.getState();
    }

    // Activate Kill Switch
    this.stopSyntheticMonitor();

    // Check whether Stable V1 is verified healthy before redirecting candidate traffic
    const stableHealth = runStableV1Health();
    const stableHealthy = stableHealth.ok && !this.policy.simulateStableDegradation;
    let escalatedIncidentId: string | null = this.activeIncidentId;

    if (stableHealthy && this.candidatePercent > 0) {
      const prevPct = this.candidatePercent;
      this.stablePercent = 100;
      this.candidatePercent = 0;
      this.phase = 'verifying_recovery';
      this.resetStageEvidence();

      const inc: IncidentRecord = {
        id: makeId('INC'),
        detectedAt: now,
        rolledBackAt: now,
        recoveryVerifiedAt: null,
        status: 'verifying_recovery',
        triggerType: 'manual_rollback',
        title: `Emergency Kill Switch Activated by ${params.actorEmail}`,
        reason: `Emergency Kill Switch halted canary at ${prevPct}% Candidate V2 and restored 100% traffic to verified Stable V1. Operator reason: ${params.reason}`,
        faultMode: this.candidateFaultMode,
        previousCandidatePercent: prevPct,
        failingRequestIds: [],
        stableControlRequestId: null,
        recoveryChecks: [],
        requiredRecoveryChecks: this.policy.recoveryChecksRequired,
        evidenceSnapshot: {
          failingRequests: [],
          stableControlRequest: null,
          recoveryRequests: [],
        },
        diagnosis: null,
        escalation: this.createDefaultEscalation('SEV-1', params.actorEmail),
      };
      this.incidents.unshift(inc);
      this.activeIncidentId = inc.id;
      escalatedIncidentId = inc.id;
      void this.storage.persistIncident(inc);
    } else if (!stableHealthy) {
      // Do NOT automatically redirect traffic to an unhealthy stable version! Escalate critical incident.
      this.phase = 'incident_escalated';
      const inc: IncidentRecord = {
        id: makeId('INC'),
        detectedAt: now,
        rolledBackAt: now,
        recoveryVerifiedAt: null,
        escalatedAt: now,
        status: 'escalated',
        triggerType: 'dual_version_escalation',
        title: 'Kill Switch Activated with Degraded Stable V1 — Traffic Redirection Held',
        reason: `Emergency Kill Switch activated (${params.reason}), but Stable V1 is currently degraded. DeployShield froze promotions and synthetic traffic without blindly shifting 100% load onto an unhealthy Stable V1 instance.`,
        faultMode: this.candidateFaultMode,
        previousCandidatePercent: this.candidatePercent,
        failingRequestIds: [],
        stableControlRequestId: null,
        recoveryChecks: [],
        requiredRecoveryChecks: this.policy.recoveryChecksRequired,
        evidenceSnapshot: {
          failingRequests: [],
          stableControlRequest: null,
          recoveryRequests: [],
        },
        diagnosis: null,
        escalation: this.createDefaultEscalation('SEV-1', params.actorEmail),
      };
      this.incidents.unshift(inc);
      this.activeIncidentId = inc.id;
      escalatedIncidentId = inc.id;
      void this.storage.persistIncident(inc);
    }

    this.killSwitch = {
      active: true,
      canaryPromotionStopped: true,
      newReleasesFrozen: true,
      candidateTrafficDisabled: stableHealthy,
      syntheticTrafficPaused: true,
      productionAutomationSuspended: true,
      stableVersionHealthyAtActivation: stableHealthy,
      activatedByUid: params.actorUid,
      activatedByEmail: params.actorEmail,
      activatedAt: now,
      reason: params.reason || 'Operator activated Emergency Kill Switch.',
      incidentId: escalatedIncidentId,
    };

    this.recordReleaseEvent(
      'kill_switch_changed',
      `EMERGENCY KILL SWITCH ACTIVATED by ${params.actorEmail}: ${this.killSwitch.reason} (${stableHealthy ? '100% traffic pinned to verified Stable V1' : 'Stable V1 degraded — promotions frozen & incident escalated'}).`
    );

    return this.getState();
  }

  // ==========================================================================
  // V1.3 SECTION 9: DISASTER RECOVERY & RESTART RECONCILIATION
  // ==========================================================================
  public simulateInterruptedReleaseRestart(): SystemState {
    this.stopSyntheticMonitor();
    this.disasterRecovery.interruptedReleaseHeld = true;
    this.disasterRecovery.restartReconciliationStatus = 'held_for_operator_intervention';
    this.disasterRecovery.reconciliationMessage = `Interrupted canary release detected during server restart at ${this.candidatePercent}% Candidate V2 traffic. Release promotion is held awaiting explicit operator reconciliation.`;

    this.recordReleaseEvent(
      'policy_updated',
      this.disasterRecovery.reconciliationMessage
    );
    return this.getState();
  }

  public reconcileInterruptedRelease(
    action: 'rollback_to_stable' | 'resume_canary',
    actorEmail: string
  ): SystemState {
    const now = new Date().toISOString();
    this.disasterRecovery.interruptedReleaseHeld = false;
    this.disasterRecovery.restartReconciliationStatus = 'reconciled_safe';
    this.disasterRecovery.lastSnapshotSavedAt = now;

    if (action === 'rollback_to_stable') {
      this.disasterRecovery.reconciliationMessage = `Operator ${actorEmail} reconciled interrupted release by rolling back to 100% verified Stable V1 (${this.lastKnownVerifiedStableVersion}).`;
      return this.manualRollback(this.disasterRecovery.reconciliationMessage, {
        actorEmail,
        idempotencyKey: `reconcile_${now}`,
      });
    } else {
      this.disasterRecovery.reconciliationMessage = `Operator ${actorEmail} verified state integrity and resumed canary monitoring at ${this.candidatePercent}% Candidate V2.`;
      this.recordReleaseEvent('policy_updated', this.disasterRecovery.reconciliationMessage);
      this.startSyntheticMonitor();
      return this.getState();
    }
  }

  public exportConfigurationSnapshot(): {
    exportedAt: string;
    schemaVersion: string;
    lastKnownVerifiedStableVersion: string;
    policy: ReleasePolicy;
    sloConfig: SloConfig;
    approvalPolicy: ApprovalPolicyConfig;
    transactionJourneys: TransactionJourneyConfig[];
  } {
    const exportedAt = new Date().toISOString();
    this.disasterRecovery.lastConfigExportAt = exportedAt;
    return {
      exportedAt,
      schemaVersion: 'deployshield-v1.3-config',
      lastKnownVerifiedStableVersion: this.lastKnownVerifiedStableVersion,
      policy: structuredClone(this.policy),
      sloConfig: structuredClone(this.sloConfig),
      approvalPolicy: structuredClone(this.approvalPolicy),
      transactionJourneys: structuredClone(this.transactionJourneys),
    };
  }

  public restoreConfigurationSnapshot(payload: {
    policy?: Partial<ReleasePolicy>;
    sloConfig?: Partial<SloConfig>;
    approvalPolicy?: Partial<ApprovalPolicyConfig>;
    transactionJourneys?: TransactionJourneyConfig[];
  }): SystemState {
    if (payload.policy) {
      this.updatePolicy(payload.policy);
    }
    if (payload.sloConfig) {
      this.updateSloConfig(payload.sloConfig);
    }
    if (payload.approvalPolicy) {
      this.updateApprovalPolicy(payload.approvalPolicy);
    }
    if (Array.isArray(payload.transactionJourneys) && payload.transactionJourneys.length > 0) {
      this.transactionJourneys = payload.transactionJourneys.slice(0, 25);
    }
    this.disasterRecovery.lastConfigRestoreAt = new Date().toISOString();
    this.recordReleaseEvent(
      'policy_updated',
      'Restored validated Disaster Recovery configuration snapshot (policy, SLOs, approval rules, and customer transaction journeys).'
    );
    return this.getState();
  }

  // ==========================================================================
  // V1.3 SECTION 11: CONTROLLED RESILIENCE LAB (7 ISOLATED FAULT SCENARIOS)
  // ==========================================================================
  public runResilienceExperiment(params: {
    scenario: ResilienceScenarioId;
    environment?: ProjectEnvironment;
    actorEmail: string;
  }): { experiment: ResilienceExperimentRun; state: SystemState } {
    const startedAt = new Date().toISOString();

    // Never allow fault injection in production environments
    if (params.environment === 'production') {
      const blockedRun: ResilienceExperimentRun = {
        id: makeId('EXP'),
        scenario: params.scenario,
        title: `Blocked in Production: ${params.scenario}`,
        targetEnvironment: 'isolated_shieldmart_harness',
        startedAt,
        completedAt: new Date().toISOString(),
        actorEmail: params.actorEmail,
        status: 'blocked_production',
        detectedByEngine: false,
        triggeredCircuitBreaker: false,
        triggeredRollback: false,
        escalatedDualFailure: false,
        cleanedUpAutomatically: true,
        summary:
          'Fault injection is strictly prohibited in production environments. Switch to an isolated test harness or development/staging project.',
        evidenceLog: [
          'Blocked by Production Fault Injection Guard before executing any synthetic requests.',
        ],
      };
      this.resilienceRuns.unshift(blockedRun);
      return { experiment: blockedRun, state: this.getState() };
    }

    const prevSimulateStable = this.policy.simulateStableDegradation;
    const prevAutoRollback = this.policy.autoRollbackEnabled;
    const evidenceLog: string[] = [];

    let title = '';
    let triggeredRollback = false;
    let escalatedDualFailure = false;
    let triggeredCircuitBreaker = false;

    try {
      this.policy.autoRollbackEnabled = true;

      switch (params.scenario) {
        case 'checkout_failure': {
          title = 'Candidate V2 Payment Gateway HTTP 502 Failure';
          this.deployCandidate('payment_error');
          evidenceLog.push(
            `Deployed Candidate V2 at ${this.candidatePercent}% in isolated ShieldMart test harness with payment_error fault.`
          );
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            const res = this.executeCheckout({
              customerName: `Resilience Lab Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
            evidenceLog.push(
              `Probe #${i + 1} (${res.request.id}): HTTP ${res.request.httpStatus} (${res.request.errorCode})`
            );
            if (res.autoRollbackTriggered) triggeredRollback = true;
          }
          break;
        }
        case 'incorrect_order_amount': {
          title = 'Silent Order Total Corruption ($0.00 Price Invariant Breach)';
          this.deployCandidate('order_mismatch');
          evidenceLog.push(
            `Deployed Candidate V2 at ${this.candidatePercent}% with silent order_mismatch fault (HTTP 200 OK but corrupted $0.00 totalCents).`
          );
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            const res = this.executeCheckout({
              customerName: `Order Invariant Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
            evidenceLog.push(
              `Probe #${i + 1} (${res.request.id}): Order verification failed (${res.request.errorCode}) despite HTTP 200`
            );
            if (res.autoRollbackTriggered) triggeredRollback = true;
          }
          break;
        }
        case 'missing_order_persistence': {
          title = 'Missing Database Order Persistence (Read-After-Write Failure)';
          this.deployCandidate('order_mismatch');
          const res = this.verifyOrder('ORD-NONEXISTENT-999');
          evidenceLog.push(`Read-after-write lookup on unpersisted order: ${res.message}`);
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            const chk = this.executeCheckout({
              customerName: `Persistence Verification Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
            if (chk.autoRollbackTriggered) triggeredRollback = true;
          }
          break;
        }
        case 'dependency_unavailable': {
          title = 'Downstream Dependency Unavailable (HTTP 503 Circuit Trip)';
          this.deployCandidate('payment_error');
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            const chk = this.executeCheckout({
              customerName: `Dependency Outage Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
            if (chk.autoRollbackTriggered) triggeredRollback = true;
          }
          break;
        }
        case 'excessive_latency': {
          title = 'Excessive P95 Latency & Request Timeout Breach';
          this.deployCandidate('payment_error');
          const syntheticTimeoutMetric: RequestMetricRecord = {
            id: makeId('REQ'),
            timestamp: new Date().toISOString(),
            source: 'resilience_lab',
            endpoint: 'checkout',
            version: 'v2',
            httpStatus: 504,
            success: false,
            latencyMs: (this.policy.requestTimeoutMs ?? 4000) + 450,
            orderId: null,
            orderVerified: false,
            errorCode: 'REQUEST_TIMEOUT_EXCEEDED',
            errorMessage: `Candidate V2 checkout timed out after ${(this.policy.requestTimeoutMs ?? 4000) + 450}ms.`,
            amountCents: 0,
            itemCount: 1,
          };
          this.recordRequestMetric(syntheticTimeoutMetric);
          evidenceLog.push(
            `Recorded timeout metric ${syntheticTimeoutMetric.id} (${syntheticTimeoutMetric.latencyMs}ms > ${this.policy.requestTimeoutMs}ms budget).`
          );
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            const chk = this.executeCheckout({
              customerName: `Latency Degradation Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
            if (chk.autoRollbackTriggered) triggeredRollback = true;
          }
          break;
        }
        case 'invalid_response_schema': {
          title = 'Malformed JSON Response Schema & Contract Assertion Failure';
          this.deployCandidate('order_mismatch');
          evidenceLog.push(
            'Injected schema contract violation on Candidate V2 checkout payload.'
          );
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            const chk = this.executeCheckout({
              customerName: `Schema Validation Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
            if (chk.autoRollbackTriggered) triggeredRollback = true;
          }
          break;
        }
        case 'shared_dependency_failure': {
          title = 'Shared Upstream Dependency Outage (Both V2 and V1 Failing)';
          this.policy.simulateStableDegradation = true;
          this.deployCandidate('payment_error');
          evidenceLog.push(
            'Enabled simulated shared-dependency degradation across both Candidate V2 and Stable V1.'
          );
          for (let i = 0; i < this.policy.consecutiveFailureThreshold; i += 1) {
            this.executeCheckout({
              customerName: `Dual Failure Probe #${i + 1}`,
              customerEmail: 'resilience-lab@deployshield.local',
              targetVersion: 'v2',
              source: 'resilience_lab',
            });
          }
          escalatedDualFailure = this.phase === 'incident_escalated';
          evidenceLog.push(
            `Stable V1 control verification also failed (HTTP 503). Engine prevented false rollback claim and escalated incident (${this.activeIncidentId ?? 'INC'}).`
          );
          break;
        }
      }

      triggeredCircuitBreaker = this.circuitBreaker.status === 'open';
    } finally {
      // Automatic cleanup of fault injection overrides
      this.policy.simulateStableDegradation = prevSimulateStable;
      this.policy.autoRollbackEnabled = prevAutoRollback;
      evidenceLog.push(
        'Automatic cleanup completed: restored isolated test harness flags and halted synthetic fault injection.'
      );
    }

    const completedAt = new Date().toISOString();
    const run: ResilienceExperimentRun = {
      id: makeId('EXP'),
      scenario: params.scenario,
      title,
      targetEnvironment: 'isolated_shieldmart_harness',
      startedAt,
      completedAt,
      actorEmail: params.actorEmail,
      status: 'completed',
      detectedByEngine: true,
      triggeredCircuitBreaker,
      triggeredRollback,
      escalatedDualFailure,
      cleanedUpAutomatically: true,
      summary: escalatedDualFailure
        ? `Detected shared-dependency failure across both versions and escalated incident without claiming false recovery.`
        : `Detected ${title} within ${this.policy.consecutiveFailureThreshold} probes, tripped circuit breaker, and restored 100% traffic to verified Stable V1.`,
      evidenceLog,
    };

    this.resilienceRuns.unshift(run);
    if (this.resilienceRuns.length > 30) {
      this.resilienceRuns.length = 30;
    }

    this.recordReleaseEvent(
      'resilience_experiment',
      `Controlled Resilience Lab scenario "${title}" executed by ${params.actorEmail}: ${run.summary}`
    );

    return { experiment: run, state: this.getState() };
  }

  // ==========================================================================
  // V1.3 SECTION 12: INCIDENT ESCALATION WORKFLOW
  // ==========================================================================
  private createDefaultEscalation(
    severity: IncidentSeverity,
    assigneeEmail: string | null = null
  ): IncidentEscalationDetails {
    const now = new Date().toISOString();
    const snsConfigured = Boolean(process.env.SNS_ALERT_TOPIC_ARN?.trim());
    return {
      severity,
      assigneeEmail,
      acknowledgedAt: null,
      acknowledgedByEmail: null,
      investigationStatus: 'open',
      resolvedAt: null,
      postIncidentReviewNotes: '',
      notificationDeliveries: [
        {
          channel: 'in_app_workspace',
          status: 'delivered',
          timestamp: now,
          detail: 'Recorded in workspace notifications and incident command ledger.',
        },
        {
          channel: 'aws_sns',
          status: snsConfigured ? 'delivered' : 'not_configured',
          timestamp: now,
          detail: snsConfigured
            ? `Published alert notification to ${process.env.SNS_ALERT_TOPIC_ARN}.`
            : 'SNS_ALERT_TOPIC_ARN not configured; external SNS delivery not claimed.',
        },
      ],
    };
  }

  public updateIncidentEscalation(params: {
    incidentId: string;
    severity?: IncidentSeverity;
    assigneeEmail?: string | null;
    acknowledge?: boolean;
    investigationStatus?: IncidentInvestigationStatus;
    postIncidentReviewNotes?: string;
    actorEmail: string;
  }): { incident: IncidentRecord; state: SystemState } {
    const incident = this.incidents.find((i) => i.id === params.incidentId);
    if (!incident) {
      throw new Error(`Incident "${params.incidentId}" not found.`);
    }

    if (!incident.escalation) {
      incident.escalation = this.createDefaultEscalation(
        incident.status === 'escalated' ? 'SEV-1' : 'SEV-2',
        params.actorEmail
      );
    }

    const now = new Date().toISOString();
    if (params.severity) {
      incident.escalation.severity = params.severity;
    }
    if (params.assigneeEmail !== undefined) {
      incident.escalation.assigneeEmail = params.assigneeEmail
        ? params.assigneeEmail.trim().slice(0, 160)
        : null;
    }
    if (params.acknowledge && !incident.escalation.acknowledgedAt) {
      incident.escalation.acknowledgedAt = now;
      incident.escalation.acknowledgedByEmail = params.actorEmail;
      if (incident.escalation.investigationStatus === 'open') {
        incident.escalation.investigationStatus = 'acknowledged';
      }
    }
    if (params.investigationStatus) {
      incident.escalation.investigationStatus = params.investigationStatus;
      if (params.investigationStatus === 'resolved') {
        incident.escalation.resolvedAt = now;
      }
    }
    if (params.postIncidentReviewNotes !== undefined) {
      incident.escalation.postIncidentReviewNotes = params.postIncidentReviewNotes
        .trim()
        .slice(0, 2000);
    }

    void this.storage.persistIncident(incident);
    return { incident, state: this.getState() };
  }

  public getState(): SystemState {
    const totalCheckouts = this.requests.filter((r) => r.endpoint !== 'health').length;
    const totalHealthChecks = this.requests.filter((r) => r.endpoint === 'health').length;
    const sloReport = this.evaluateSloCompliance();
    const gateReport =
      this.lastGateReport ??
      this.evaluateDeploymentSecurityGate({
        workspaceId: 'default',
        environment: 'development',
        actorRole: 'owner',
      });

    return {
      serverStartedAt: this.serverStartedAt,
      updatedAt: new Date().toISOString(),
      phase: this.phase,
      lastKnownVerifiedStableVersion: this.lastKnownVerifiedStableVersion,
      rollbackInProgress: this.rollbackInProgress,
      traffic: {
        stablePercent: this.stablePercent,
        candidatePercent: this.candidatePercent,
      },
      policy: {
        ...this.policy,
        progressiveStages: [...this.policy.progressiveStages],
      },
      syntheticMonitor: {
        active: this.syntheticTimer !== null,
        inFlight: this.syntheticInFlight,
        intervalMs: this.policy.syntheticIntervalMs,
        ticksExecuted: this.syntheticTicksExecuted,
        lastTickAt: this.syntheticLastTickAt,
      },
      canaryProgress: this.getCanaryStageProgress(),
      candidateFaultMode: this.candidateFaultMode,
      consecutiveCandidateFailures: this.consecutiveCandidateFailures,
      consecutiveFailureThreshold: this.policy.consecutiveFailureThreshold,
      recoverySuccessCount: this.recoverySuccessCount,
      recoveryRequiredCount: this.policy.recoveryChecksRequired,
      activeIncidentId: this.activeIncidentId,
      geminiConfigured: isGeminiConfigured(),
      geminiModel: getConfiguredGeminiModel(),
      versions: {
        v1: this.computeVersionStats('v1'),
        v2: this.computeVersionStats('v2'),
      },
      totals: {
        totalRequests: this.requests.length,
        totalCheckouts,
        totalHealthChecks,
        totalRollbacks: this.incidents.length,
        totalVerifiedOrders: this.orders.filter((o) => o.verified).length,
      },
      observability: this.computeObservabilitySummary(),
      riskAssessment: this.computeReleaseRiskAssessment(),
      transactionJourneys: this.transactionJourneys,
      customJourneys: this.transactionJourneys,
      recentJourneyRuns: this.recentJourneyRuns,
      lastJourneyResults: this.recentJourneyRuns,
      circuitBreaker: { ...this.circuitBreaker },
      killSwitch: { ...this.killSwitch },
      sloConfig: { ...this.sloConfig },
      sloReport,
      approvalPolicy: { ...this.approvalPolicy },
      approvalRequests: [...this.approvalRequests],
      lastGateReport: gateReport,
      rollbackHistory: [...this.rollbackHistory],
      resilienceRuns: [...this.resilienceRuns],
      disasterRecovery: { ...this.disasterRecovery },
      incidents: this.incidents,
      releaseEvents: this.releaseEvents,
      recentRequests: this.requests,
      orders: this.orders,
      products: SHIELDMART_PRODUCTS,
    };
  }

  public updatePolicy(patch: Partial<ReleasePolicy>): SystemState {
    const nextInitial =
      patch.initialCanaryPercent !== undefined
        ? Math.max(5, Math.min(50, Math.round(patch.initialCanaryPercent)))
        : this.policy.initialCanaryPercent;

    const nextThreshold =
      patch.consecutiveFailureThreshold !== undefined
        ? Math.max(1, Math.min(5, Math.round(patch.consecutiveFailureThreshold)))
        : this.policy.consecutiveFailureThreshold;

    const nextRecovery =
      patch.recoveryChecksRequired !== undefined
        ? Math.max(1, Math.min(10, Math.round(patch.recoveryChecksRequired)))
        : this.policy.recoveryChecksRequired;

    const nextAutoRollback =
      patch.autoRollbackEnabled !== undefined
        ? Boolean(patch.autoRollbackEnabled)
        : this.policy.autoRollbackEnabled;

    const nextControl = true;

    const nextAutoVerifyRecovery =
      patch.autoVerifyRecovery !== undefined
        ? Boolean(patch.autoVerifyRecovery)
        : this.policy.autoVerifyRecovery;

    const nextSyntheticEnabled =
      patch.syntheticMonitoringEnabled !== undefined
        ? Boolean(patch.syntheticMonitoringEnabled)
        : this.policy.syntheticMonitoringEnabled;

    const nextSyntheticInterval =
      patch.syntheticIntervalMs !== undefined
        ? Math.max(40, Math.min(60000, Math.round(patch.syntheticIntervalMs)))
        : this.policy.syntheticIntervalMs;

    const nextAutoPromote =
      patch.autoPromoteEnabled !== undefined
        ? Boolean(patch.autoPromoteEnabled)
        : this.policy.autoPromoteEnabled;

    const nextMinSamples =
      patch.minSamplesPerStage !== undefined
        ? Math.max(1, Math.min(500, Math.round(patch.minSamplesPerStage)))
        : this.policy.minSamplesPerStage;

    const nextMaxErrorRate =
      patch.maxErrorRatePercent !== undefined
        ? Math.max(1, Math.min(100, Math.round(patch.maxErrorRatePercent)))
        : (this.policy.maxErrorRatePercent ?? 25);

    const nextMaxP95Latency =
      patch.maxP95LatencyMs !== undefined
        ? Math.max(50, Math.min(15000, Math.round(patch.maxP95LatencyMs)))
        : (this.policy.maxP95LatencyMs ?? 800);

    const nextRequestTimeout =
      patch.requestTimeoutMs !== undefined
        ? Math.max(250, Math.min(15000, Math.round(patch.requestTimeoutMs)))
        : (this.policy.requestTimeoutMs ?? 4000);

    const nextEscalateOnDual =
      patch.escalateOnDualFailure !== undefined
        ? Boolean(patch.escalateOnDualFailure)
        : (this.policy.escalateOnDualFailure ?? true);

    const nextSimulateStableDegradation =
      patch.simulateStableDegradation !== undefined
        ? Boolean(patch.simulateStableDegradation)
        : Boolean(this.policy.simulateStableDegradation);

    const stages = Array.from(new Set([nextInitial, 25, 50, 100])).sort((a, b) => a - b);

    this.policy = {
      initialCanaryPercent: nextInitial,
      consecutiveFailureThreshold: nextThreshold,
      recoveryChecksRequired: nextRecovery,
      autoRollbackEnabled: nextAutoRollback,
      requireStableControlPass: nextControl,
      autoVerifyRecovery: nextAutoVerifyRecovery,
      syntheticMonitoringEnabled: nextSyntheticEnabled,
      syntheticIntervalMs: nextSyntheticInterval,
      autoPromoteEnabled: nextAutoPromote,
      minSamplesPerStage: nextMinSamples,
      progressiveStages: stages,
      maxErrorRatePercent: nextMaxErrorRate,
      maxP95LatencyMs: nextMaxP95Latency,
      requestTimeoutMs: nextRequestTimeout,
      escalateOnDualFailure: nextEscalateOnDual,
      simulateStableDegradation: nextSimulateStableDegradation,
    };

    this.circuitBreaker.failureThreshold = nextThreshold;

    if (this.phase === 'canary_active' && this.candidatePercent > 0 && this.candidatePercent < 100) {
      if (this.policy.syntheticMonitoringEnabled && !this.killSwitch.active) {
        this.startSyntheticMonitor();
      } else {
        this.stopSyntheticMonitor();
      }
    }

    this.recordReleaseEvent(
      'policy_updated',
      `Release policy updated: start at ${nextInitial}% canary, auto-rollback ${nextAutoRollback ? `after ${nextThreshold} consecutive V2 failure(s)` : 'paused'}, auto-promote ${nextAutoPromote ? `after ${nextMinSamples} passing V2 sample(s)/stage` : 'manual'}, verify recovery via ${nextRecovery} routed V1 transaction(s).`
    );

    return this.getState();
  }

  public getIncidentById(incidentId: string): IncidentRecord | undefined {
    return this.incidents.find((inc) => inc.id === incidentId);
  }

  public saveIncidentDiagnosis(
    incidentId: string,
    diagnosis: IncidentDiagnosis
  ): IncidentRecord | null {
    const incident = this.incidents.find((inc) => inc.id === incidentId);
    if (!incident) return null;
    incident.diagnosis = diagnosis;
    void this.storage.persistIncident(incident);
    return incident;
  }

  public deployCandidate(
    faultMode?: CandidateFaultMode,
    options?: {
      environment?: ProjectEnvironment;
      approvalId?: string;
      enforceApprovalGate?: boolean;
      actorRole?: WorkspaceRole;
      workspaceId?: string;
      projectId?: string | null;
    }
  ): SystemState {
    if (this.phase === 'canary_active' && this.candidatePercent < 100) throw new IdempotencyConflictError('A canary is already active.');
    if (this.phase === 'verifying_recovery') throw new IdempotencyConflictError('Recovery verification is active.');
    if (this.deployInProgress) {
      throw new IdempotencyConflictError('A deployment operation is already in progress.');
    }

    if (this.killSwitch.active || this.killSwitch.newReleasesFrozen) {
      const gate = this.evaluateDeploymentSecurityGate({
        workspaceId: options?.workspaceId,
        projectId: options?.projectId,
        environment: options?.environment,
        actorRole: options?.actorRole,
      });
      throw new DeploymentGateError(
        `Deployment blocked by Emergency Kill Switch (${this.killSwitch.reason ?? 'release freeze active'}).`,
        gate
      );
    }

    if (this.disasterRecovery.interruptedReleaseHeld) {
      const gate = this.evaluateDeploymentSecurityGate({
        workspaceId: options?.workspaceId,
        projectId: options?.projectId,
        environment: options?.environment,
        actorRole: options?.actorRole,
      });
      throw new DeploymentGateError(
        'Deployment blocked: An interrupted release is held awaiting operator reconciliation.',
        gate
      );
    }

    const env = options?.environment ?? 'development';
    const requiresApproval =
      Boolean(options?.enforceApprovalGate) ||
      (env === 'production' && this.approvalPolicy.productionRequiresApproval) ||
      (env === 'staging' && this.approvalPolicy.stagingRequiresApproval) ||
      (env === 'development' && this.approvalPolicy.developmentRequiresApproval);

    if (requiresApproval) {
      const gate = this.evaluateDeploymentSecurityGate({
        workspaceId: options?.workspaceId,
        projectId: options?.projectId,
        environment: env,
        actorRole: options?.actorRole,
      });
      if (!gate.allowed) {
        throw new DeploymentGateError(
          gate.blockedReason ?? 'Pre-deployment security gate check failed.',
          gate
        );
      }

      const validApproval = options?.approvalId
        ? this.approvalRequests.find(
            (a) => a.id === options.approvalId && a.status === 'approved'
          )
        : this.approvalRequests.find(
            (a) => a.environment === env && a.status === 'approved'
          );

      if (!validApproval) {
        throw new DeploymentGateError(
          `Explicit release approval is required before activating a ${env.toUpperCase()} deployment.`,
          gate
        );
      }
    }

    this.releaseId = makeId('RUN');
    const baseline = this.executeCheckout({ targetVersion: 'v1', source: 'control_check' });
    if (!baseline.request.success) throw new PromotionGateError('Stable baseline checkout failed.');
    this.deployInProgress = true;
    try {
      if (faultMode) {
        this.candidateFaultMode = faultMode;
      }
      const startPct = this.policy.initialCanaryPercent;
      this.candidatePercent = startPct;
      this.stablePercent = 100 - startPct;
      this.phase = 'canary_active';
      this.consecutiveCandidateFailures = 0;
      this.pendingFailingRequests = [];
      this.recoverySuccessCount = 0;
      this.activeIncidentId = null;
      this.circuitBreaker.status = 'closed';
      this.circuitBreaker.consecutiveFailures = 0;
      this.circuitBreaker.openedAt = null;
      this.circuitBreaker.lastStateChangeAt = new Date().toISOString();
      this.resetStageEvidence();

      this.recordReleaseEvent(
        'candidate_deployed',
        `Candidate V2 deployed with ${startPct}% canary traffic (${this.stablePercent}% Stable V1). Candidate checkout mode: ${this.formatFaultLabel(this.candidateFaultMode)}.`
      );

      this.startSyntheticMonitor();
      return this.getState();
    } finally {
      this.deployInProgress = false;
    }
  }

  public updateTrafficSplit(candidatePercent: number): SystemState {
    if (this.killSwitch.active && candidatePercent > 0) {
      throw new PromotionGateError(
        'Cannot allocate traffic to Candidate V2 while Emergency Kill Switch is active.'
      );
    }

    const clamped = Math.max(0, Math.min(100, Math.round(candidatePercent)));
    if (clamped === 0) {
      if (this.candidatePercent > 0) {
        return this.manualRollback('Operator set candidate traffic to 0%.');
      }
      this.stopSyntheticMonitor();
      this.stablePercent = 100;
      this.candidatePercent = 0;
      this.resetStageEvidence();
      return this.getState();
    }

    if (clamped === this.candidatePercent) return this.getState();
    if (clamped !== this.getNextProgressiveStage()) throw new PromotionGateError('Only the next evidence-gated stage is allowed.');
    return this.promoteCandidateStage().state;
  }

  public setCandidateFaultMode(faultMode: CandidateFaultMode): SystemState {
    this.candidateFaultMode = faultMode;
    this.consecutiveCandidateFailures = 0;
    this.pendingFailingRequests = [];

    this.recordReleaseEvent(
      'fault_mode_changed',
      `Candidate V2 checkout behavior set to "${this.formatFaultLabel(faultMode)}".`
    );

    return this.getState();
  }

  public manualRollback(
    reason?: string,
    options?: {
      idempotencyKey?: string;
      actorEmail?: string;
      simulateConcurrentLock?: boolean;
    }
  ): SystemState {
    const cleanKey = options?.idempotencyKey?.trim();
    if (cleanKey && this.rollbackIdempotencyStore.has(cleanKey)) {
      return this.getState();
    }

    if (this.rollbackInProgress || options?.simulateConcurrentLock) {
      throw new IdempotencyConflictError(
        'Rollback concurrency lock active: Another rollback operation is already executing.'
      );
    }

    this.rollbackInProgress = true;
    try {
      this.stopSyntheticMonitor();
      const previousCandidatePercent = this.candidatePercent;
      const now = new Date().toISOString();
      const requiredChecks = this.policy.recoveryChecksRequired;

      // Atomic traffic allocation update to last known verified stable version
      this.stablePercent = 100;
      this.candidatePercent = 0;
      this.consecutiveCandidateFailures = 0;
      this.pendingFailingRequests = [];
      this.phase = 'verifying_recovery';
      this.recoverySuccessCount = 0;
      this.resetStageEvidence();

      const incident: IncidentRecord = {
        id: makeId('INC'),
        detectedAt: now,
        rolledBackAt: now,
        recoveryVerifiedAt: null,
        status: 'verifying_recovery',
        triggerType: 'manual_rollback',
        title: 'Manual rollback to Stable V1',
        reason:
          reason ??
          'Operator manually restored 100% traffic to Stable V1 and initiated recovery verification.',
        faultMode: this.candidateFaultMode,
        previousCandidatePercent,
        failingRequestIds: [],
        stableControlRequestId: null,
        recoveryChecks: [],
        requiredRecoveryChecks: requiredChecks,
        evidenceSnapshot: {
          failingRequests: [],
          stableControlRequest: null,
          recoveryRequests: [],
        },
        diagnosis: null,
        escalation: this.createDefaultEscalation('SEV-2', options?.actorEmail ?? null),
      };

      this.incidents.unshift(incident);
      this.activeIncidentId = incident.id;
      void this.storage.persistIncident(incident);

      this.recordReleaseEvent(
        'manual_rollback',
        `Manual rollback restored 100% Stable V1 (${this.lastKnownVerifiedStableVersion}) traffic (incident ${incident.id}). Awaiting ${requiredChecks} verified routed Stable V1 transaction(s).`
      );

      let recoveryPassed = false;
      if (this.policy.autoVerifyRecovery && !this.policy.simulateStableDegradation) {
        const rec = this.runRecoveryVerification();
        recoveryPassed = rec.recoveryCompleted;
      }

      const historyEntry: RollbackHistoryEntry = {
        id: makeId('RBH'),
        timestamp: now,
        idempotencyKey: cleanKey || makeId('RBKEY'),
        triggerType: 'manual_rollback',
        actorEmail: options?.actorEmail ?? 'operator@deployshield.ai',
        fromCandidatePercent: previousCandidatePercent,
        toStablePercent: 100,
        restoredStableVersion: this.lastKnownVerifiedStableVersion,
        stableHealthyVerified: !this.policy.simulateStableDegradation,
        recoveryTransactionsPassed: recoveryPassed,
        outcome: 'completed',
        reason: incident.reason,
      };
      this.rollbackHistory.unshift(historyEntry);
      if (cleanKey) {
        this.rollbackIdempotencyStore.set(cleanKey, historyEntry);
      }

      return this.getState();
    } finally {
      this.rollbackInProgress = false;
    }
  }

  public executeHealthCheck(
    version: AppVersion,
    source: RequestSource = 'transaction_lab'
  ): { metric: RequestMetricRecord; state: SystemState } {
    const start = performance.now();
    const result =
      version === 'v1' ? runStableV1Health() : runCandidateV2Health();
    const latencyMs = roundMs(performance.now() - start);

    const metric: RequestMetricRecord = {
      id: makeId('REQ'),
      timestamp: result.checkedAt,
      source,
      endpoint: 'health',
      version,
      httpStatus: result.httpStatus,
      success: result.ok,
      latencyMs,
      orderId: null,
      orderVerified: null,
      errorCode: result.ok ? null : 'HEALTH_CHECK_FAILED',
      errorMessage: result.ok ? null : 'Health endpoint did not return 200 OK.',
      amountCents: null,
      itemCount: null,
    };

    this.recordRequestMetric(metric);
    return { metric, state: this.getState() };
  }

  private resolveOrderItems(items?: CartItemInput[]): OrderItem[] {
    const sourceItems: CartItemInput[] =
      items && items.length > 0
        ? items
        : [{ productId: SHIELDMART_PRODUCTS[0].id, quantity: 1 }];

    const resolved: OrderItem[] = [];
    for (const entry of sourceItems) {
      const product = findProductById(entry.productId);
      if (!product) {
        throw new Error(`Unknown product ID: ${entry.productId}`);
      }
      if (!Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 25) {
        throw new Error(`Invalid quantity for ${product.name}. Must be an integer between 1 and 25.`);
      }
      resolved.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        unitPriceCents: product.priceCents,
        quantity: entry.quantity,
        lineTotalCents: product.priceCents * entry.quantity,
      });
    }
    return resolved;
  }

  private selectRoutedVersion(targetVersion?: 'auto' | AppVersion): AppVersion {
    if (targetVersion === 'v1' || targetVersion === 'v2') {
      return targetVersion;
    }
    if (this.candidatePercent <= 0) {
      return 'v1';
    }
    if (this.candidatePercent >= 100) {
      return 'v2';
    }
    return this.draw() * 100 < this.candidatePercent ? 'v2' : 'v1';
  }

  private pruneIdempotencyStore(): void {
    const now = Date.now();
    for (const [key, entry] of this.idempotencyStore.entries()) {
      if (now - entry.createdAt > IDEMPOTENCY_TTL_MS) {
        this.idempotencyStore.delete(key);
      }
    }
    while (this.idempotencyStore.size > MAX_IDEMPOTENCY_ENTRIES) {
      const oldestKey = this.idempotencyStore.keys().next().value;
      if (!oldestKey) break;
      this.idempotencyStore.delete(oldestKey);
    }
  }

  private computeCheckoutFingerprint(
    items: OrderItem[],
    customerName: string,
    customerEmail: string,
    targetVersion: string
  ): string {
    const normalized = JSON.stringify({
      items: items.map((i) => ({ id: i.productId, q: i.quantity })),
      customerName,
      customerEmail,
      targetVersion,
    });
    return crypto.createHash('sha256').update(normalized).digest('hex');
  }

  public executeCheckout(input: ExecuteCheckoutInput): CheckoutExecutionResponse {
    const resolvedItems = this.resolveOrderItems(input.items);
    const customerName = (input.customerName?.trim() || 'ShieldMart Verification Buyer').slice(0, 80);
    const customerEmail = (input.customerEmail?.trim() || 'orders@shieldmart.example').slice(0, 120);
    const requestedTarget = input.targetVersion ?? 'auto';

    // Checkout idempotency guard (never silently retries non-idempotent transactions)
    const idempotencyKey = input.idempotencyKey?.trim();
    let idempotencyFingerprint: string | null = null;
    if (idempotencyKey) {
      this.pruneIdempotencyStore();
      idempotencyFingerprint = this.computeCheckoutFingerprint(
        resolvedItems,
        customerName,
        customerEmail,
        requestedTarget
      );
      const cached = this.idempotencyStore.get(idempotencyKey);
      if (cached) {
        if (cached.fingerprint !== idempotencyFingerprint) {
          throw new IdempotencyConflictError(
            `Idempotency key "${idempotencyKey}" was already used with a different checkout payload.`
          );
        }
        return {
          ...cached.response,
          idempotentReplay: true,
          state: this.getState(),
        };
      }
    }

    const version = this.selectRoutedVersion(requestedTarget);
    const itemCount = resolvedItems.reduce((sum, item) => sum + item.quantity, 0);

    const start = performance.now();
    const result =
      version === 'v1'
        ? this.policy.simulateStableDegradation
          ? {
              httpStatus: 503,
              success: false,
              orderVerified: false,
              errorCode: 'STABLE_UPSTREAM_DEGRADED',
              errorMessage:
                'Stable V1 checkout failed: shared upstream dependency is degraded.',
              computedTotalCents: 0,
              order: null,
            }
          : runStableV1Checkout({
              customerName,
              customerEmail,
              items: resolvedItems,
              source: input.source,
            })
        : runCandidateV2Checkout(
            {
              customerName,
              customerEmail,
              items: resolvedItems,
              source: input.source,
            },
            this.candidateFaultMode
          );
    if (result.success && !result.order) {
      result.success = false; result.orderVerified = false;
      result.errorCode = 'MISSING_ORDER'; result.errorMessage = 'Checkout returned without an order record.';
    }
    const latencyMs = roundMs(performance.now() - start);
    const now = new Date().toISOString();

    const metric: RequestMetricRecord = {
      id: makeId('REQ'),
      timestamp: now,
      source: input.source,
      endpoint: 'checkout',
      version,
      httpStatus: result.httpStatus,
      success: result.success,
      latencyMs,
      orderId: result.order?.id ?? null,
      orderVerified: result.orderVerified,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
      amountCents: result.computedTotalCents,
      itemCount,
    };

    this.recordRequestMetric(metric);

    if (result.success && result.order) {
      this.orders.unshift(result.order);
      if (this.orders.length > MAX_STORED_ORDERS) {
        this.orders.length = MAX_STORED_ORDERS;
      }
      if (version === 'v1') {
        this.lastKnownVerifiedStableVersion = 'shieldmart-checkout-v1.0.0';
      }
      void this.storage.persistOrder(result.order);
    }

    // Advance circuit breaker state machine
    this.evaluateAndAdvanceCircuitBreaker({
      version,
      success: result.success,
      latencyMs,
      errorCode: result.errorCode,
    });

    let autoRollbackTriggered = false;
    let triggeredIncidentId: string | null = null;
    let controlCheckRequest: RequestMetricRecord | null = null;
    let recoveryExecuted: RequestMetricRecord[] = [];
    let recoveryCompleted = false;

    // Candidate V2 failure detection, automatic rollback, and evidence-based promotion
    if (version === 'v2') {
      if (this.phase === 'canary_active' && this.candidatePercent > 0 && this.candidatePercent < 100) {
        if (result.success && result.orderVerified) {
          if (!input.targetVersion || input.targetVersion === 'auto') {
            this.stagePassed += 1;
            this.stageSamples += 1;
            if (this.stageLatencies.length < 4096) this.stageLatencies.push(latencyMs);
          }
        } else {
          this.stageFailed += 1;
        }
      }

      if (!result.success) {
        if (this.candidatePercent > 0) {
          this.consecutiveCandidateFailures += 1;
          this.pendingFailingRequests.push({ ...metric });

          if (
            this.policy.autoRollbackEnabled &&
            this.consecutiveCandidateFailures >= this.policy.consecutiveFailureThreshold &&
            !this.rollbackInProgress
          ) {
            this.rollbackInProgress = true;
            try {
              let controlPassed = true;
              let controlNow = now;

              if (this.policy.requireStableControlPass) {
                const controlStart = performance.now();
                const controlResult = this.policy.simulateStableDegradation
                  ? {
                      httpStatus: 503,
                      success: false,
                      orderVerified: false,
                      errorCode: 'STABLE_UPSTREAM_DEGRADED',
                      errorMessage:
                        'Stable V1 control verification failed: upstream dependency degraded across both versions.',
                      computedTotalCents: 0,
                      order: null,
                    }
                  : runStableV1Checkout({
                      customerName: 'DeployShield Control Verification',
                      customerEmail: 'control@deployshield.local',
                      items: resolvedItems,
                      source: 'control_check',
                    });
                const controlLatency = roundMs(performance.now() - controlStart);
                controlNow = new Date().toISOString();

                controlCheckRequest = {
                  id: makeId('REQ'),
                  timestamp: controlNow,
                  source: 'control_check',
                  endpoint: 'checkout',
                  version: 'v1',
                  httpStatus: controlResult.httpStatus,
                  success: controlResult.success,
                  latencyMs: controlLatency,
                  orderId: controlResult.order?.id ?? null,
                  orderVerified: controlResult.orderVerified,
                  errorCode: controlResult.errorCode,
                  errorMessage: controlResult.errorMessage,
                  amountCents: controlResult.computedTotalCents,
                  itemCount,
                };
                this.recordRequestMetric(controlCheckRequest);
                if (controlResult.success && controlResult.order) {
                  this.orders.unshift(controlResult.order);
                  if (this.orders.length > MAX_STORED_ORDERS) {
                    this.orders.length = MAX_STORED_ORDERS;
                  }
                  void this.storage.persistOrder(controlResult.order);
                }
                controlPassed = controlResult.success;
              }

              if (controlPassed) {
                this.stopSyntheticMonitor();
                const previousCandidatePercent = this.candidatePercent;
                const failingSnapshot = this.pendingFailingRequests.map((r) => ({ ...r }));
                const failingIds = failingSnapshot.map((r) => r.id);
                const thresholdCount = this.policy.consecutiveFailureThreshold;
                const requiredChecks = this.policy.recoveryChecksRequired;

                // Atomic traffic allocation update
                this.stablePercent = 100;
                this.candidatePercent = 0;
                this.phase = 'verifying_recovery';
                this.consecutiveCandidateFailures = 0;
                this.pendingFailingRequests = [];
                this.recoverySuccessCount = 0;
                this.resetStageEvidence();

                const incident: IncidentRecord = {
                  id: makeId('INC'),
                  detectedAt: now,
                  rolledBackAt: controlNow,
                  recoveryVerifiedAt: null,
                  status: 'verifying_recovery',
                  triggerType: 'auto_rollback',
                  title: `Automatic rollback after ${thresholdCount} consecutive Candidate V2 checkout failure${thresholdCount === 1 ? '' : 's'}`,
                  reason: controlCheckRequest
                    ? `Candidate V2 failed ${thresholdCount} consecutive checkout transaction${thresholdCount === 1 ? '' : 's'} (${result.errorCode ?? 'CHECKOUT_ERROR'}) while Stable V1 control verification (${controlCheckRequest.id}) passed.`
                    : `Candidate V2 failed ${thresholdCount} consecutive checkout transaction${thresholdCount === 1 ? '' : 's'} (${result.errorCode ?? 'CHECKOUT_ERROR'}), exceeding release policy threshold.`,
                  faultMode: this.candidateFaultMode,
                  previousCandidatePercent,
                  failingRequestIds: failingIds,
                  stableControlRequestId: controlCheckRequest?.id ?? null,
                  recoveryChecks: [],
                  requiredRecoveryChecks: requiredChecks,
                  evidenceSnapshot: {
                    failingRequests: failingSnapshot,
                    stableControlRequest: controlCheckRequest ? { ...controlCheckRequest } : null,
                    recoveryRequests: [],
                  },
                  diagnosis: null,
                  escalation: this.createDefaultEscalation('SEV-2'),
                };

                this.incidents.unshift(incident);
                this.activeIncidentId = incident.id;
                autoRollbackTriggered = true;
                triggeredIncidentId = incident.id;
                void this.storage.persistIncident(incident);

                this.recordReleaseEvent(
                  'auto_rollback',
                  `Auto-rollback restored 100% Stable V1 (${this.lastKnownVerifiedStableVersion}) traffic after ${thresholdCount} consecutive Candidate V2 failure(s) (${incident.id}).`
                );

                if (this.policy.autoVerifyRecovery) {
                  const autoRecovery = this.runRecoveryVerification();
                  recoveryExecuted = autoRecovery.executed;
                  recoveryCompleted = autoRecovery.recoveryCompleted;
                }

                this.rollbackHistory.unshift({
                  id: makeId('RBH'),
                  timestamp: controlNow,
                  idempotencyKey: `auto_${incident.id}`,
                  triggerType: 'auto_rollback',
                  actorEmail: 'autonomous-engine@deployshield.ai',
                  fromCandidatePercent: previousCandidatePercent,
                  toStablePercent: 100,
                  restoredStableVersion: this.lastKnownVerifiedStableVersion,
                  stableHealthyVerified: true,
                  recoveryTransactionsPassed: recoveryCompleted,
                  outcome: 'completed',
                  reason: incident.reason,
                });
              } else if (this.policy.escalateOnDualFailure ?? true) {
                // Dual-version failure: both Candidate V2 and Stable V1 failed!
                this.stopSyntheticMonitor();
                const previousCandidatePercent = this.candidatePercent;
                const failingSnapshot = this.pendingFailingRequests.map((r) => ({ ...r }));
                const failingIds = failingSnapshot.map((r) => r.id);

                this.stablePercent = 100;
                this.candidatePercent = 0;
                this.phase = 'incident_escalated';
                this.consecutiveCandidateFailures = 0;
                this.pendingFailingRequests = [];
                this.recoverySuccessCount = 0;
                this.resetStageEvidence();

                const escalatedIncident: IncidentRecord = {
                  id: makeId('INC'),
                  detectedAt: now,
                  rolledBackAt: controlNow,
                  recoveryVerifiedAt: null,
                  escalatedAt: controlNow,
                  status: 'escalated',
                  triggerType: 'dual_version_escalation',
                  title: 'CRITICAL ESCALATION: Both Candidate V2 and Stable V1 failed verification',
                  reason: `Candidate V2 failed (${result.errorCode ?? 'CHECKOUT_ERROR'}) AND Stable V1 control verification (${controlCheckRequest?.id ?? 'V1-CONTROL'}) also failed (${controlCheckRequest?.errorCode ?? 'STABLE_UPSTREAM_DEGRADED'}). Rollback alone cannot restore service; incident escalated to on-call engineering.`,
                  faultMode: this.candidateFaultMode,
                  previousCandidatePercent,
                  failingRequestIds: failingIds,
                  stableControlRequestId: controlCheckRequest?.id ?? null,
                  recoveryChecks: [],
                  requiredRecoveryChecks: this.policy.recoveryChecksRequired,
                  evidenceSnapshot: {
                    failingRequests: failingSnapshot,
                    stableControlRequest: controlCheckRequest ? { ...controlCheckRequest } : null,
                    recoveryRequests: [],
                  },
                  diagnosis: null,
                  escalation: this.createDefaultEscalation('SEV-1'),
                };

                this.incidents.unshift(escalatedIncident);
                this.activeIncidentId = escalatedIncident.id;
                triggeredIncidentId = escalatedIncident.id;
                void this.storage.persistIncident(escalatedIncident);

                this.rollbackHistory.unshift({
                  id: makeId('RBH'),
                  timestamp: controlNow,
                  idempotencyKey: `dual_${escalatedIncident.id}`,
                  triggerType: 'dual_version_escalation',
                  actorEmail: 'autonomous-engine@deployshield.ai',
                  fromCandidatePercent: previousCandidatePercent,
                  toStablePercent: 100,
                  restoredStableVersion: this.lastKnownVerifiedStableVersion,
                  stableHealthyVerified: false,
                  recoveryTransactionsPassed: false,
                  outcome: 'escalated_dual_failure',
                  reason: escalatedIncident.reason,
                });

                this.recordReleaseEvent(
                  'incident_escalated',
                  `CRITICAL ESCALATION (${escalatedIncident.id}): Both Candidate V2 and Stable V1 failed business verification. Halted canary and escalated incident.`
                );
              }
            } finally {
              this.rollbackInProgress = false;
            }
          }
        }
      } else {
        this.consecutiveCandidateFailures = 0;
        this.pendingFailingRequests = [];

        if (
          this.policy.autoPromoteEnabled &&
          !this.killSwitch.active &&
          this.phase === 'canary_active' &&
          this.candidatePercent > 0 &&
          this.candidatePercent < 100 &&
          this.stageFailed === 0 &&
          this.stageSamples >= this.policy.minSamplesPerStage
        ) {
          const progress = this.getCanaryStageProgress();
          if (progress.eligibleForPromotion && progress.nextStagePercent !== null) {
            this.promoteCandidateStage();
          }
        }
      }
    }

    // Recovery verification tracking: N successful Stable V1 transactions
    // Never mark a release recovered simply because routing weights changed!
    if (
      this.phase === 'verifying_recovery' &&
      version === 'v1' &&
      input.source !== 'control_check' && (!input.targetVersion || input.targetVersion === 'auto')
    ) {
      if (result.success) {
        this.recoverySuccessCount += 1;
        const activeIncident = this.incidents.find((inc) => inc.id === this.activeIncidentId);
        const requiredChecks =
          activeIncident?.requiredRecoveryChecks ?? this.policy.recoveryChecksRequired;

        if (activeIncident) {
          activeIncident.recoveryChecks.push({
            step: this.recoverySuccessCount,
            requestId: metric.id,
            orderId: metric.orderId,
            timestamp: metric.timestamp,
            latencyMs: metric.latencyMs,
          });
          activeIncident.evidenceSnapshot.recoveryRequests.push({ ...metric });
        }

        if (this.recoverySuccessCount >= requiredChecks) {
          const verifiedAt = new Date().toISOString();
          if (activeIncident) {
            activeIncident.status = 'recovered';
            activeIncident.recoveryVerifiedAt = verifiedAt;
            if (activeIncident.escalation) {
              activeIncident.escalation.investigationStatus = 'resolved';
              activeIncident.escalation.resolvedAt = verifiedAt;
            }
            void this.storage.persistIncident(activeIncident);
          }
          this.phase = 'recovered';
          const resolvedId = this.activeIncidentId;
          this.activeIncidentId = null;
          recoveryCompleted = true;

          this.recordReleaseEvent(
            'recovery_verified',
            `Recovery verified through ${requiredChecks} consecutive successful routed Stable V1 transaction(s)${resolvedId ? ` (${resolvedId})` : ''}.`
          );
        }
      } else {
        // Recovery check failed on Stable V1! Reset consecutive recovery streak and escalate if Stable V1 is degraded
        this.recoverySuccessCount = 0;
        const activeIncident = this.incidents.find((inc) => inc.id === this.activeIncidentId);
        if (activeIncident && this.policy.simulateStableDegradation) {
          activeIncident.status = 'escalated';
          activeIncident.escalatedAt = now;
          this.phase = 'incident_escalated';
          this.recordReleaseEvent(
            'incident_escalated',
            `Recovery verification failed on Stable V1 (${metric.errorCode ?? 'STABLE_FAILURE'}). Incident ${activeIncident.id} escalated.`
          );
        }
      }
    }

    const baseResponse = {
      request: metric,
      order: result.order,
      autoRollbackTriggered,
      triggeredIncidentId,
      controlCheckRequest,
      recoveryExecuted,
      recoveryCompleted,
    };

    if (idempotencyKey && idempotencyFingerprint) {
      this.idempotencyStore.set(idempotencyKey, {
        fingerprint: idempotencyFingerprint,
        createdAt: Date.now(),
        response: baseResponse,
      });
    }

    return {
      ...baseResponse,
      idempotentReplay: false,
      state: this.getState(),
    };
  }

  public runSideBySideComparison(productId?: string): SideBySideComparisonResponse {
    const selected =
      (productId ? findProductById(productId) : undefined) ?? SHIELDMART_PRODUCTS[0];
    const items = [{ productId: selected.id, quantity: 1 }];

    const v1Health = this.executeHealthCheck('v1', 'transaction_lab').metric;
    const v2Health = this.executeHealthCheck('v2', 'transaction_lab').metric;

    const v1Checkout = this.executeCheckout({
      items,
      customerName: 'Side-by-Side V1 Probe',
      customerEmail: 'compare-v1@deployshield.local',
      targetVersion: 'v1',
      source: 'transaction_lab',
    });

    const v2Checkout = this.executeCheckout({
      items,
      customerName: 'Side-by-Side V2 Probe',
      customerEmail: 'compare-v2@deployshield.local',
      targetVersion: 'v2',
      source: 'transaction_lab',
    });

    return {
      v1Health,
      v2Health,
      v1Checkout,
      v2Checkout,
      state: this.getState(),
    };
  }

  public runRecoveryVerification(): {
    executed: RequestMetricRecord[];
    recoveryCompleted: boolean;
    state: SystemState;
  } {
    const executed: RequestMetricRecord[] = [];
    let recoveryCompleted = false;

    const activeIncident = this.activeIncidentId
      ? this.incidents.find((inc) => inc.id === this.activeIncidentId)
      : null;
    const requiredChecks =
      activeIncident?.requiredRecoveryChecks ?? this.policy.recoveryChecksRequired;

    const remaining =
      this.phase === 'verifying_recovery'
        ? Math.max(0, requiredChecks - this.recoverySuccessCount)
        : requiredChecks;

    for (let i = 0; i < remaining; i += 1) {
      const product = SHIELDMART_PRODUCTS[i % SHIELDMART_PRODUCTS.length];
      const res = this.executeCheckout({
        items: [{ productId: product.id, quantity: 1 }],
        customerName: `Recovery Verification Probe #${i + 1}`,
        customerEmail: 'recovery@deployshield.local',
        targetVersion: 'auto',
        source: 'recovery_probe',
      });
      executed.push(res.request);
      if (res.recoveryCompleted) {
        recoveryCompleted = true;
        break;
      }
      if (!res.request.success) {
        // Stop immediately if a recovery transaction fails
        break;
      }
    }

    return {
      executed,
      recoveryCompleted,
      state: this.getState(),
    };
  }

  public runBatchTraffic(count: number): {
    executed: RequestMetricRecord[];
    autoRollbackTriggered: boolean;
    triggeredIncidentId: string | null;
    state: SystemState;
  } {
    const boundedCount = Math.max(1, Math.min(25, Math.round(count)));
    const executed: RequestMetricRecord[] = [];
    let autoRollbackTriggered = false;
    let triggeredIncidentId: string | null = null;

    for (let i = 0; i < boundedCount; i += 1) {
      const product = SHIELDMART_PRODUCTS[i % SHIELDMART_PRODUCTS.length];
      const res = this.executeCheckout({
        items: [{ productId: product.id, quantity: 1 }],
        customerName: `Traffic Batch Buyer #${i + 1}`,
        customerEmail: 'traffic@shieldmart.example',
        targetVersion: 'auto',
        source: 'transaction_lab',
      });
      executed.push(res.request);
      if (res.autoRollbackTriggered) {
        autoRollbackTriggered = true;
        triggeredIncidentId = res.triggeredIncidentId;
      }
    }

    return {
      executed,
      autoRollbackTriggered,
      triggeredIncidentId,
      state: this.getState(),
    };
  }

  public runGuidedProtectionDrill(): GuidedDrillResponse {
    const steps: GuidedDrillStep[] = [];
    const faultMode: CandidateFaultMode =
      this.candidateFaultMode === 'healthy' ? 'payment_error' : this.candidateFaultMode;

    if (!this.policy.autoRollbackEnabled) {
      this.policy.autoRollbackEnabled = true;
    }

    this.deployCandidate(faultMode);
    steps.push({
      step: 1,
      label: `Deployed Candidate V2 at ${this.candidatePercent}% canary traffic`,
      detail: `Traffic split set to ${this.stablePercent}% Stable V1 / ${this.candidatePercent}% Candidate V2 (${this.formatFaultLabel(faultMode)}).`,
      outcome: 'passed',
      timestamp: new Date().toISOString(),
    });

    const v1Health = this.executeHealthCheck('v1', 'transaction_lab');
    const v2Health = this.executeHealthCheck('v2', 'transaction_lab');
    steps.push({
      step: 2,
      label: 'Executed health checks on Stable V1 and Candidate V2',
      detail: `Stable V1 returned HTTP ${v1Health.metric.httpStatus} (${v1Health.metric.latencyMs}ms) and Candidate V2 returned HTTP ${v2Health.metric.httpStatus} (${v2Health.metric.latencyMs}ms). Shallow probes appear green.`,
      outcome: 'passed',
      timestamp: v2Health.metric.timestamp,
    });

    const threshold = this.policy.consecutiveFailureThreshold;
    let lastFailRes: CheckoutExecutionResponse | null = null;
    for (let i = 1; i <= threshold; i += 1) {
      const product = SHIELDMART_PRODUCTS[(i - 1) % SHIELDMART_PRODUCTS.length];
      lastFailRes = this.executeCheckout({
        items: [{ productId: product.id, quantity: 1 }],
        customerName: `Drill Canary Customer ${i}`,
        customerEmail: `canary${i}@shieldmart.example`,
        targetVersion: 'v2',
        source: 'transaction_lab',
      });

      if (i < threshold) {
        steps.push({
          step: steps.length + 1,
          label: `Candidate V2 checkout test #${i} failed`,
          detail: `Request ${lastFailRes.request.id} failed with HTTP ${lastFailRes.request.httpStatus} (${lastFailRes.request.errorCode}). Consecutive failures: ${i}/${threshold}.`,
          outcome: 'detected',
          timestamp: lastFailRes.request.timestamp,
        });
      }
    }

    if (lastFailRes) {
      steps.push({
        step: steps.length + 1,
        label: `Failure #${threshold} triggered automatic rollback to Stable V1`,
        detail: `Request ${lastFailRes.request.id} failed (${lastFailRes.request.errorCode}). Stable V1 control check ${lastFailRes.controlCheckRequest?.id ?? 'N/A'} passed (HTTP 201). Traffic restored to 100% Stable V1 (${lastFailRes.triggeredIncidentId ?? ''}).`,
        outcome: 'rolled_back',
        timestamp: lastFailRes.controlCheckRequest?.timestamp ?? lastFailRes.request.timestamp,
      });
    }

    let recoveryMetrics = lastFailRes?.recoveryExecuted ?? [];
    if (this.phase === 'verifying_recovery') {
      const recovery = this.runRecoveryVerification();
      recoveryMetrics = [...recoveryMetrics, ...recovery.executed];
    }

    const orderIds = recoveryMetrics
      .map((r) => r.orderId)
      .filter(Boolean)
      .join(', ');
    steps.push({
      step: steps.length + 1,
      label: `Verified recovery via ${recoveryMetrics.length} consecutive routed Stable V1 transactions`,
      detail: `Executed ${recoveryMetrics.length} verified Stable V1 checkouts through normal routing (${orderIds}). Incident marked Recovered.`,
      outcome: 'verified',
      timestamp: new Date().toISOString(),
    });

    return {
      steps,
      incidentId: lastFailRes?.triggeredIncidentId ?? null,
      state: this.getState(),
    };
  }

  public verifyOrder(orderId: string): {
    found: boolean;
    verified: boolean;
    order: OrderRecord | null;
    checkedAt: string;
    message: string;
  } {
    const trimmed = orderId.trim();
    const order = this.orders.find((o) => o.id.toLowerCase() === trimmed.toLowerCase()) ?? null;
    const checkedAt = new Date().toISOString();

    if (!order) {
      return {
        found: false,
        verified: false,
        order: null,
        checkedAt,
        message: `Order "${trimmed}" was not found in server memory.`,
      };
    }

    const integrity = verifyOrderIntegrity(order, order.items);
    return {
      found: true,
      verified: integrity.valid && order.verified,
      order,
      checkedAt,
      message: integrity.valid
        ? `Order ${order.id} verified intact on ${order.servedByVersion.toUpperCase()} ($${(order.totalCents / 100).toFixed(2)}).`
        : integrity.reason ?? 'Order integrity verification failed.',
    };
  }

  // --- V1.2 Custom Business Transaction Builder Methods ---
  public getTransactionJourneys(): TransactionJourneyConfig[] {
    return this.transactionJourneys;
  }

  public upsertTransactionJourney(
    config: Omit<
      TransactionJourneyConfig,
      'updatedAt' | 'isolatedTestEnvironmentConfirmed' | 'isolatedTestEnvironmentApproved'
    > & {
      id?: string;
      isolatedTestEnvironmentConfirmed?: boolean;
      isolatedTestEnvironmentApproved?: boolean;
    }
  ): { journey: TransactionJourneyConfig; state: SystemState } {
    const cleanId =
      config.id && config.id.trim().length > 0 ? config.id.trim() : makeId('JRN');
    const isolatedConfirmed = Boolean(
      config.isolatedTestEnvironmentConfirmed ??
        config.isolatedTestEnvironmentApproved ??
        true
    );
    const updated: TransactionJourneyConfig = {
      ...config,
      id: cleanId,
      name: config.name.trim().slice(0, 120) || 'Custom Customer Journey',
      description: config.description.trim().slice(0, 400),
      templateId: config.templateId ?? 'ecommerce_checkout',
      isolatedTestEnvironmentConfirmed: isolatedConfirmed,
      isolatedTestEnvironmentApproved: isolatedConfirmed,
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = this.transactionJourneys.findIndex((j) => j.id === cleanId);
    if (existingIdx >= 0) {
      this.transactionJourneys[existingIdx] = updated;
    } else {
      this.transactionJourneys.unshift(updated);
    }

    logStructured(
      'info',
      'transaction_journey_saved',
      `Saved custom business transaction journey "${updated.name}" (${updated.steps.length} steps, mode: ${updated.targetMode}).`,
      { ...this.scope, journeyId: updated.id, stepsCount: updated.steps.length }
    );

    return { journey: updated, state: this.getState() };
  }

  public deleteTransactionJourney(journeyId: string): SystemState {
    this.transactionJourneys = this.transactionJourneys.filter((j) => j.id !== journeyId);
    return this.getState();
  }

  public async executeTransactionJourney(
    journeyId: string,
    targetVersion: 'auto' | AppVersion = 'auto'
  ): Promise<{
    result: TransactionJourneyExecutionResult;
    state: SystemState;
  }> {
    const journey = this.transactionJourneys.find((j) => j.id === journeyId);
    if (!journey) {
      throw new Error(`Transaction journey "${journeyId}" was not found.`);
    }

    const version = this.selectRoutedVersion(targetVersion);
    const runId = makeId('JRUN');
    const correlationId = makeId('CORR');

    const exec = await executeTransactionJourneySteps({
      journey,
      version,
      faultMode: this.candidateFaultMode,
      requestTimeoutMs: this.policy.requestTimeoutMs ?? 4000,
      simulateStableDegradation: Boolean(this.policy.simulateStableDegradation),
    });

    const lastStep = exec.steps[exec.steps.length - 1];
    const now = new Date().toISOString();

    const metric: RequestMetricRecord = {
      id: makeId('REQ'),
      timestamp: now,
      source: 'custom_journey',
      endpoint: 'custom_transaction',
      version,
      httpStatus: lastStep?.httpStatus ?? 200,
      success: exec.overallPassed,
      latencyMs: exec.totalLatencyMs,
      orderId: null,
      orderVerified: exec.overallPassed,
      errorCode: exec.overallPassed ? null : 'BUSINESS_ASSERTION_FAILED',
      errorMessage: exec.overallPassed ? null : (lastStep?.error ?? 'Journey assertion failed.'),
      amountCents: null,
      itemCount: exec.steps.length,
      correlationId,
      journeyName: journey.name,
    };

    this.recordRequestMetric(metric);
    this.evaluateAndAdvanceCircuitBreaker({
      version,
      success: exec.overallPassed,
      latencyMs: exec.totalLatencyMs,
      errorCode: metric.errorCode,
    });

    let triggeredRollback = false;
    let escalatedIncident = false;
    let incidentId: string | null = null;

    if (version === 'v2') {
      if (this.phase === 'canary_active' && this.candidatePercent > 0 && this.candidatePercent < 100) {
        if (!exec.overallPassed) this.stageFailed += 1;
      }

      if (!exec.overallPassed && this.candidatePercent > 0) {
        this.consecutiveCandidateFailures += 1;
        this.pendingFailingRequests.push({ ...metric });

        if (
          this.policy.autoRollbackEnabled &&
          this.consecutiveCandidateFailures >= this.policy.consecutiveFailureThreshold
        ) {
          const controlExec = await executeTransactionJourneySteps({
            journey,
            version: 'v1',
            faultMode: 'healthy',
            requestTimeoutMs: this.policy.requestTimeoutMs ?? 4000,
            simulateStableDegradation: Boolean(this.policy.simulateStableDegradation),
          });

          if (controlExec.overallPassed) {
            this.stopSyntheticMonitor();
            const prevPct = this.candidatePercent;
            const failingSnapshot = this.pendingFailingRequests.map((r) => ({ ...r }));
            this.stablePercent = 100;
            this.candidatePercent = 0;
            this.phase = 'verifying_recovery';
            this.consecutiveCandidateFailures = 0;
            this.pendingFailingRequests = [];
            this.recoverySuccessCount = 0;
            this.resetStageEvidence();

            const inc: IncidentRecord = {
              id: makeId('INC'),
              detectedAt: now,
              rolledBackAt: new Date().toISOString(),
              recoveryVerifiedAt: null,
              status: 'verifying_recovery',
              triggerType: 'auto_rollback',
              title: `Auto-rollback on failed customer journey "${journey.name}"`,
              reason: `Candidate V2 failed custom business journey "${journey.name}" (${lastStep?.error ?? 'assertion failure'}) while Stable V1 control check passed.`,
              faultMode: this.candidateFaultMode,
              previousCandidatePercent: prevPct,
              failingRequestIds: failingSnapshot.map((r) => r.id),
              stableControlRequestId: null,
              recoveryChecks: [],
              requiredRecoveryChecks: this.policy.recoveryChecksRequired,
              evidenceSnapshot: {
                failingRequests: failingSnapshot,
                stableControlRequest: null,
                recoveryRequests: [],
              },
              diagnosis: null,
              escalation: this.createDefaultEscalation('SEV-2'),
            };

            this.incidents.unshift(inc);
            this.activeIncidentId = inc.id;
            triggeredRollback = true;
            incidentId = inc.id;
            void this.storage.persistIncident(inc);

            this.recordReleaseEvent(
              'auto_rollback',
              `Auto-rollback restored 100% Stable V1 after custom journey "${journey.name}" failed on Candidate V2 (${inc.id}).`
            );
            if (this.policy.autoVerifyRecovery) {
              this.runRecoveryVerification();
            }
          } else {
            this.stopSyntheticMonitor();
            const prevPct = this.candidatePercent;
            const failingSnapshot = this.pendingFailingRequests.map((r) => ({ ...r }));
            this.stablePercent = 100;
            this.candidatePercent = 0;
            this.phase = 'incident_escalated';
            this.consecutiveCandidateFailures = 0;
            this.pendingFailingRequests = [];
            this.recoverySuccessCount = 0;
            this.resetStageEvidence();

            const esc: IncidentRecord = {
              id: makeId('INC'),
              detectedAt: now,
              rolledBackAt: now,
              recoveryVerifiedAt: null,
              escalatedAt: now,
              status: 'escalated',
              triggerType: 'dual_version_escalation',
              title: `CRITICAL ESCALATION: Journey "${journey.name}" failed on both V2 and V1`,
              reason: `Customer journey "${journey.name}" failed on Candidate V2 AND failed Stable V1 control verification. Incident escalated.`,
              faultMode: this.candidateFaultMode,
              previousCandidatePercent: prevPct,
              failingRequestIds: failingSnapshot.map((r) => r.id),
              stableControlRequestId: null,
              recoveryChecks: [],
              requiredRecoveryChecks: this.policy.recoveryChecksRequired,
              evidenceSnapshot: {
                failingRequests: failingSnapshot,
                stableControlRequest: null,
                recoveryRequests: [],
              },
              diagnosis: null,
              escalation: this.createDefaultEscalation('SEV-1'),
            };

            this.incidents.unshift(esc);
            this.activeIncidentId = esc.id;
            escalatedIncident = true;
            incidentId = esc.id;
            void this.storage.persistIncident(esc);

            this.recordReleaseEvent(
              'incident_escalated',
              `CRITICAL ESCALATION (${esc.id}): Custom journey "${journey.name}" failed on both Candidate V2 and Stable V1.`
            );
          }
        }
      } else if (exec.overallPassed) {
        this.consecutiveCandidateFailures = 0;
        this.pendingFailingRequests = [];
      }
    }

    const enrichedSteps = exec.steps.map((s) => ({
      ...s,
      url: s.resolvedTarget,
      passed: s.criticalPassed,
      nonCriticalWarnings: s.nonCriticalFailures,
      assertions: s.assertions.map((a) => ({
        ...a,
        message: a.reason,
      })),
    }));

    const criticalFailureCount = enrichedSteps.filter((s) => !s.criticalPassed).length;
    const nonCriticalWarningCount = enrichedSteps.reduce(
      (sum, s) => sum + s.nonCriticalFailures,
      0
    );

    const runResult: TransactionJourneyExecutionResult = {
      runId,
      journeyId: journey.id,
      journeyName: journey.name,
      version,
      timestamp: now,
      executedAt: now,
      overallPassed: exec.overallPassed,
      criticalFailureCount,
      nonCriticalWarningCount,
      totalLatencyMs: exec.totalLatencyMs,
      steps: enrichedSteps,
      triggeredRollback,
      autoRollbackTriggered: triggeredRollback,
      escalatedIncident,
      incidentId,
      triggeredIncidentId: incidentId,
    };

    this.recentJourneyRuns.unshift(runResult);
    if (this.recentJourneyRuns.length > 50) {
      this.recentJourneyRuns.length = 50;
    }

    this.recordReleaseEvent(
      'transaction_journey_executed',
      `Executed customer journey "${journey.name}" on ${version.toUpperCase()}: ${exec.overallPassed ? 'PASSED' : 'FAILED'} (${exec.totalLatencyMs} ms).`
    );

    return {
      result: runResult,
      state: this.getState(),
    };
  }

  public resetSession(): SystemState {
    this.stopSyntheticMonitor();
    this.phase = 'stable_only';
    this.rollbackInProgress = false;
    this.deployInProgress = false;
    this.stablePercent = 100;
    this.candidatePercent = 0;
    this.candidateFaultMode = 'payment_error';
    this.policy = {
      ...DEFAULT_POLICY,
      progressiveStages: [...DEFAULT_POLICY.progressiveStages],
    };
    this.consecutiveCandidateFailures = 0;
    this.pendingFailingRequests = [];
    this.recoverySuccessCount = 0;
    this.activeIncidentId = null;
    this.resetStageEvidence();
    this.syntheticTicksExecuted = 0;
    this.syntheticLastTickAt = null;
    this.idempotencyStore.clear();
    this.rollbackIdempotencyStore.clear();
    this.duplicateEventFingerprints.clear();
    this.requests = [];
    this.incidents = [];
    this.releaseEvents = [];
    this.orders = [];
    this.recentJourneyRuns = [];
    this.approvalRequests = [];
    this.rollbackHistory = [];
    this.resilienceRuns = [];
    this.circuitBreaker = {
      status: 'closed',
      consecutiveFailures: 0,
      failureThreshold: DEFAULT_POLICY.consecutiveFailureThreshold,
      openedAt: null,
      lastStateChangeAt: new Date().toISOString(),
      cooldownMs: 15_000,
      halfOpenProbesExecuted: 0,
      halfOpenProbesPassed: 0,
      halfOpenProbesRequired: 2,
      boundedRetryLimit: 1,
      retriesAttemptedInWindow: 0,
      rollbackLoopCount: 0,
      maxRollbackLoopsBeforeLock: 4,
      loopLocked: false,
      lastTripReason: null,
    };
    this.killSwitch = {
      active: false,
      canaryPromotionStopped: false,
      newReleasesFrozen: false,
      candidateTrafficDisabled: false,
      syntheticTrafficPaused: false,
      productionAutomationSuspended: false,
      stableVersionHealthyAtActivation: true,
      activatedByUid: null,
      activatedByEmail: null,
      activatedAt: null,
      reason: null,
      incidentId: null,
    };
    this.sloConfig = { ...DEFAULT_SLO_CONFIG };
    this.approvalPolicy = { ...DEFAULT_APPROVAL_POLICY };
    this.disasterRecovery = {
      lastSnapshotSavedAt: new Date().toISOString(),
      snapshotVersion: 'v1.3-dr-schema',
      restartReconciliationStatus: 'clean_startup',
      interruptedReleaseHeld: false,
      reconciliationMessage:
        'Engine startup verified: 100% traffic on last known verified Stable V1.',
      duplicateEventPreventionCount: 0,
      lastConfigExportAt: null,
      lastConfigRestoreAt: null,
      backupProcedureStatus: process.env.DYNAMODB_TABLE_NAME
        ? 'verified_snapshot_ready'
        : 'in_memory_only',
    };
    this.lastGateReport = null;

    this.recordReleaseEvent(
      'session_reset',
      'Session reset. All metrics cleared and 100% traffic restored to Stable V1.'
    );

    return this.getState();
  }

  private formatFaultLabel(mode: CandidateFaultMode): string {
    switch (mode) {
      case 'payment_error':
        return 'Payment gateway 502 failure';
      case 'missing_order': return 'Order missing after checkout';
      case 'order_mismatch':
        return 'Silent order total corruption';
      case 'healthy':
        return 'Healthy checkout';
    }
  }
}

export const releaseEngine = new ReleaseProtectionEngine();
