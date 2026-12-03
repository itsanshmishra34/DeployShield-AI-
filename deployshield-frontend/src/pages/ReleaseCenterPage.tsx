import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { CandidateFaultMode, ReleasePolicy, SystemState } from '../types';
import {
  formatFaultModeLabel,
  formatFullDateTime,
  formatPhaseLabel,
} from '../lib/format';

interface ReleaseCenterPageProps {
  state: SystemState;
  busyAction: string | null;
  onDeployCandidate: (faultMode?: CandidateFaultMode) => void;
  onUpdateTraffic: (candidatePercent: number) => void;
  onPromoteStage: () => void;
  onRunSyntheticTick: () => void;
  onUpdatePolicy: (policy: Partial<ReleasePolicy>) => void;
  onSetFaultMode: (faultMode: CandidateFaultMode) => void;
  onManualRollback: () => void;
  onVerifyRecovery: () => void;
  onRunHealthCheck: (version: 'v1' | 'v2') => void;
}

const FAULT_MODES: {
  id: CandidateFaultMode;
  title: string;
  description: string;
}[] = [
  {
    id: 'payment_error',
    title: 'Payment Gateway 502 Failure',
    description:
      'Health check passes (HTTP 200), while checkout fails with HTTP 502 payment settlement rejection.',
  },
  {
    id: 'order_mismatch',
    title: 'Silent Order Total Corruption',
    description:
      'Health check passes (HTTP 200), while V2 miscalculates totals to $0.00 and fails verification.',
  },
  {id: 'missing_order', title: 'Missing order', description: 'Checkout returns HTTP 200 but produces no order.'},
  {
    id: 'healthy',
    title: 'Healthy Candidate Build',
    description:
      'Both health check and checkout verification succeed cleanly, simulating a fixed release.',
  },
];

