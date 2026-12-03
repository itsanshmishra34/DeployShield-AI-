import {
  ArrowRight,
  CheckCircle2,
  Play,
  Presentation,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { GuidedDrillResponse, SystemState } from '../types';
import type { PageId } from '../components/AppShell';
import { CloudArchitectureDiagram } from '../components/CloudArchitectureDiagram';
import { LiveCharts } from '../components/LiveCharts';
import {
  formatFaultModeLabel,
  formatPhaseLabel,
  formatSourceLabel,
  formatTimestamp,
} from '../lib/format';

interface OverviewPageProps {
  state: SystemState;
  busyAction: string | null;
  lastDrill: GuidedDrillResponse | null;
  onDeployCandidate: () => void;
  onRunGuidedDrill: () => void;
  onVerifyRecovery: () => void;
  onOpenPresentation: () => void;
  onNavigate: (page: PageId) => void;
}

export function OverviewPage({
  state,
  busyAction,
  lastDrill,
  onDeployCandidate,
  onRunGuidedDrill,
  onVerifyRecovery,
  onOpenPresentation,
  onNavigate,
}: OverviewPageProps) {
  const activeIncident = state.activeIncidentId
    ? state.incidents.find((i) => i.id === state.activeIncidentId) ?? null
    : null;

  const recentEight = state.recentRequests.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Editorial Operations Header */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#151A16]/65">
              <span className="font-semibold text-[#354D36]">
                {formatPhaseLabel(state.phase)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}%
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatFaultModeLabel(state.candidateFaultMode)}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-tight text-[#151A16] leading-[0.98]">
              Live Release Protection Console
            </h1>

            <p className="text-sm sm:text-base leading-relaxed text-[#151A16]/75">
              Monitoring real ShieldMart checkout transactions across Stable V1 and Candidate V2. Policy triggers automatic rollback after{' '}
              <span className="font-mono font-medium text-[#151A16]">
                {state.policy.consecutiveFailureThreshold}
              </span>{' '}
              consecutive Candidate V2 failures and verifies recovery across{' '}
              <span className="font-mono font-medium text-[#151A16]">
                {state.policy.recoveryChecksRequired}
              </span>{' '}
              passing Stable V1 orders.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {state.phase === 'verifying_recovery' ? (
              <button
                type="button"
                onClick={onVerifyRecovery}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>
                  {busyAction === 'verify-recovery'
                    ? 'Verifying...'
                    : `Verify Recovery (${state.recoverySuccessCount}/${state.recoveryRequiredCount})`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRunGuidedDrill}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>
                  {busyAction === 'guided-drill'
                    ? 'Running Drill...'
                    : 'Run Protection Drill'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenPresentation}
              className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/60 px-4 py-2.5 text-sm font-medium text-[#151A16] hover:bg-[#E5E8CE] transition-colors whitespace-nowrap"
            >
              <Presentation className="h-4 w-4 text-[#354D36]" aria-hidden="true" />
              <span>Presentation Mode</span>
            </button>

            {state.traffic.candidatePercent === 0 && (
              <button
                type="button"
                onClick={onDeployCandidate}
                disabled={busyAction !== null}
                className="rounded-md border border-[#354D36]/25 bg-[#F5F6EC] px-4 py-2.5 text-sm font-medium text-[#151A16] hover:bg-[#E5E8CE]/60 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                Deploy V2 ({state.policy.initialCanaryPercent}%)
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Active Incident Alert Banner */}
      {activeIncident && (
        <section className="rounded-lg border border-[#B94B49]/40 bg-[#F5F6EC] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-[#B94B49] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#151A16]">
                {activeIncident.title} ({activeIncident.id})
              </div>
              <p className="text-xs sm:text-sm text-[#151A16]/75">
                {activeIncident.reason} Complete{' '}
                {activeIncident.requiredRecoveryChecks - activeIncident.recoveryChecks.length}{' '}
                more passing Stable V1 transaction(s) to verify recovery.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onVerifyRecovery}
              disabled={busyAction !== null}
              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              Verify Recovery Now
            </button>
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="rounded-md border border-[#354D36]/20 px-3.5 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/60 whitespace-nowrap"
            >
              Investigate
            </button>
          </div>
        </section>
      )}

      {/* 4-column Real Metrics Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-5">
          <div className="text-xs text-[#151A16]/65">Recorded Requests</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#151A16]">
            {state.totals.totalRequests}
          </div>
          <div className="mt-1.5 text-xs text-[#151A16]/65 font-mono tabular-nums">
            {state.totals.totalCheckouts} checkouts · {state.totals.totalHealthChecks} health
          </div>
        </div>

        <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-5">
          <div className="text-xs text-[#151A16]/65">Stable V1 Checkout Pass Rate</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#354D36]">
            {state.versions.v1.checkoutSuccessRate !== null
              ? `${state.versions.v1.checkoutSuccessRate}%`
              : '—'}
          </div>
          <div className="mt-1.5 text-xs text-[#151A16]/65 font-mono tabular-nums">
            {state.versions.v1.checkoutPassed} passed · {state.versions.v1.checkoutFailed} failed
          </div>
        </div>

        <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-5">
          <div className="text-xs text-[#151A16]/65">Candidate V2 Checkout Pass Rate</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              state.versions.v2.checkoutFailed > 0 ? 'text-[#B94B49]' : 'text-[#151A16]'
            }`}
          >
            {state.versions.v2.checkoutSuccessRate !== null
              ? `${state.versions.v2.checkoutSuccessRate}%`
              : '—'}
          </div>
          <div className="mt-1.5 text-xs text-[#151A16]/65 font-mono tabular-nums">
            {state.versions.v2.checkoutPassed} passed · {state.versions.v2.checkoutFailed} failed
          </div>
        </div>

        <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-5">
          <div className="text-xs text-[#151A16]/65">Incidents & Verified Orders</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#151A16]">
            {state.totals.totalRollbacks} / {state.totals.totalVerifiedOrders}
          </div>
          <div className="mt-1.5 text-xs text-[#151A16]/65 font-mono tabular-nums">
            Recovery: {state.recoverySuccessCount}/{state.recoveryRequiredCount}
          </div>
        </div>
      </section>

      {/* Live Request & Latency Charts + Stable vs Candidate Visualization */}
      <LiveCharts state={state} />

      {/* Interactive Cloud Architecture Diagram */}
      <CloudArchitectureDiagram state={state} />

      {/* Latest Protection Drill Trace */}
      {lastDrill && (
        <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#354D36]/12">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                Latest Protection Drill Trace
              </h2>
              <p className="text-xs text-[#151A16]/65 mt-0.5">
                Every step executed against the live backend engine and recorded real telemetry.
              </p>
            </div>
            {lastDrill.incidentId && (
              <button
                type="button"
                onClick={() => onNavigate('incidents')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#354D36] hover:underline whitespace-nowrap"
              >
                <span>Investigate {lastDrill.incidentId}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <ol className="mt-4 divide-y divide-[#354D36]/10">
            {lastDrill.steps.map((step) => (
              <li
                key={step.step}
                className="py-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between"
              >
                <div className="space-y-0.5 pr-4">
                  <div className="text-sm font-medium text-[#151A16]">
                    <span className="font-mono tabular-nums text-[#354D36] mr-2">
                      0{step.step}.
                    </span>
                    <span
                      className={
                        step.outcome === 'detected' ? 'text-[#B94B49]' : 'text-[#151A16]'
                      }
                    >
                      {step.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#151A16]/70 pl-7">{step.detail}</p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#151A16]/55 pl-7 sm:pl-0 shrink-0">
                  {formatTimestamp(step.timestamp)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Recent Live Telemetry */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-b border-[#354D36]/12">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
              Recent Executed Requests
            </h2>
            <p className="text-xs text-[#151A16]/65 mt-0.5">
              Live server-recorded health probes and ShieldMart checkout transactions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('lab')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#354D36] hover:underline whitespace-nowrap"
          >
            <span>Open Transaction Lab</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {recentEight.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-3">
            <CheckCircle2 className="h-7 w-7 text-[#789575] mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#151A16]">
                No requests recorded yet
              </p>
              <p className="text-xs text-[#151A16]/65 max-w-md mx-auto">
                DeployShield never fabricates telemetry. Launch Presentation Mode, run a Protection Drill, or place a real order in ShieldMart to stream real metrics.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 text-xs text-[#151A16]/70">
                  <th className="py-2.5 px-6 font-medium">Time</th>
                  <th className="py-2.5 px-4 font-medium">Endpoint</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium">Source</th>
                  <th className="py-2.5 px-4 font-medium">Outcome</th>
                  <th className="py-2.5 px-6 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10">
                {recentEight.map((req) => (
                  <tr key={req.id} className="hover:bg-[#E5E8CE]/25 transition-colors">
                    <td className="py-2.5 px-6 font-mono text-xs tabular-nums text-[#151A16]/75 whitespace-nowrap">
                      {formatTimestamp(req.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-[#151A16] whitespace-nowrap">
                      {req.endpoint}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#151A16] whitespace-nowrap">
                      {req.version.toUpperCase()}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#151A16]/70 whitespace-nowrap">
                      {formatSourceLabel(req.source)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {req.success ? (
                        <span className="font-mono text-xs font-medium text-[#354D36]">
                          HTTP {req.httpStatus} · Passed{req.orderId ? ` (${req.orderId})` : ''}
                        </span>
                      ) : (
                        <span className="font-mono text-xs font-medium text-[#B94B49]">
                          HTTP {req.httpStatus} · {req.errorCode ?? 'FAILED'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-6 text-right font-mono text-xs tabular-nums text-[#151A16]/75 whitespace-nowrap">
                      {req.latencyMs.toFixed(1)} ms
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
