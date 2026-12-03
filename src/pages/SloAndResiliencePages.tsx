import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sliders,
  Upload,
  Download,
  Play,
  ServerCrash,
} from 'lucide-react';
import type {
  ProjectEnvironment,
  ResilienceScenarioId,
  SloConfig,
  SystemState,
} from '../types';
import { api } from '../lib/api';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';

interface SloManagementPageProps {
  state: SystemState;
  onStateChange: (next: SystemState) => void;
  onRefresh: () => Promise<void>;
}

export const SloManagementPage: React.FC<SloManagementPageProps> = ({
  state,
  onStateChange,
  onRefresh,
}) => {
  const { canManageWorkspace, canEditReleases } = useAuthWorkspace();
  const sloReport = state.sloReport;
  const cb = state.circuitBreaker;
  const dr = state.disasterRecovery;
  const rollbackHistory = state.rollbackHistory || [];

  const [configForm, setConfigForm] = useState<SloConfig>(
    state.sloConfig || {
      availabilityTargetPercent: 99.5,
      transactionSuccessTargetPercent: 99.0,
      maxErrorRatePercent: 2.0,
      p95LatencyTargetMs: 850,
      measurementWindowMinutes: 60,
      minSampleCount: 5,
      holdDeploymentsOnExhaustedBudget: true,
    }
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [restoreJson, setRestoreJson] = useState('');

  const handleSaveSloConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save-slo');
    setToast(null);
    try {
      const next = await api.updateSloConfig(configForm);
      onStateChange(next);
      setToast({
        type: 'success',
        message: 'SLO targets & measurement window updated.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update SLO config.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleResetCircuitBreaker = async () => {
    setBusy('reset-cb');
    setToast(null);
    try {
      const next = await api.resetCircuitBreaker();
      onStateChange(next);
      setToast({
        type: 'success',
        message: 'Circuit breaker reset to CLOSED state.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to reset circuit breaker.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleExportSnapshot = async () => {
    setBusy('export-dr');
    setToast(null);
    try {
      const snap = await api.exportDrConfig();
      const jsonStr = JSON.stringify(snap, null, 2);
      setRestoreJson(jsonStr);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deployshield-dr-snapshot-${new Date().toISOString().slice(0, 19)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setToast({
        type: 'success',
        message: 'Disaster recovery configuration snapshot exported.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to export DR snapshot.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreSnapshot = async () => {
    if (!restoreJson.trim()) {
      setToast({ type: 'error', message: 'Paste a valid JSON configuration snapshot first.' });
      return;
    }
    setBusy('restore-dr');
    setToast(null);
    try {
      const parsed = JSON.parse(restoreJson) as Record<string, unknown>;
      const next = await api.restoreDrConfig(parsed);
      onStateChange(next);
      setToast({
        type: 'success',
        message: 'Configuration snapshot restored and logged to audit ledger.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to restore DR snapshot.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSimulateInterruptedRestart = async () => {
    setBusy('sim-restart');
    setToast(null);
    try {
      const next = await api.simulateInterruptedReleaseRestart();
      onStateChange(next);
      setToast({
        type: 'success',
        message: 'Simulated server restart mid-release. Release state held for operator reconciliation.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to simulate restart.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleReconcileRelease = async (action: 'rollback_to_stable' | 'resume_canary') => {
    setBusy(`reconcile-${action}`);
    setToast(null);
    try {
      const next = await api.reconcileInterruptedRelease(action);
      onStateChange(next);
      setToast({
        type: 'success',
        message: `Interrupted release reconciled via ${action}.`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to reconcile release.',
      });
    } finally {
      setBusy(null);
    }
  };

  const statusColor = (status?: string) => {
    if (status === 'healthy') return 'bg-[#D8E2DC] text-[#1B4332]';
    if (status === 'warning') return 'bg-[#FBF6EE] text-[#B07D3B]';
    if (status === 'breached') return 'bg-[#FDF2F2] text-[#A8383B]';
    return 'bg-[#F5F5F2] text-[#4A5550]';
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 dark:border-[#789575]/25 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[#354D36] dark:text-[#A9C7A5] mb-1">
            <Sliders className="w-3.5 h-3.5" />
            Service Level Objectives & Resilience Engineering
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight">
            SLO Compliance, Circuit Breaker & Disaster Recovery
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1">
            Monitor live error budgets, manage intelligent circuit breaker protection, inspect atomic rollback history, and reconcile interrupted releases.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {sloReport && (
            <span className={`px-3 py-1.5 rounded text-xs font-mono uppercase tracking-wider font-semibold ${statusColor(sloReport.status)}`}>
              SLO STATUS: {sloReport.status.replace(/_/g, ' ')}
            </span>
          )}
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="px-3.5 py-2 rounded-md border border-[#354D36]/25 bg-white dark:bg-[#111612] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Telemetry
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`p-4 rounded-md border flex items-center justify-between ${
            toast.type === 'success'
              ? 'bg-[#F0F7F4] border-[#1B4332]/30 text-[#1B4332]'
              : 'bg-[#FDF2F2] border-[#A8383B]/30 text-[#A8383B]'
          }`}
        >
          <span className="text-xs font-medium">{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="text-xs underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Insufficient data banner */}
      {sloReport.status === 'insufficient_data' && (
        <div className="bg-[#FBF6EE] border border-[#B07D3B]/40 rounded-lg p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#B07D3B] shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-mono uppercase tracking-wider font-semibold text-[#B07D3B]">
              Insufficient Telemetry Samples ({sloReport.sampleCount} / {sloReport.minSamplesRequired} required)
            </div>
            <p className="text-xs text-[#111613] mt-1">
              {sloReport.honestScopeNotice} Run synthetic or live business transactions in the Transaction Lab or Resilience Lab to accumulate statistically valid SLO data coverage.
            </p>
          </div>
        </div>
      )}

      {/* Live SLO Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider opacity-65">
            Availability
          </div>
          <div className="text-2xl font-mono font-bold mt-1">
            {sloReport.actualAvailabilityPercent !== null ? `${sloReport.actualAvailabilityPercent}%` : 'N/A'}
          </div>
          <div className="text-[11px] font-mono opacity-70 mt-1">
            Target: ≥ {state.sloConfig.availabilityTargetPercent}%
          </div>
        </div>

        <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider opacity-65">
            Business Tx Success
          </div>
          <div className="text-2xl font-mono font-bold text-[#354D36] dark:text-[#A9C7A5] mt-1">
            {sloReport.actualTransactionSuccessPercent !== null ? `${sloReport.actualTransactionSuccessPercent}%` : 'N/A'}
          </div>
          <div className="text-[11px] font-mono opacity-70 mt-1">
            Target: ≥ {state.sloConfig.transactionSuccessTargetPercent}%
          </div>
        </div>

        <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider opacity-65">
            Observed Error Rate
          </div>
          <div className="text-2xl font-mono font-bold mt-1">
            {sloReport.actualErrorRatePercent !== null ? `${sloReport.actualErrorRatePercent}%` : 'N/A'}
          </div>
          <div className="text-[11px] font-mono opacity-70 mt-1">
            Max Allowed: ≤ {state.sloConfig.maxErrorRatePercent}%
          </div>
        </div>

        <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider opacity-65">
            P95 Latency
          </div>
          <div className="text-2xl font-mono font-bold mt-1">
            {sloReport.actualP95LatencyMs !== null ? `${sloReport.actualP95LatencyMs} ms` : 'N/A'}
          </div>
          <div className="text-[11px] font-mono opacity-70 mt-1">
            Target: ≤ {state.sloConfig.p95LatencyTargetMs} ms
          </div>
        </div>

        <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider opacity-65">
            Error Budget Remaining
          </div>
          <div
            className={`text-2xl font-mono font-bold mt-1 ${
              sloReport.errorBudgetRemainingPercent < 25
                ? 'text-[#B94B49]'
                : 'text-[#354D36] dark:text-[#A9C7A5]'
            }`}
          >
            {`${sloReport.errorBudgetRemainingPercent}%`}
          </div>
          <div className="text-[11px] font-mono opacity-70 mt-1">
            Consumed: {`${sloReport.errorBudgetConsumedPercent}%`}
          </div>
        </div>

        <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider opacity-65">
            Telemetry Coverage
          </div>
          <div className="text-2xl font-mono font-bold mt-1">
            {sloReport.dataCoveragePercent}%
          </div>
          <div className="text-[11px] font-mono opacity-70 mt-1">
            Samples: {sloReport.sampleCount} ({sloReport.windowMinutes}m window)
          </div>
        </div>
      </div>

      {/* Intelligent Circuit Breaker + SLO Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Circuit Breaker Panel */}
        <div className="lg:col-span-6 bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#354D36]/12 pb-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
                Release & Dependency Protection
              </div>
              <h2 className="font-display text-xl font-bold uppercase">
                Intelligent Circuit Breaker State Machine
              </h2>
            </div>
            <span
              className={`px-2.5 py-1 rounded text-xs font-mono uppercase font-semibold ${
                cb.status === 'closed'
                  ? 'bg-[#D8E2DC] text-[#1B4332]'
                  : cb.status === 'half_open'
                    ? 'bg-[#FBF6EE] text-[#B07D3B]'
                    : 'bg-[#FDF2F2] text-[#A8383B]'
              }`}
            >
              STATE: {cb.status.toUpperCase()}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15">
              <div className="font-mono text-[10px] uppercase opacity-65">Consecutive Failures</div>
              <div className="text-base font-mono font-semibold mt-1">
                {cb.consecutiveFailures} / {cb.failureThreshold}
              </div>
            </div>
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15">
              <div className="font-mono text-[10px] uppercase opacity-65">Half-Open Probes</div>
              <div className="text-base font-mono font-semibold mt-1">
                {cb.halfOpenProbesPassed} / {cb.halfOpenProbesRequired} passed
              </div>
            </div>
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15">
              <div className="font-mono text-[10px] uppercase opacity-65">Bounded Retries</div>
              <div className="text-base font-mono font-semibold mt-1">
                {cb.retriesAttemptedInWindow} / {cb.boundedRetryLimit}
              </div>
            </div>
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15">
              <div className="font-mono text-[10px] uppercase opacity-65">Cooldown Window</div>
              <div className="text-base font-mono font-semibold mt-1">
                {Math.round(cb.cooldownMs / 1000)}s
              </div>
            </div>
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15">
              <div className="font-mono text-[10px] uppercase opacity-65">Rollback Loops</div>
              <div className="text-base font-mono font-semibold mt-1">
                {cb.rollbackLoopCount} / {cb.maxRollbackLoopsBeforeLock}
              </div>
            </div>
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15">
              <div className="font-mono text-[10px] uppercase opacity-65">Loop Prevention Lock</div>
              <div className="text-base font-mono font-semibold mt-1">
                {cb.loopLocked ? 'LOCKED' : 'CLEAR'}
              </div>
            </div>
          </div>

          {cb.lastTripReason && (
            <div className="p-3 rounded bg-[#FDF2F2] border border-[#A8383B]/30 text-xs text-[#A8383B]">
              <span className="font-mono uppercase font-semibold">Trip Reason: </span>
              {cb.lastTripReason}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="text-xs opacity-70 font-mono">
              Last transition: {new Date(cb.lastStateChangeAt).toLocaleTimeString()}
            </div>
            {canEditReleases && (
              <button
                type="button"
                onClick={() => void handleResetCircuitBreaker()}
                disabled={busy === 'reset-cb'}
                className="px-3.5 py-2 rounded-md bg-[#354D36] hover:bg-[#2a3e2b] text-[#F5F6EC] text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Circuit Breaker
              </button>
            )}
          </div>
        </div>

        {/* Configurable SLO Form */}
        <form
          onSubmit={handleSaveSloConfig}
          className="lg:col-span-6 bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-4"
        >
          <div className="border-b border-[#354D36]/12 pb-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
                Error Budget Policy
              </div>
              <h2 className="font-display text-xl font-bold uppercase">
                Configure SLO Targets & Window
              </h2>
            </div>
            <button
              type="submit"
              disabled={!canManageWorkspace || busy === 'save-slo'}
              className="px-3.5 py-2 rounded-md bg-[#354D36] hover:bg-[#2a3e2b] text-[#F5F6EC] text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              Save SLO Targets
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                Availability Target (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="80"
                max="100"
                value={configForm.availabilityTargetPercent}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    availabilityTargetPercent: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              />
            </div>

            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                Business Tx Success Target (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="80"
                max="100"
                value={configForm.transactionSuccessTargetPercent}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    transactionSuccessTargetPercent: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              />
            </div>

            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                Max Allowed Error Rate (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="50"
                value={configForm.maxErrorRatePercent}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    maxErrorRatePercent: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              />
            </div>

            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                P95 Latency Target (ms)
              </label>
              <input
                type="number"
                step="50"
                min="50"
                max="10000"
                value={configForm.p95LatencyTargetMs}
                onChange={(e) =>
                  setConfigForm({ ...configForm, p95LatencyTargetMs: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              />
            </div>

            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                Measurement Window (Minutes)
              </label>
              <input
                type="number"
                min="5"
                max="1440"
                value={configForm.measurementWindowMinutes}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    measurementWindowMinutes: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              />
            </div>

            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                Minimum Sample Count
              </label>
              <input
                type="number"
                min="1"
                max="100"
                value={configForm.minSampleCount}
                onChange={(e) =>
                  setConfigForm({ ...configForm, minSampleCount: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              />
            </div>
          </div>
        </form>
      </div>

      {/* Disaster Recovery & Restart Reconciliation + Rollback History Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Disaster Recovery & Restart Reconciliation */}
        <div className="lg:col-span-6 bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-4">
          <div className="border-b border-[#354D36]/12 pb-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
                Disaster Recovery & Continuity
              </div>
              <h2 className="font-display text-xl font-bold uppercase">
                State Snapshots & Restart Reconciliation
              </h2>
            </div>
            {dr.interruptedReleaseHeld && (
              <span className="px-2.5 py-1 rounded bg-[#FDF2F2] text-[#A8383B] text-xs font-mono uppercase font-semibold">
                RECONCILIATION REQUIRED
              </span>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 bg-white/70 dark:bg-[#111612] rounded border border-[#354D36]/15 space-y-1">
              <div className="font-mono text-[10px] uppercase opacity-70">
                Reconciliation Status: {dr.restartReconciliationStatus.toUpperCase()}
              </div>
              <div>{dr.reconciliationMessage}</div>
              <div className="text-[11px] font-mono opacity-70">
                Last Snapshot: {dr.lastSnapshotSavedAt ? new Date(dr.lastSnapshotSavedAt).toLocaleString() : 'Active in-memory'} • Backup Mode: {dr.backupProcedureStatus}
              </div>
            </div>

            {dr.interruptedReleaseHeld && canEditReleases && (
              <div className="p-4 rounded bg-[#FDF2F2] border border-[#A8383B]/40 space-y-3">
                <div className="font-mono uppercase font-semibold text-[#A8383B]">
                  Interrupted Release Held — Select Operator Reconciliation Action:
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReconcileRelease('rollback_to_stable')}
                    disabled={busy !== null}
                    className="px-3 py-1.5 rounded bg-[#A8383B] text-white text-xs font-medium cursor-pointer"
                  >
                    Rollback to Verified Stable V1
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReconcileRelease('resume_canary')}
                    disabled={busy !== null}
                    className="px-3 py-1.5 rounded bg-[#1B4332] text-white text-xs font-medium cursor-pointer"
                  >
                    Resume Canary Monitoring
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleExportSnapshot()}
                disabled={busy !== null}
                className="px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Configuration Snapshot
              </button>
              {canEditReleases && !dr.interruptedReleaseHeld && (
                <button
                  type="button"
                  onClick={() => void handleSimulateInterruptedRestart()}
                  disabled={busy !== null}
                  className="px-3 py-2 rounded border border-[#B07D3B]/40 bg-[#FBF6EE] text-[#B07D3B] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <ServerCrash className="w-3.5 h-3.5" />
                  Test Interrupted Release Restart
                </button>
              )}
            </div>

            {canManageWorkspace && (
              <div className="pt-3 border-t border-[#354D36]/12 space-y-2">
                <label className="block font-mono uppercase text-[10px] opacity-70">
                  Restore Configuration Snapshot (JSON)
                </label>
                <textarea
                  rows={3}
                  value={restoreJson}
                  onChange={(e) => setRestoreJson(e.target.value)}
                  placeholder="Paste exported configuration JSON snapshot here to restore..."
                  className="w-full p-2.5 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void handleRestoreSnapshot()}
                  disabled={busy === 'restore-dr'}
                  className="px-3 py-1.5 rounded bg-[#354D36] text-[#F5F6EC] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore Snapshot
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Rollback History Ledger */}
        <div className="lg:col-span-6 bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-4">
          <div className="border-b border-[#354D36]/12 pb-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
                Atomic Traffic Reversion
              </div>
              <h2 className="font-display text-xl font-bold uppercase">
                Verified Stable Version & Rollback History
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded bg-[#D8E2DC] text-[#1B4332] text-xs font-mono">
              Verified Baseline: {state.lastKnownVerifiedStableVersion}
            </span>
          </div>

          {rollbackHistory.length === 0 ? (
            <div className="p-8 text-center rounded bg-white/60 dark:bg-[#111612] border border-[#354D36]/15 text-xs opacity-75">
              No automatic or manual rollbacks recorded in this session yet.
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto">
              {rollbackHistory.map((item) => (
                <div key={item.id} className="p-3.5 rounded border border-[#354D36]/15 bg-white/75 dark:bg-[#111612] text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">
                      Candidate {item.fromCandidatePercent}% → Stable {item.toStablePercent}% ({item.restoredStableVersion})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase ${
                        item.outcome === 'completed'
                          ? 'bg-[#D8E2DC] text-[#1B4332]'
                          : 'bg-[#FDF2F2] text-[#A8383B]'
                      }`}
                    >
                      {item.outcome.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="opacity-80">{item.reason}</div>
                  <div className="flex items-center justify-between text-[11px] font-mono opacity-65">
                    <span>Trigger: {item.triggerType} • By: {item.actorEmail}</span>
                    <span>
                      Recovery Probes: {item.recoveryTransactionsPassed ? 'PASSED' : 'PENDING / FAILED'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ResilienceLabPageProps {
  state: SystemState;
  onStateChange: (next: SystemState) => void;
}

const FAULT_SCENARIOS: Array<{
  id: ResilienceScenarioId;
  title: string;
  category: string;
  description: string;
  expectedBehavior: string;
}> = [
  {
    id: 'checkout_failure',
    title: 'Checkout HTTP 502 Payment Failure',
    category: 'HTTP Availability',
    description: 'Injects an HTTP 502 failure inside the isolated candidate checkout pipeline.',
    expectedBehavior: 'Candidate fails contract & transaction verification; automatic rollback to Stable V1.',
  },
  {
    id: 'incorrect_order_amount',
    title: 'Silent Total Calculation Corruption ($0.00)',
    category: 'Business Semantic Fault',
    description: 'Candidate returns HTTP 200 OK, but charges $0.00 instead of the calculated order total.',
    expectedBehavior: 'DeployShield AI semantic invariant check catches total mismatch and triggers rollback.',
  },
  {
    id: 'missing_order_persistence',
    title: 'Silent Missing Order Confirmation / Persistence',
    category: 'Data Integrity Fault',
    description: 'Candidate returns HTTP 200 OK without persisting order confirmation ID or storage record.',
    expectedBehavior: 'Contract assertion detects missing orderId/persistence and aborts canary.',
  },
  {
    id: 'dependency_unavailable',
    title: 'Downstream Payment Gateway Unavailable',
    category: 'Dependency Outage',
    description: 'Simulates an unreachable payment/inventory downstream service on candidate v2.',
    expectedBehavior: 'Circuit breaker & rollback engine isolate candidate failure and revert traffic.',
  },
  {
    id: 'excessive_latency',
    title: 'P95 Latency Spike & Request Timeout Breach',
    category: 'Performance Degradation',
    description: 'Injects synthetic tail latency breaching the configured P95 latency SLO threshold.',
    expectedBehavior: 'Latency breach trips circuit breaker and triggers protective rollback.',
  },
  {
    id: 'invalid_response_schema',
    title: 'Malformed JSON Response Schema',
    category: 'Contract Drift',
    description: 'Candidate omits required JSON contract fields expected by frontend consumers.',
    expectedBehavior: 'JSON path assertion fails immediately and blocks release promotion.',
  },
  {
    id: 'shared_dependency_failure',
    title: 'Shared Database / Dependency Failure (Both V1 & V2)',
    category: 'Dual-Version Incident',
    description: 'Simulates a shared database outage affecting both Candidate V2 and Stable V1.',
    expectedBehavior: 'Rollback engine detects V1 is also degraded and escalates a SEV-1 dual-version incident instead of claiming recovery.',
  },
];

export const ResilienceLabPage: React.FC<ResilienceLabPageProps> = ({
  state,
  onStateChange,
}) => {
  const { canEditReleases } = useAuthWorkspace();
  const [selectedScenario, setSelectedScenario] = useState<ResilienceScenarioId>('incorrect_order_amount');
  const [targetEnv, setTargetEnv] = useState<ProjectEnvironment>('staging');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const experiments = state.resilienceRuns || [];

  const handleRunExperiment = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await api.runResilienceExperiment({
        scenario: selectedScenario,
        environment: targetEnv,
      });
      onStateChange(res.state);
      if (res.experiment.status === 'blocked_production') {
        setErrorMsg(res.experiment.summary);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Experiment failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[#354D36] dark:text-[#A9C7A5] mb-1">
            <FlaskConical className="w-3.5 h-3.5" />
            Controlled Chaos & Resilience Engineering Lab
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight">
            Isolated Fault Injection & Autonomous Recovery Verification
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1">
            Execute bounded, authenticated resilience experiments against the isolated ShieldMart test harness with automatic post-run cleanup.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded bg-[#D8E2DC] text-[#1B4332] text-xs font-mono uppercase font-semibold">
            ISOLATED HARNESS ONLY • AUTO-CLEANUP ENABLED
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded bg-[#FDF2F2] border border-[#A8383B]/40 text-xs text-[#A8383B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Scenario Selector + Execution Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-4">
          <div className="border-b border-[#354D36]/12 pb-3">
            <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
              Fault Catalogue (7 Scenarios)
            </div>
            <h2 className="font-display text-xl font-bold uppercase">
              Select Controlled Fault Scenario
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {FAULT_SCENARIOS.map((item) => {
              const active = selectedScenario === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedScenario(item.id)}
                  className={`text-left p-4 rounded-md border transition-all cursor-pointer ${
                    active
                      ? 'border-[#354D36] bg-[#354D36]/10'
                      : 'border-[#354D36]/15 bg-white/75 dark:bg-[#111612] hover:bg-[#E5E8CE]/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-[#D8E2DC] text-[#1B4332]">
                      {item.category}
                    </span>
                    {active && <CheckCircle2 className="w-4 h-4 text-[#354D36]" />}
                  </div>
                  <div className="font-bold text-sm mt-2">
                    {item.title}
                  </div>
                  <p className="text-xs opacity-75 mt-1">{item.description}</p>
                  <div className="text-[11px] font-mono text-[#354D36] dark:text-[#A9C7A5] mt-2 pt-2 border-t border-[#354D36]/15">
                    Expected: {item.expectedBehavior}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Execution Guardrails */}
        <div className="lg:col-span-4 bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-5">
          <div className="border-b border-[#354D36]/12 pb-3">
            <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
              Safety Guardrails
            </div>
            <h2 className="font-display text-xl font-bold uppercase">
              Experiment Execution Controls
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-mono uppercase text-[10px] opacity-70 mb-1">
                Target Environment Guardrail
              </label>
              <select
                value={targetEnv}
                onChange={(e) => setTargetEnv(e.target.value as ProjectEnvironment)}
                className="w-full px-3 py-2 rounded border border-[#354D36]/25 bg-white dark:bg-[#111612] font-mono"
              >
                <option value="development">development (Isolated Harness Allowed)</option>
                <option value="staging">staging (Isolated Harness Allowed)</option>
                <option value="production">production (Strictly Blocked by Guardrail)</option>
              </select>
            </div>

            <div className="p-3.5 rounded bg-white/70 dark:bg-[#111612] border border-[#354D36]/15 space-y-1.5">
              <div className="font-mono text-[10px] uppercase text-[#354D36] dark:text-[#A9C7A5] font-semibold">
                Mandatory Lab Invariants
              </div>
              <ul className="space-y-1 opacity-80 list-disc list-inside">
                <li>Requires authenticated Owner, Admin, or Developer role</li>
                <li>Strictly blocked when target environment is Production</li>
                <li>Bounded to single deterministic execution cycle</li>
                <li>Automatic fault state cleanup after verification completes</li>
              </ul>
            </div>

            {canEditReleases ? (
              <button
                type="button"
                onClick={() => void handleRunExperiment()}
                disabled={running}
                className="w-full py-3 rounded-md bg-[#354D36] hover:bg-[#2a3e2b] text-[#F5F6EC] text-xs font-mono uppercase tracking-wider font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                {running ? 'Executing Bounded Experiment...' : 'Run Controlled Fault Experiment'}
              </button>
            ) : (
              <div className="p-3 rounded bg-[#FBF6EE] border border-[#B07D3B]/30 text-[#B07D3B]">
                Read-only role: Owner, Admin, or Developer permissions required to trigger fault injection.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Experiment History Ledger */}
      <div className="bg-[#F5F6EC] dark:bg-[#19201A] border border-[#354D36]/15 rounded-lg p-6 space-y-4">
        <div className="border-b border-[#354D36]/12 pb-3 flex items-center justify-between">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-[#354D36] dark:text-[#A9C7A5]">
              Verification Evidence
            </div>
            <h2 className="font-display text-xl font-bold uppercase">
              Resilience Experiment Execution Ledger ({experiments.length})
            </h2>
          </div>
        </div>

        {experiments.length === 0 ? (
          <div className="p-8 text-center rounded bg-white/60 dark:bg-[#111612] border border-[#354D36]/15 text-xs opacity-75">
            No resilience experiments executed in this session yet. Select one of the 7 fault scenarios above and run a bounded test.
          </div>
        ) : (
          <div className="space-y-3">
            {experiments.map((exp) => (
              <div key={exp.id} className="p-4 rounded border border-[#354D36]/15 bg-white/75 dark:bg-[#111612] text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold uppercase">
                      {exp.title}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#E5E8CE]/60 border border-[#354D36]/20 font-mono text-[10px]">
                      {exp.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-[#D8E2DC] text-[#1B4332]">
                      DETECTED: {exp.detectedByEngine ? 'YES' : 'NO'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#D8E2DC] text-[#1B4332]">
                      AUTO-CLEANUP: {exp.cleanedUpAutomatically ? 'VERIFIED' : 'PENDING'}
                    </span>
                  </div>
                </div>
                <div>{exp.summary}</div>
                <div className="text-[11px] font-mono opacity-65">
                  Initiated by {exp.actorEmail} • Started {new Date(exp.startedAt).toLocaleTimeString()} • Completed {new Date(exp.completedAt).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