export function ReleaseCenterPage({
  state,
  busyAction,
  onDeployCandidate,
  onUpdateTraffic,
  onPromoteStage,
  onRunSyntheticTick,
  onUpdatePolicy,
  onSetFaultMode,
  onManualRollback,
  onVerifyRecovery,
  onRunHealthCheck,
}: ReleaseCenterPageProps) {
  const [policyDraft, setPolicyDraft] = useState({
    initialCanaryPercent: state.policy.initialCanaryPercent,
    consecutiveFailureThreshold: state.policy.consecutiveFailureThreshold,
    recoveryChecksRequired: state.policy.recoveryChecksRequired,
    autoRollbackEnabled: state.policy.autoRollbackEnabled,
    requireStableControlPass: state.policy.requireStableControlPass,
    autoVerifyRecovery: state.policy.autoVerifyRecovery,
    syntheticMonitoringEnabled: state.policy.syntheticMonitoringEnabled,
    syntheticIntervalMs: state.policy.syntheticIntervalMs,
    autoPromoteEnabled: state.policy.autoPromoteEnabled,
    minSamplesPerStage: state.policy.minSamplesPerStage,
    maxErrorRatePercent: state.policy.maxErrorRatePercent,
    maxP95LatencyMs: state.policy.maxP95LatencyMs,
    requestTimeoutMs: state.policy.requestTimeoutMs,
    escalateOnDualFailure: state.policy.escalateOnDualFailure,
    simulateStableDegradation: state.policy.simulateStableDegradation,
  });
  const [policySavedNotice, setPolicySavedNotice] = useState(false);

  useEffect(() => {
    setPolicyDraft({
      initialCanaryPercent: state.policy.initialCanaryPercent,
      consecutiveFailureThreshold: state.policy.consecutiveFailureThreshold,
      recoveryChecksRequired: state.policy.recoveryChecksRequired,
      autoRollbackEnabled: state.policy.autoRollbackEnabled,
      requireStableControlPass: state.policy.requireStableControlPass,
      autoVerifyRecovery: state.policy.autoVerifyRecovery,
      syntheticMonitoringEnabled: state.policy.syntheticMonitoringEnabled,
      syntheticIntervalMs: state.policy.syntheticIntervalMs,
      autoPromoteEnabled: state.policy.autoPromoteEnabled,
      minSamplesPerStage: state.policy.minSamplesPerStage,
      maxErrorRatePercent: state.policy.maxErrorRatePercent,
      maxP95LatencyMs: state.policy.maxP95LatencyMs,
      requestTimeoutMs: state.policy.requestTimeoutMs,
      escalateOnDualFailure: state.policy.escalateOnDualFailure,
      simulateStableDegradation: state.policy.simulateStableDegradation,
    });
  }, [state.policy]);

  const handleSavePolicy = (e: FormEvent) => {
    e.preventDefault();
    onUpdatePolicy(policyDraft);
    setPolicySavedNotice(false);
    setTimeout(() => setPolicySavedNotice(false), 2600);
  };

  const timelineStages = [
    { percent: 0, title: 'Stable Baseline', caption: '100% Stable V1' },
    ...state.policy.progressiveStages.map((pct) => ({
      percent: pct,
      title:
        pct === state.policy.initialCanaryPercent
          ? 'Canary Entry'
          : pct === 100
            ? 'Full Promotion'
            : `Stage ${pct}%`,
      caption: `${100 - pct}% V1 / ${pct}% V2`,
    })),
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-mono text-[#151A16]/65 tabular-nums">
              {formatPhaseLabel(state.phase)} · V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}%
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#151A16] mt-1">
              Release Center
            </h1>
            <p className="text-sm text-[#151A16]/75 mt-1 max-w-2xl">
              Manage progressive deployment stages, tune live release protection policies, configure Candidate V2 checkout behavior, and audit every traffic shift.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onDeployCandidate()}
              disabled={busyAction !== null}
              className="rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {busyAction === 'deploy'
                ? 'Deploying...'
                : `Start ${state.policy.initialCanaryPercent}% Canary`}
            </button>

            {state.traffic.candidatePercent > 0 && (
              <button
                type="button"
                onClick={onManualRollback}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#B94B49]/40 bg-[#F5F6EC] px-4 py-2.5 text-sm font-medium text-[#B94B49] hover:bg-[#B94B49]/10 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Manual Rollback</span>
              </button>
            )}

            {state.phase === 'verifying_recovery' && (
              <button
                type="button"
                onClick={onVerifyRecovery}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/30 bg-[#E5E8CE]/70 px-4 py-2.5 text-sm font-medium text-[#354D36] hover:bg-[#E5E8CE] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>
                  Verify Recovery ({state.recoverySuccessCount}/{state.recoveryRequiredCount})
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Progressive Deployment Timeline */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
              Progressive Deployment Timeline
            </h2>
            <p className="text-xs text-[#151A16]/65 mt-0.5">
              Click any rollout stage to shift live traffic between Stable V1 and Candidate V2.
            </p>
          </div>
          {state.phase === 'verifying_recovery' && (
            <span className="font-mono text-xs font-semibold text-[#B94B49]">
              Reverted to 0% V2 · Verifying Recovery ({state.recoverySuccessCount}/{state.recoveryRequiredCount})
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {timelineStages.map((stage, idx) => {
            const isCurrent = state.traffic.candidatePercent === stage.percent;
            const isPassed =
              state.traffic.candidatePercent > stage.percent && stage.percent > 0;
            return (
              <button
                key={stage.percent}
                type="button"
                onClick={() => stage.percent === 0 ? onManualRollback() : onUpdateTraffic(stage.percent)}
                disabled={busyAction !== null || isCurrent || (stage.percent !== 0 && (!state.canaryProgress.eligibleForPromotion || state.canaryProgress.nextStagePercent !== stage.percent))}
                className={`text-left rounded-md border p-4 transition-colors ${
                  isCurrent
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : isPassed
                      ? 'border-[#354D36]/30 bg-[#E5E8CE]/65 text-[#151A16] hover:bg-[#E5E8CE]'
                      : 'border-[#354D36]/15 bg-[#F5F6EC] text-[#151A16] hover:bg-[#E5E8CE]/45'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                  <span className={isCurrent ? 'text-[#E5E8CE]' : 'text-[#354D36]'}>
                    0{idx + 1}
                  </span>
                  <span className="font-semibold">{stage.percent}% V2</span>
                </div>
                <div className="font-display text-lg font-bold uppercase tracking-tight mt-2 leading-tight">
                  {stage.title}
                </div>
                <div
                  className={`font-mono text-[11px] mt-1 tabular-nums ${
                    isCurrent ? 'text-[#E5E8CE]/85' : 'text-[#151A16]/60'
                  }`}
                >
                  {stage.caption}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Proportion Bar */}
        <div className="space-y-1.5">
          <div className="h-3 w-full overflow-hidden rounded-sm bg-[#E5E8CE] flex">
            <div
              className="h-full bg-[#354D36] transition-all duration-200"
              style={{ width: `${state.traffic.stablePercent}%` }}
            />
            <div
              className="h-full bg-[#789575] transition-all duration-200"
              style={{ width: `${state.traffic.candidatePercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#151A16]/75">
            <span>Stable V1: {state.traffic.stablePercent}%</span>
            <span>Candidate V2: {state.traffic.candidatePercent}%</span>
          </div>
        </div>

        {/* Evidence-Based Promotion Gate & Synthetic Canary Monitor */}
        <div className="pt-4 border-t border-[#354D36]/12 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#354D36]">
              <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Synthetic Canary Monitor:{' '}
                {state.syntheticMonitor.active
                  ? `Active (${Math.round(state.syntheticMonitor.intervalMs / 1000)}s cadence · ${state.syntheticMonitor.ticksExecuted} probe(s))`
                  : `Idle (${state.syntheticMonitor.ticksExecuted} probe(s) recorded)`}
              </span>
            </div>
            <p className="text-xs text-[#151A16]/75">
              {state.canaryProgress.eligibilityReason}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {state.phase === 'canary_active' && state.traffic.candidatePercent < 100 && (
              <button
                type="button"
                onClick={onRunSyntheticTick}
                disabled={busyAction !== null}
                className="rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/60 px-3 py-1.5 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE] disabled:opacity-50 whitespace-nowrap"
              >
                {busyAction === 'synthetic-tick' ? 'Probing V2...' : 'Run Synthetic Probe'}
              </button>
            )}

            {state.canaryProgress.nextStagePercent !== null &&
              state.phase === 'canary_active' && (
                <button
                  type="button"
                  onClick={onPromoteStage}
                  disabled={busyAction !== null || !state.canaryProgress.eligibleForPromotion}
                  className="inline-flex items-center gap-1 rounded-md bg-[#354D36] px-3 py-1.5 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-45 whitespace-nowrap"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === 'promote'
                      ? 'Promoting...'
                      : `Promote to ${state.canaryProgress.nextStagePercent}%`}
                  </span>
                </button>
              )}
          </div>
        </div>
      </section>

      {/* Two Executable Versions */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16]">
                  Stable V1
                </h2>
                <div className="text-xs text-[#151A16]/65 font-mono">
                  shieldmart-checkout-v1 · Baseline
                </div>
              </div>
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#354D36]">
                {state.traffic.stablePercent}%
              </span>
            </div>

            <p className="text-sm text-[#151A16]/75">
              Production baseline serving verified ShieldMart checkouts. Both{' '}
              <code className="font-mono text-xs">/health</code> and{' '}
              <code className="font-mono text-xs">/checkout</code> succeed with authoritative price and tax verification.
            </p>

            <dl className="grid grid-cols-3 gap-3 pt-3 border-t border-[#354D36]/12 text-xs">
              <div>
                <dt className="text-[#151A16]/60">Health checks</dt>
                <dd className="mt-1 font-mono font-medium tabular-nums text-[#354D36]">
                  {state.versions.v1.healthPassed}/{state.versions.v1.healthTotal} passed
                </dd>
              </div>
              <div>
                <dt className="text-[#151A16]/60">Checkouts</dt>
                <dd className="mt-1 font-mono font-medium tabular-nums text-[#151A16]">
                  {state.versions.v1.checkoutPassed} pass · {state.versions.v1.checkoutFailed} fail
                </dd>
              </div>
              <div>
                <dt className="text-[#151A16]/60">Avg latency</dt>
                <dd className="mt-1 font-mono font-medium tabular-nums text-[#151A16]">
                  {state.versions.v1.avgCheckoutLatencyMs !== null
                    ? `${state.versions.v1.avgCheckoutLatencyMs} ms`
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#354D36]/12">
            <span className="text-xs text-[#354D36] font-medium flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Health & checkout verified</span>
            </span>
            <button
              type="button"
              onClick={() => onRunHealthCheck('v1')}
              disabled={busyAction !== null}
              className="rounded-md border border-[#354D36]/20 px-3 py-1.5 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/70 disabled:opacity-50 whitespace-nowrap"
            >
              Run V1 Health Check
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16]">
                  Candidate V2
                </h2>
                <div className="text-xs text-[#151A16]/65 font-mono">
                  shieldmart-checkout-v2 · Canary
                </div>
              </div>
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#789575]">
                {state.traffic.candidatePercent}%
              </span>
            </div>

            <p className="text-sm text-[#151A16]/75">
              Incoming release candidate. Its{' '}
              <code className="font-mono text-xs">/health</code> endpoint always returns HTTP 200 OK while checkout reflects the active mode below.
            </p>

            <dl className="grid grid-cols-3 gap-3 pt-3 border-t border-[#354D36]/12 text-xs">
              <div>
                <dt className="text-[#151A16]/60">Health checks</dt>
                <dd className="mt-1 font-mono font-medium tabular-nums text-[#354D36]">
                  {state.versions.v2.healthPassed}/{state.versions.v2.healthTotal} passed
                </dd>
              </div>
              <div>
                <dt className="text-[#151A16]/60">Checkouts</dt>
                <dd className="mt-1 font-mono font-medium tabular-nums text-[#151A16]">
                  <span className="text-[#354D36]">{state.versions.v2.checkoutPassed} pass</span>
                  {' · '}
                  <span className={state.versions.v2.checkoutFailed > 0 ? 'text-[#B94B49]' : ''}>
                    {state.versions.v2.checkoutFailed} fail
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[#151A16]/60">Failure streak</dt>
                <dd
                  className={`mt-1 font-mono font-medium tabular-nums ${
                    state.consecutiveCandidateFailures > 0 ? 'text-[#B94B49]' : 'text-[#151A16]'
                  }`}
                >
                  {state.consecutiveCandidateFailures}/{state.consecutiveFailureThreshold}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#354D36]/12">
            <span
              className={`text-xs font-medium flex items-center gap-1.5 ${
                state.candidateFaultMode === 'healthy' ? 'text-[#354D36]' : 'text-[#B94B49]'
              }`}
            >
              {state.candidateFaultMode === 'healthy' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{formatFaultModeLabel(state.candidateFaultMode)}</span>
            </span>
            <button
              type="button"
              onClick={() => onRunHealthCheck('v2')}
              disabled={busyAction !== null}
              className="rounded-md border border-[#354D36]/20 px-3 py-1.5 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/70 disabled:opacity-50 whitespace-nowrap"
            >
              Run V2 Health Check
            </button>
          </div>
        </div>
      </section>

      {/* Configurable Release Policy Editor + Candidate Fault Behavior */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <form
          onSubmit={handleSavePolicy}
          className="lg:col-span-6 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                Configurable Release Policy
              </h2>
              <p className="text-xs text-[#151A16]/65 mt-0.5">
                Live thresholds enforced directly by the server-side DeployShield protection engine.
              </p>
            </div>
            <Sliders className="h-4 w-4 text-[#354D36] shrink-0 mt-1" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="policy-canary"
                className="block text-xs font-medium text-[#151A16]/75 mb-1.5"
              >
                Initial Canary (%)
              </label>
              <input
                id="policy-canary"
                type="number"
                min={5}
                max={50}
                step={5}
                value={policyDraft.initialCanaryPercent}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    initialCanaryPercent: Number(e.target.value),
                  }))
                }
                className="w-full rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/35 px-3 py-2 font-mono text-sm tabular-nums text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>

            <div>
              <label
                htmlFor="policy-failures"
                className="block text-xs font-medium text-[#151A16]/75 mb-1.5"
              >
                Rollback Failures
              </label>
              <input
                id="policy-failures"
                type="number"
                min={1}
                max={5}
                value={policyDraft.consecutiveFailureThreshold}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    consecutiveFailureThreshold: Number(e.target.value),
                  }))
                }
                className="w-full rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/35 px-3 py-2 font-mono text-sm tabular-nums text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>

            <div>
              <label
                htmlFor="policy-recovery"
                className="block text-xs font-medium text-[#151A16]/75 mb-1.5"
              >
                Recovery Checks
              </label>
              <input
                id="policy-recovery"
                type="number"
                min={1}
                max={10}
                value={policyDraft.recoveryChecksRequired}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    recoveryChecksRequired: Number(e.target.value),
                  }))
                }
                className="w-full rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/35 px-3 py-2 font-mono text-sm tabular-nums text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="policy-samples"
                className="block text-xs font-medium text-[#151A16]/75 mb-1.5"
              >
                Min Passing Samples / Stage
              </label>
              <input
                id="policy-samples"
                type="number"
                min={1}
                max={500}
                value={policyDraft.minSamplesPerStage}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    minSamplesPerStage: Number(e.target.value),
                  }))
                }
                className="w-full rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/35 px-3 py-2 font-mono text-sm tabular-nums text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>

            <div>
              <label
                htmlFor="policy-interval"
                className="block text-xs font-medium text-[#151A16]/75 mb-1.5"
              >
                Synthetic Probe Interval (ms)
              </label>
              <input
                id="policy-interval"
                type="number"
                min={500}
                max={60000}
                step={500}
                value={policyDraft.syntheticIntervalMs}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    syntheticIntervalMs: Number(e.target.value),
                  }))
                }
                className="w-full rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/35 px-3 py-2 font-mono text-sm tabular-nums text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#354D36]/12">
            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={policyDraft.autoRollbackEnabled}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    autoRollbackEnabled: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="block font-medium text-[#151A16]">
                  Enable automatic rollback on consecutive Candidate V2 failures
                </span>
                <span className="text-[#151A16]/65">
                  Immediately restores 100% traffic to Stable V1 once failure streak reaches threshold.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                disabled checked={policyDraft.requireStableControlPass}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    requireStableControlPass: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="block font-medium text-[#151A16]">
                  Verify Stable V1 control transaction before rollback
                </span>
                <span className="text-[#151A16]/65">
                  Confirms Stable V1 passes checkout before isolating Candidate V2 as the fault source.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={policyDraft.autoVerifyRecovery}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    autoVerifyRecovery: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="block font-medium text-[#151A16]">
                  Automatically execute routed Stable V1 recovery verification after rollback
                </span>
                <span className="text-[#151A16]/65">
                  Runs consecutive routed checkout probes right after rollback to prove 100% V1 stability.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={policyDraft.syntheticMonitoringEnabled}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    syntheticMonitoringEnabled: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="block font-medium text-[#151A16]">
                  Run background synthetic canary checkout probes during active canaries
                </span>
                <span className="text-[#151A16]/65">
                  Actively tests Candidate V2 on the configured interval to catch faults without waiting for buyer traffic.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={policyDraft.autoPromoteEnabled}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    autoPromoteEnabled: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="block font-medium text-[#151A16]">
                  Auto-promote healthy canary stages (10% → 25% → 50% → 100%)
                </span>
                <span className="text-[#151A16]/65">
                  Advances traffic automatically once required passing V2 checkouts complete with zero failures.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={policyDraft.escalateOnDualFailure}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    escalateOnDualFailure: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="block font-medium text-[#151A16]">
                  Escalate incident when both Stable V1 and Candidate V2 fail
                </span>
                <span className="text-[#151A16]/65">
                  Prevents false rollback recovery claims if a shared dependency fails across both versions.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={policyDraft.simulateStableDegradation}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    simulateStableDegradation: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-[#B94B49]"
              />
              <span>
                <span className="block font-medium text-[#B94B49]">
                  Simulate Shared Dependency Outage on Stable V1 (Dual-Failure Escalation Drill)
                </span>
                <span className="text-[#151A16]/65">
                  Forces Stable V1 control verification to fail so you can verify dual-version incident escalation.
                </span>
              </span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-xs font-mono text-[#354D36]">
              {policySavedNotice ? 'Policy applied to live server.' : 'Active on next transaction.'}
            </span>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === 'policy' ? 'Saving...' : 'Apply Policy'}</span>
            </button>
          </div>
        </form>

        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                Candidate V2 Checkout Behavior
              </h2>
              <p className="text-xs text-[#151A16]/65 mt-0.5">
                Choose how the executable Candidate V2 checkout handler behaves under real test traffic.
              </p>
            </div>

            <div className="space-y-2.5">
              {FAULT_MODES.map((mode) => {
                const active = state.candidateFaultMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onSetFaultMode(mode.id)}
                    disabled={busyAction !== null}
                    className={`w-full text-left rounded-md border p-3.5 transition-colors ${
                      active
                        ? 'border-[#354D36] bg-[#E5E8CE]/75'
                        : 'border-[#354D36]/15 bg-[#F5F6EC] hover:bg-[#E5E8CE]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#151A16]">
                        {mode.title}
                      </span>
                      <span
                        className={`text-xs font-mono ${
                          active ? 'text-[#354D36] font-semibold' : 'text-[#151A16]/45'
                        }`}
                      >
                        {active ? 'Active' : 'Select'}
                      </span>
                    </div>
                    <p className="text-xs text-[#151A16]/70 mt-1">{mode.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Intelligent Release Risk Assessment (0-100 Explainable Score) */}
          {state.riskAssessment && (
            <div className="rounded-lg border border-[#354D36]/20 bg-[#F5F6EC] p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-mono text-[#354D36]">
                    Explainable Heuristic Release Risk Score (0–100)
                  </span>
                  <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16] mt-0.5">
                    Intelligent Release Risk Assessment
                  </h2>
                </div>
                <div className="text-right font-mono">
                  <div
                    className={`text-2xl font-bold tabular-nums ${
                      state.riskAssessment.score >= 70
                        ? 'text-[#B94B49]'
                        : state.riskAssessment.score >= 45
                          ? 'text-amber-700'
                          : 'text-[#354D36]'
                    }`}
                  >
                    {state.riskAssessment.score}/100
                  </div>
                  <div className="text-[11px] uppercase font-semibold text-[#151A16]/70">
                    {state.riskAssessment.level} risk
                  </div>
                </div>
              </div>

              <p className="text-xs font-medium text-[#151A16]">
                {state.riskAssessment.recommendation}
              </p>

              <div className="space-y-2 pt-2 border-t border-[#354D36]/12">
                {state.riskAssessment.factors.map((f) => (
                  <div key={f.id} className="text-xs space-y-0.5">
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-medium text-[#151A16]">{f.label}</span>
                      <span className="text-[#151A16]/70">
                        +{f.impactScore}/{f.maxScore} pts
                      </span>
                    </div>
                    <p className="text-[11px] text-[#151A16]/70">{f.explanation}</p>
                  </div>
                ))}
              </div>

              <div className="rounded border border-[#354D36]/15 bg-[#E5E8CE]/45 p-2.5 text-[11px] text-[#151A16]/75">
                {state.riskAssessment.disclaimer}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Release Event Ledger */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#354D36]/12">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
            Release Event Ledger
          </h2>
          <p className="text-xs text-[#151A16]/65 mt-0.5">
            Server-recorded audit trail of deployments, policy updates, traffic shifts, rollbacks, and recovery verifications.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 text-xs text-[#151A16]/70">
                <th className="py-2.5 px-6 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Event</th>
                <th className="py-2.5 px-4 font-medium">Summary</th>
                <th className="py-2.5 px-6 font-medium text-right">Resulting Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#354D36]/10">
              {state.releaseEvents.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#E5E8CE]/25 transition-colors">
                  <td className="py-3 px-6 font-mono text-xs tabular-nums text-[#151A16]/70 whitespace-nowrap">
                    {formatFullDateTime(ev.timestamp)}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono font-medium whitespace-nowrap">
                    <span
                      className={
                        ev.type === 'auto_rollback' || ev.type === 'manual_rollback'
                          ? 'text-[#B94B49]'
                          : ev.type === 'recovery_verified'
                            ? 'text-[#354D36]'
                            : 'text-[#151A16]'
                      }
                    >
                      {ev.type.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#151A16]/85">{ev.summary}</td>
                  <td className="py-3 px-6 text-right font-mono text-xs tabular-nums text-[#151A16]/75 whitespace-nowrap">
                    V1 {ev.stablePercent}% / V2 {ev.candidatePercent}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
