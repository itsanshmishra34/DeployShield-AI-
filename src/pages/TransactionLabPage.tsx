import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  GitCompare,
  Play,
  Search,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import type {
  CheckoutExecutionResponse,
  RequestMetricRecord,
  SystemState,
} from '../types';
import type { SideBySideComparisonResponse } from '../lib/api';
import {
  formatCurrency,
  formatFaultModeLabel,
  formatSourceLabel,
  formatTimestamp,
} from '../lib/format';

interface TransactionLabPageProps {
  state: SystemState;
  busyAction: string | null;
  lastLabResult: CheckoutExecutionResponse | null;
  lastComparison: SideBySideComparisonResponse | null;
  onRunHealthCheck: (version: 'v1' | 'v2' | 'both') => void;
  onRunLabCheckout: (targetVersion: 'auto' | 'v1' | 'v2', productId: string) => void;
  onRunSideBySideCompare: (productId: string) => void;
  onRunBatchTraffic: (count: number) => void;
  onRunGuidedDrill: () => void;
}

type LogFilter = 'all' | 'checkout' | 'health' | 'v1' | 'v2' | 'failed';

export function TransactionLabPage({
  state,
  busyAction,
  lastLabResult,
  lastComparison,
  onRunHealthCheck,
  onRunLabCheckout,
  onRunSideBySideCompare,
  onRunBatchTraffic,
  onRunGuidedDrill,
}: TransactionLabPageProps) {
  const [selectedProductId, setSelectedProductId] = useState(
    state.products[0]?.id ?? 'prod-kettle-01'
  );
  const [filter, setFilter] = useState<LogFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const latestV1Health = useMemo(
    () =>
      lastComparison?.v1Health ??
      state.recentRequests.find((r) => r.version === 'v1' && r.endpoint === 'health') ??
      null,
    [lastComparison, state.recentRequests]
  );

  const latestV2Health = useMemo(
    () =>
      lastComparison?.v2Health ??
      state.recentRequests.find((r) => r.version === 'v2' && r.endpoint === 'health') ??
      null,
    [lastComparison, state.recentRequests]
  );

  const latestV1Checkout = useMemo(
    () =>
      lastComparison?.v1Checkout.request ??
      state.recentRequests.find((r) => r.version === 'v1' && r.endpoint === 'checkout') ??
      null,
    [lastComparison, state.recentRequests]
  );

  const latestV2Checkout = useMemo(
    () =>
      lastComparison?.v2Checkout.request ??
      state.recentRequests.find((r) => r.version === 'v2' && r.endpoint === 'checkout') ??
      null,
    [lastComparison, state.recentRequests]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.recentRequests.filter((req) => {
      if (filter === 'checkout' && req.endpoint !== 'checkout') return false;
      if (filter === 'health' && req.endpoint !== 'health') return false;
      if (filter === 'v1' && req.version !== 'v1') return false;
      if (filter === 'v2' && req.version !== 'v2') return false;
      if (filter === 'failed' && req.success) return false;
      if (q) {
        const haystack = [
          req.id,
          req.orderId ?? '',
          req.errorCode ?? '',
          req.errorMessage ?? '',
          req.version,
          req.endpoint,
          req.source,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [state.recentRequests, filter, searchQuery]);

  const toggleExpand = (req: RequestMetricRecord) => {
    setExpandedId((prev) => (prev === req.id ? null : req.id));
  };

  return (
    <div className="space-y-6">
      {/* Lab Header */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-mono tabular-nums text-[#151A16]/65">
              Routing: V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}% · V2 failure streak: {state.consecutiveCandidateFailures}/{state.consecutiveFailureThreshold}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#151A16] mt-1">
              Transaction Lab
            </h1>
            <p className="text-sm text-[#151A16]/75 mt-1 max-w-2xl">
              Compare Stable V1 and Candidate V2 side-by-side on identical checkout payloads, probe health endpoints, and stream real telemetry into the protection engine.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onRunSideBySideCompare(selectedProductId)}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <GitCompare className="h-4 w-4" aria-hidden="true" />
              <span>
                {busyAction === 'compare'
                  ? 'Comparing V1 vs V2...'
                  : 'Run Side-by-Side Test'}
              </span>
            </button>

            <button
              type="button"
              onClick={onRunGuidedDrill}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/60 px-4 py-2.5 text-sm font-medium text-[#151A16] hover:bg-[#E5E8CE] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Play className="h-4 w-4 text-[#354D36]" aria-hidden="true" />
              <span>
                {busyAction === 'guided-drill' ? 'Running...' : 'End-to-End Drill'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Side-by-Side Transaction Test Results */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-b border-[#354D36]/12">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
              Side-by-Side Transaction Comparison
            </h2>
            <p className="text-xs text-[#151A16]/65 mt-0.5">
              Direct contrast between latest real Stable V1 and Candidate V2 health checks and checkout transactions.
            </p>
          </div>
          <span className="font-mono text-xs text-[#354D36]">
            V2 Mode: {formatFaultModeLabel(state.candidateFaultMode)}
          </span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#354D36]/12 lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
          {/* Stable V1 Column */}
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-[#354D36]">
                  Stable V1
                </h3>
                <div className="font-mono text-xs text-[#151A16]/60">
                  shieldmart-checkout-v1 · {state.traffic.stablePercent}% traffic
                </div>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#354D36]">
                {state.versions.v1.checkoutSuccessRate !== null
                  ? `${state.versions.v1.checkoutSuccessRate}% pass`
                  : 'Untested'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-[#354D36]/15 bg-[#E5E8CE]/35 p-3.5 space-y-1">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[#151A16]/65">Latest /health Probe</span>
                  {latestV1Health ? (
                    <span className="font-semibold text-[#354D36]">
                      HTTP {latestV1Health.httpStatus} · {latestV1Health.latencyMs.toFixed(1)} ms
                    </span>
                  ) : (
                    <span className="text-[#151A16]/45">Not run</span>
                  )}
                </div>
                {latestV1Health && (
                  <div className="font-mono text-[11px] text-[#151A16]/60">
                    {latestV1Health.id} · {formatTimestamp(latestV1Health.timestamp)}
                  </div>
                )}
              </div>

              <div className="rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/45 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[#151A16]/65">Latest /checkout Transaction</span>
                  {latestV1Checkout ? (
                    <span
                      className={`font-semibold ${
                        latestV1Checkout.success ? 'text-[#354D36]' : 'text-[#B94B49]'
                      }`}
                    >
                      HTTP {latestV1Checkout.httpStatus} · {latestV1Checkout.success ? 'Verified' : 'Failed'}
                    </span>
                  ) : (
                    <span className="text-[#151A16]/45">Not run</span>
                  )}
                </div>
                {latestV1Checkout ? (
                  <>
                    <div className="font-mono text-[11px] text-[#151A16]/80">
                      {latestV1Checkout.id} · {latestV1Checkout.orderId ?? '—'} ·{' '}
                      {latestV1Checkout.latencyMs.toFixed(1)} ms
                    </div>
                    {latestV1Checkout.amountCents !== null && (
                      <div className="font-mono text-[11px] text-[#151A16]/65">
                        Settled {formatCurrency(latestV1Checkout.amountCents)} at{' '}
                        {formatTimestamp(latestV1Checkout.timestamp)}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[#151A16]/55">
                    Click &ldquo;Run Side-by-Side Test&rdquo; above to execute identical payloads on V1 and V2.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Candidate V2 Column */}
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16]">
                  Candidate V2
                </h3>
                <div className="font-mono text-xs text-[#151A16]/60">
                  shieldmart-checkout-v2 · {state.traffic.candidatePercent}% traffic
                </div>
              </div>
              <span
                className={`font-mono text-sm font-semibold tabular-nums ${
                  state.versions.v2.checkoutFailed > 0 ? 'text-[#B94B49]' : 'text-[#354D36]'
                }`}
              >
                {state.versions.v2.checkoutSuccessRate !== null
                  ? `${state.versions.v2.checkoutSuccessRate}% pass`
                  : 'Untested'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-[#354D36]/15 bg-[#E5E8CE]/35 p-3.5 space-y-1">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[#151A16]/65">Latest /health Probe</span>
                  {latestV2Health ? (
                    <span className="font-semibold text-[#354D36]">
                      HTTP {latestV2Health.httpStatus} · {latestV2Health.latencyMs.toFixed(1)} ms
                    </span>
                  ) : (
                    <span className="text-[#151A16]/45">Not run</span>
                  )}
                </div>
                {latestV2Health && (
                  <div className="font-mono text-[11px] text-[#151A16]/60">
                    {latestV2Health.id} · {formatTimestamp(latestV2Health.timestamp)}
                  </div>
                )}
              </div>

              <div
                className={`rounded-md border p-3.5 space-y-1.5 ${
                  latestV2Checkout && !latestV2Checkout.success
                    ? 'border-[#B94B49]/40 bg-[#B94B49]/8'
                    : 'border-[#354D36]/20 bg-[#E5E8CE]/45'
                }`}
              >
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[#151A16]/65">Latest /checkout Transaction</span>
                  {latestV2Checkout ? (
                    <span
                      className={`font-semibold ${
                        latestV2Checkout.success ? 'text-[#354D36]' : 'text-[#B94B49]'
                      }`}
                    >
                      HTTP {latestV2Checkout.httpStatus} ·{' '}
                      {latestV2Checkout.success ? 'Verified' : latestV2Checkout.errorCode ?? 'Failed'}
                    </span>
                  ) : (
                    <span className="text-[#151A16]/45">Not run</span>
                  )}
                </div>
                {latestV2Checkout ? (
                  <>
                    <div className="font-mono text-[11px] text-[#151A16]/80">
                      {latestV2Checkout.id} · {latestV2Checkout.latencyMs.toFixed(1)} ms ·{' '}
                      {formatTimestamp(latestV2Checkout.timestamp)}
                    </div>
                    {latestV2Checkout.errorMessage ? (
                      <p className="text-[#B94B49] leading-relaxed">
                        {latestV2Checkout.errorMessage}
                      </p>
                    ) : (
                      <div className="font-mono text-[11px] text-[#354D36]">
                        Order {latestV2Checkout.orderId} verified intact.
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[#151A16]/55">
                    Click &ldquo;Run Side-by-Side Test&rdquo; above to test Candidate V2 alongside Stable V1.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Execution Controls */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                1. Liveness Health Probes
              </h2>
              <p className="text-xs text-[#151A16]/65 mt-0.5">
                Both V1 and V2 return HTTP 200 OK on <code className="font-mono">/health</code>, even when Candidate V2 checkout fails.
              </p>
            </div>
            <Activity className="h-4 w-4 text-[#789575] shrink-0 mt-1" aria-hidden="true" />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onRunHealthCheck('both')}
              disabled={busyAction !== null}
              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              Probe Both (V1 & V2)
            </button>
            <button
              type="button"
              onClick={() => onRunHealthCheck('v1')}
              disabled={busyAction !== null}
              className="rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/45 px-3.5 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE] disabled:opacity-50 whitespace-nowrap"
            >
              Stable V1 /health
            </button>
            <button
              type="button"
              onClick={() => onRunHealthCheck('v2')}
              disabled={busyAction !== null}
              className="rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/45 px-3.5 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE] disabled:opacity-50 whitespace-nowrap"
            >
              Candidate V2 /health
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                2. Targeted & Weighted Checkout Tests
              </h2>
              <p className="text-xs text-[#151A16]/65 mt-0.5">
                Execute single or batch real ShieldMart checkout transactions through the live engine.
              </p>
            </div>
            <Zap className="h-4 w-4 text-[#354D36] shrink-0 mt-1" aria-hidden="true" />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label
              htmlFor="lab-product-select"
              className="text-xs font-medium text-[#151A16]/75 shrink-0"
            >
              Test payload item
            </label>
            <select
              id="lab-product-select"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full sm:max-w-xs rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/40 px-3 py-2 text-xs text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatCurrency(p.priceCents)})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onRunLabCheckout('auto', selectedProductId)}
              disabled={busyAction !== null}
              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              Routed Checkout ({state.traffic.stablePercent}/{state.traffic.candidatePercent})
            </button>
            <button
              type="button"
              onClick={() => onRunLabCheckout('v1', selectedProductId)}
              disabled={busyAction !== null}
              className="rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/50 px-3.5 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE] disabled:opacity-50 whitespace-nowrap"
            >
              Test Stable V1
            </button>
            <button
              type="button"
              onClick={() => onRunLabCheckout('v2', selectedProductId)}
              disabled={busyAction !== null}
              className="rounded-md border border-[#B94B49]/35 bg-[#F5F6EC] px-3.5 py-2 text-xs font-medium text-[#B94B49] hover:bg-[#B94B49]/10 disabled:opacity-50 whitespace-nowrap"
            >
              Test Candidate V2
            </button>
            <button
              type="button"
              onClick={() => onRunBatchTraffic(10)}
              disabled={busyAction !== null}
              className="rounded-md border border-[#354D36]/25 bg-[#F5F6EC] px-3.5 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/60 disabled:opacity-50 whitespace-nowrap"
            >
              {busyAction === 'batch' ? 'Sending 10...' : 'Run 10x Weighted Batch'}
            </button>
          </div>
        </div>
      </section>

      {/* Latest Lab Checkout Feedback */}
      {lastLabResult && (
        <section
          className={`rounded-lg border p-5 bg-[#F5F6EC] ${
            lastLabResult.request.success
              ? 'border-[#354D36]/25'
              : 'border-[#B94B49]/40'
          }`}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              {lastLabResult.request.success ? (
                <CheckCircle2 className="h-5 w-5 text-[#354D36] shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-[#B94B49] shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#151A16]">
                  {lastLabResult.request.success
                    ? `Checkout Passed on ${lastLabResult.request.version.toUpperCase()} (${lastLabResult.request.orderId})`
                    : `Checkout Failed on ${lastLabResult.request.version.toUpperCase()} (${lastLabResult.request.errorCode})`}
                </div>
                <p className="text-xs text-[#151A16]/75">
                  {lastLabResult.request.success
                    ? `Order verified intact for ${formatCurrency(lastLabResult.request.amountCents ?? 0)} in ${lastLabResult.request.latencyMs.toFixed(1)} ms.`
                    : lastLabResult.request.errorMessage}
                </p>
                {lastLabResult.autoRollbackTriggered && (
                  <p className="text-xs font-medium text-[#B94B49]">
                    Automatic rollback triggered ({lastLabResult.triggeredIncidentId}): Stable V1 control check ({lastLabResult.controlCheckRequest?.id ?? 'passed'}) succeeded and 100% traffic was restored to Stable V1.
                  </p>
                )}
                {lastLabResult.recoveryCompleted && (
                  <p className="text-xs font-medium text-[#354D36]">
                    Recovery verification completed across consecutive passing Stable V1 transactions.
                  </p>
                )}
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#151A16]/60 shrink-0">
              {lastLabResult.request.id} · {formatTimestamp(lastLabResult.request.timestamp)}
            </span>
          </div>
        </section>
      )}

      {/* Full Filterable Request Telemetry Table */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#354D36]/12 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
              Request Telemetry Log
            </h2>
            <p className="text-xs text-[#151A16]/65 mt-0.5 font-mono tabular-nums">
              Showing {filteredRequests.length} of {state.recentRequests.length} recorded requests
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 rounded-md bg-[#E5E8CE]/75 p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'checkout', label: 'Checkout' },
                  { id: 'health', label: 'Health' },
                  { id: 'v1', label: 'V1' },
                  { id: 'v2', label: 'V2' },
                  { id: 'failed', label: 'Failed' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-[#354D36] text-[#F5F6EC]'
                      : 'text-[#151A16]/75 hover:text-[#151A16]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#151A16]/45"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter ID or error..."
                aria-label="Filter telemetry log"
                className="w-44 rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/35 pl-8 pr-3 py-1.5 text-xs text-[#151A16] placeholder:text-[#151A16]/45 focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#151A16]/65">
            {state.recentRequests.length === 0
              ? 'No telemetry recorded yet. Run a side-by-side comparison or health probe above.'
              : 'No requests match the active filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 text-xs text-[#151A16]/70">
                  <th className="py-2.5 px-6 font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium">Request ID</th>
                  <th className="py-2.5 px-3 font-medium">Endpoint</th>
                  <th className="py-2.5 px-3 font-medium">Version</th>
                  <th className="py-2.5 px-3 font-medium">Source</th>
                  <th className="py-2.5 px-3 font-medium">Result</th>
                  <th className="py-2.5 px-6 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10">
                {filteredRequests.map((req) => {
                  const isExpanded = expandedId === req.id;
                  return (
                    <tr
                      key={req.id}
                      onClick={() => toggleExpand(req)}
                      className="cursor-pointer hover:bg-[#E5E8CE]/30 transition-colors align-top"
                    >
                      <td className="py-2.5 px-6 font-mono text-xs tabular-nums text-[#151A16]/75 whitespace-nowrap">
                        {formatTimestamp(req.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-[#151A16] whitespace-nowrap">
                        {req.id}
                      </td>
                      <td className="py-2.5 px-3 capitalize text-[#151A16] whitespace-nowrap">
                        {req.endpoint}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-medium text-[#151A16] whitespace-nowrap">
                        {req.version.toUpperCase()}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#151A16]/70 whitespace-nowrap">
                        {formatSourceLabel(req.source)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className={`font-mono text-xs font-medium ${
                            req.success ? 'text-[#354D36]' : 'text-[#B94B49]'
                          }`}
                        >
                          HTTP {req.httpStatus} ·{' '}
                          {req.success ? 'Passed' : req.errorCode ?? 'Failed'}
                        </div>
                        {isExpanded && (
                          <div className="mt-1.5 text-xs text-[#151A16]/75 space-y-0.5 max-w-md">
                            {req.orderId && (
                              <div className="font-mono">
                                Order: {req.orderId} · Verified: {req.orderVerified ? 'Yes' : 'No'}
                              </div>
                            )}
                            {req.amountCents !== null && (
                              <div className="font-mono">
                                Amount: {formatCurrency(req.amountCents)} ({req.itemCount ?? 1} item)
                              </div>
                            )}
                            {req.errorMessage && (
                              <div className="text-[#B94B49]">{req.errorMessage}</div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-6 text-right font-mono text-xs tabular-nums text-[#151A16]/75 whitespace-nowrap">
                        {req.latencyMs.toFixed(1)} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
