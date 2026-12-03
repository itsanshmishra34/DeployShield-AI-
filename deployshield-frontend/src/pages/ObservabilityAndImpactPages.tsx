import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calculator,
  CheckCircle2,
  Clock,
  FileTerminal,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatFullDateTime, formatLatency } from '../lib/format';
import type { StructuredLogItem, SystemState } from '../types';

// --- 1. Centralized Log Explorer & Advanced Observability Page ---
export function LogExplorerPage({ state }: { state: SystemState }) {
  const [logs, setLogs] = useState<StructuredLogItem[]>([]);
  const [level, setLevel] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [windowMinutes, setWindowMinutes] = useState<number>(60);
  const [correlationId, setCorrelationId] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const sinceIso =
        windowMinutes > 0
          ? new Date(Date.now() - windowMinutes * 60_000).toISOString()
          : undefined;
      const res = await api.getLogs({
        level,
        search: search.trim() || undefined,
        correlationId: correlationId.trim() || undefined,
        since: sinceIso,
        limit: 200,
      });
      setLogs(res.logs);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [level, windowMinutes, correlationId, search]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs, state.updatedAt]);

  const obs = state.observability;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Structured Telemetry · P50 / P95 / P99 Latency & Correlation IDs
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Observability & Centralized Log Explorer
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void fetchLogs()}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3.5 py-2 text-xs font-medium self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Stream</span>
        </button>
      </div>

      {/* Advanced Observability KPI Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          ['Throughput', `${obs.throughputPerMinute}/min`],
          ['Error Rate', `${obs.errorRatePercent}%`],
          ['P50 Latency', formatLatency(obs.p50LatencyMs)],
          ['P95 Latency', formatLatency(obs.p95LatencyMs)],
          ['P99 Latency', formatLatency(obs.p99LatencyMs)],
          ['Biz Success', `${obs.businessTransactionSuccessRatePercent}%`],
          [
            'Avg Detect',
            obs.avgDetectionTimeSeconds !== null
              ? `${obs.avgDetectionTimeSeconds}s`
              : '—',
          ],
          [
            'Avg Recovery',
            obs.avgRecoveryTimeSeconds !== null
              ? `${obs.avgRecoveryTimeSeconds}s`
              : '—',
          ],
        ].map(([label, val]) => (
          <div
            key={label}
            className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-3.5"
          >
            <div className="text-[11px] opacity-65">{label}</div>
            <div className="font-mono text-base font-bold tabular-nums mt-1">
              {val}
            </div>
          </div>
        ))}
      </section>

      {/* Log Explorer Filter Bar */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search event, message, orderId, or metadata..."
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] pl-8 pr-3 py-1.5 text-xs"
            />
          </div>

          <input
            type="text"
            value={correlationId}
            onChange={(e) => setCorrelationId(e.target.value)}
            placeholder="Filter correlationId (e.g. req-0001)"
            className="w-52 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-1.5 text-xs font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white dark:bg-[#111612] p-1">
            {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`rounded px-2.5 py-1 text-xs font-mono uppercase ${
                  level === lvl ? 'bg-[#354D36] text-[#F5F6EC]' : 'opacity-75'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <select
            value={windowMinutes}
            onChange={(e) => setWindowMinutes(Number(e.target.value))}
            aria-label="Time window"
            className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-2.5 py-1.5 text-xs font-mono"
          >
            <option value={15}>Last 15m</option>
            <option value={60}>Last 1h</option>
            <option value={1440}>Last 24h</option>
            <option value={0}>All Time</option>
          </select>
        </div>
      </section>

      {/* Structured Logs Table */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileTerminal className="h-6 w-6 mx-auto opacity-50" />
            <p className="font-display text-xl font-bold uppercase">
              No structured log entries match your filter
            </p>
            <p className="text-xs opacity-70">
              Adjust the severity level, correlation ID, or time window to inspect server-side structured logs.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#354D36]/12 dark:border-[#789575]/20 bg-[#E5E8CE]/45 dark:bg-[#111612] opacity-75">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-3 py-2.5 font-medium">Level</th>
                  <th className="px-3 py-2.5 font-medium">Correlation ID</th>
                  <th className="px-3 py-2.5 font-medium">Event</th>
                  <th className="px-4 py-2.5 font-medium">Message & Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10 dark:divide-[#789575]/15 font-mono">
                {logs.map((item) => (
                  <tr key={item.id} className="hover:bg-[#E5E8CE]/25 dark:hover:bg-[#232D24]">
                    <td className="px-4 py-2.5 whitespace-nowrap opacity-70">
                      {formatFullDateTime(item.timestamp)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`uppercase font-semibold ${
                          item.level === 'error'
                            ? 'text-[#B94B49]'
                            : item.level === 'warn'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[#354D36] dark:text-[#A9C7A5]'
                        }`}
                      >
                        {item.level}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setCorrelationId(item.correlationId)}
                        className="underline hover:text-[#354D36]"
                      >
                        {item.correlationId}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold">
                      {item.event}
                    </td>
                    <td className="px-4 py-2.5 font-sans">
                      <div className="font-medium">{item.message}</div>
                      {Object.keys(item.metadata ?? {}).length > 0 && (
                        <div className="font-mono text-[11px] opacity-65 mt-0.5 break-all">
                          {JSON.stringify(item.metadata)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// --- 2. Business Impact Analytics Page ---
export function BusinessImpactPage({ state }: { state: SystemState }) {
  // User-defined optional financial calculator inputs (explicitly separated from measured telemetry)
  const [avgOrderValueUsd, setAvgOrderValueUsd] = useState<number>(85);
  const [expectedOrdersPerMinute, setExpectedOrdersPerMinute] = useState<number>(18);
  const [manualMttrMinutes, setManualMttrMinutes] = useState<number>(45);

  const measured = useMemo(() => {
    const checkoutReqs = state.recentRequests.filter((r) => r.endpoint === 'checkout');
    const successfulTransactions = checkoutReqs.filter((r) => r.success).length;
    const failedTransactions = checkoutReqs.filter((r) => !r.success).length;
    const detectedRegressions = state.incidents.length;
    const completedRollbacks = state.incidents.filter(
      (i) => i.triggerType === 'auto_rollback' || i.triggerType === 'manual_rollback'
    ).length;
    const escalatedIncidents = state.incidents.filter(
      (i) => i.status === 'escalated' || i.triggerType === 'dual_version_escalation'
    ).length;
    const verifiedRecoveries = state.incidents.filter(
      (i) => i.status === 'recovered'
    ).length;

    return {
      successfulTransactions,
      failedTransactions,
      detectedRegressions,
      completedRollbacks,
      escalatedIncidents,
      verifiedRecoveries,
      avgDetectionSeconds: state.observability.avgDetectionTimeSeconds,
      avgRecoverySeconds: state.observability.avgRecoveryTimeSeconds,
      deploymentSuccessRatePercent: state.observability.deploymentSuccessRatePercent,
    };
  }, [state]);

  const modeledExposure = useMemo(() => {
    const canaryShare = state.policy.initialCanaryPercent / 100;
    const unmitigatedFailedOrders =
      expectedOrdersPerMinute * manualMttrMinutes * canaryShare;
    const unmitigatedRevenueAtRisk = unmitigatedFailedOrders * avgOrderValueUsd;

    const actualRecoveryMinutes =
      measured.avgRecoverySeconds !== null
        ? Math.max(0.25, measured.avgRecoverySeconds / 60)
        : 0.5;
    const mitigatedFailedOrders =
      expectedOrdersPerMinute * actualRecoveryMinutes * canaryShare;
    const mitigatedRevenueAtRisk = mitigatedFailedOrders * avgOrderValueUsd;
    const modeledProtectedDelta = Math.max(
      0,
      unmitigatedRevenueAtRisk - mitigatedRevenueAtRisk
    );

    return {
      unmitigatedFailedOrders: Math.round(unmitigatedFailedOrders),
      unmitigatedRevenueAtRisk: Math.round(unmitigatedRevenueAtRisk),
      mitigatedRevenueAtRisk: Math.round(mitigatedRevenueAtRisk),
      modeledProtectedDelta: Math.round(modeledProtectedDelta),
    };
  }, [
    avgOrderValueUsd,
    expectedOrdersPerMinute,
    manualMttrMinutes,
    state.policy.initialCanaryPercent,
    measured.avgRecoverySeconds,
  ]);

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
          Authoritative Server Telemetry · Strict Separation of Measured vs Modeled Impact
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
          Business Impact & Reliability Analytics
        </h1>
        <p className="text-xs sm:text-sm opacity-75 mt-1 max-w-2xl">
          Inspect measured transaction outcomes, detected business regressions, rollback and recovery durations, and model financial exposure using your organization&apos;s own unit economics.
        </p>
      </div>

      {/* Measured Operational Telemetry (Authoritative Server Facts) */}
      <section className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
              1. Measured Operational Results (Non-Hypothetical)
            </span>
            <h2 className="font-display text-2xl font-bold uppercase mt-0.5">
              Recorded Transaction & Recovery Ledger
            </h2>
          </div>
          <BarChart3 className="h-5 w-5 text-[#354D36] dark:text-[#A9C7A5]" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#354D36]" />
              <span>Successful Transactions</span>
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1 text-[#354D36] dark:text-[#A9C7A5]">
              {measured.successfulTransactions}
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <ShieldAlert className="h-3.5 w-3.5 text-[#B94B49]" />
              <span>Failed Transactions</span>
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1 text-[#B94B49]">
              {measured.failedTransactions}
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <Activity className="h-3.5 w-3.5" />
              <span>Detected Regressions</span>
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1">
              {measured.detectedRegressions}
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <TrendingUp className="h-3.5 w-3.5 text-[#354D36]" />
              <span>Verified Recoveries</span>
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1">
              {measured.verifiedRecoveries} / {measured.completedRollbacks} rollbacks
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <Clock className="h-3.5 w-3.5" />
              <span>Measured Avg Detection to Rollback</span>
            </div>
            <div className="font-mono text-xl font-bold mt-1">
              {measured.avgDetectionSeconds !== null
                ? `${measured.avgDetectionSeconds} seconds`
                : 'No rollbacks recorded yet'}
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <Clock className="h-3.5 w-3.5" />
              <span>Measured Avg Recovery Verification Time</span>
            </div>
            <div className="font-mono text-xl font-bold mt-1">
              {measured.avgRecoverySeconds !== null
                ? `${measured.avgRecoverySeconds} seconds`
                : 'No recovery verifications yet'}
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-4">
            <div className="flex items-center gap-1.5 text-xs opacity-70">
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Deployment Reliability Rate</span>
            </div>
            <div className="font-mono text-xl font-bold mt-1">
              {measured.deploymentSuccessRatePercent}%
            </div>
          </div>
        </div>
      </section>

      {/* Optional User-Defined Financial Impact Calculator (Clearly Labelled as Hypothetical Model) */}
      <section className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-4 border-b border-[#354D36]/12 dark:border-[#789575]/20">
          <div>
            <span className="text-xs font-mono text-amber-800 dark:text-amber-300">
              2. Optional User-Defined Financial Impact Calculator (Hypothetical Simulation)
            </span>
            <h2 className="font-display text-2xl font-bold uppercase mt-0.5">
              Modeled Canary Exposure Calculator
            </h2>
            <p className="text-xs opacity-75 mt-0.5">
              These figures are calculated from your custom unit-economics assumptions below and are never presented as measured accounting revenue.
            </p>
          </div>
          <Calculator className="h-5 w-5 text-[#354D36] dark:text-[#A9C7A5] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">
              Assumed Average Order Value ($ USD)
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              value={avgOrderValueUsd}
              onChange={(e) => setAvgOrderValueUsd(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">
              Assumed Checkout Volume (Orders / Minute)
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={expectedOrdersPerMinute}
              onChange={(e) =>
                setExpectedOrdersPerMinute(Math.max(1, Number(e.target.value)))
              }
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">
              Baseline Manual Incident MTTR (Minutes)
            </label>
            <input
              type="number"
              min={1}
              max={1440}
              value={manualMttrMinutes}
              onChange={(e) => setManualMttrMinutes(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="rounded-md border border-[#354D36]/15 bg-white/50 dark:bg-[#111612] p-4">
            <div className="text-xs opacity-70">
              Modeled Unmitigated Exposure ({state.policy.initialCanaryPercent}% Canary ·{' '}
              {manualMttrMinutes}m Manual MTTR)
            </div>
            <div className="font-mono text-xl font-bold mt-1">
              ${modeledExposure.unmitigatedRevenueAtRisk.toLocaleString()} (
              {modeledExposure.unmitigatedFailedOrders} orders)
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/15 bg-white/50 dark:bg-[#111612] p-4">
            <div className="text-xs opacity-70">
              Modeled Exposure Under Autonomous Rollback
            </div>
            <div className="font-mono text-xl font-bold mt-1">
              ${modeledExposure.mitigatedRevenueAtRisk.toLocaleString()}
            </div>
          </div>

          <div className="rounded-md border border-[#354D36]/30 bg-[#E5E8CE]/75 dark:bg-[#232D24] p-4">
            <div className="text-xs font-medium">
              Modeled Hypothetical Protected Delta per Incident
            </div>
            <div className="font-mono text-xl font-bold text-[#354D36] dark:text-[#A9C7A5] mt-1">
              ${modeledExposure.modeledProtectedDelta.toLocaleString()}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
