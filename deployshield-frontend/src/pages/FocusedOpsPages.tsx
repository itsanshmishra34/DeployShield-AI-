import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Activity, Cpu, Download, Network, RefreshCw, Search, ShieldCheck, Sliders } from 'lucide-react';
import { CloudArchitectureDiagram } from '../components/CloudArchitectureDiagram';
import { LiveCharts } from '../components/LiveCharts';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { formatLatency, formatPhaseLabel, formatSourceLabel } from '../lib/format';
import type { AppPageId, ReleasePolicy, SystemState } from '../types';

// --- 1. Dedicated Live Traffic Page ---
export function LiveTrafficPage({
  state,
  busyAction,
  onRunBatchTraffic,
  onRunSyntheticTick,
}: {
  state: SystemState;
  busyAction: string | null;
  onRunBatchTraffic: (count: number) => void;
  onRunSyntheticTick: () => void;
}) {
  const { canEditReleases } = useAuthWorkspace();
  const [versionFilter, setVersionFilter] = useState<'all' | 'v1' | 'v2'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'passed' | 'failed'>('all');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.recentRequests.filter((r) => {
      if (versionFilter !== 'all' && r.version !== versionFilter) return false;
      if (outcomeFilter === 'passed' && !r.success) return false;
      if (outcomeFilter === 'failed' && r.success) return false;
      if (q && !`${r.id} ${r.orderId ?? ''} ${r.errorCode ?? ''} ${r.source}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [state.recentRequests, versionFilter, outcomeFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Real-Time Router Telemetry · {formatPhaseLabel(state.phase)}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Live Traffic & Latency
          </h1>
        </div>
        {canEditReleases && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => onRunBatchTraffic(10)}
              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              Send 10 Routed Requests
            </button>
            <button
              type="button"
              disabled={busyAction !== null || state.traffic.candidatePercent === 0}
              onClick={onRunSyntheticTick}
              className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3.5 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              Run Synthetic Probe
            </button>
          </div>
        )}
      </div>

      {/* Live Request & Latency Charts */}
      <LiveCharts state={state} />

      {/* Request Ledger Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#151A16]/45 dark:text-[#EDF0E0]/45" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search request ID, order ID, or error..."
            className="w-full rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-1">
            {(['all', 'v1', 'v2'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVersionFilter(v)}
                className={`rounded px-2.5 py-1 text-xs font-mono uppercase ${
                  versionFilter === v ? 'bg-[#354D36] text-[#F5F6EC]' : 'opacity-75'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-1">
            {(['all', 'passed', 'failed'] as const).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOutcomeFilter(o)}
                className={`rounded px-2.5 py-1 text-xs capitalize ${
                  outcomeFilter === o ? 'bg-[#354D36] text-[#F5F6EC]' : 'opacity-75'
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Requests Table */}
      <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Activity className="h-6 w-6 mx-auto opacity-50" />
            <p className="font-display text-xl font-bold uppercase">No traffic recorded yet</p>
            <p className="text-xs opacity-70">
              Send routed requests or place a ShieldMart order to observe real request and latency telemetry.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#354D36]/12 dark:border-[#789575]/20 opacity-65">
                <tr>
                  <th className="px-4 py-3 font-medium">Request ID</th>
                  <th className="px-4 py-3 font-medium">Version</th>
                  <th className="px-4 py-3 font-medium">Endpoint</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10 dark:divide-[#789575]/15 font-mono tabular-nums">
                {rows.slice(0, 60).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">{r.id}</td>
                    <td className="px-4 py-2.5 uppercase">{r.version}</td>
                    <td className="px-4 py-2.5">{r.endpoint}</td>
                    <td className="px-4 py-2.5 font-sans">{formatSourceLabel(r.source)}</td>
                    <td className={`px-4 py-2.5 font-semibold ${r.success ? 'text-[#354D36] dark:text-[#A9C7A5]' : 'text-[#B94B49]'}`}>
                      {r.httpStatus} · {r.success ? 'PASS' : r.errorCode ?? 'FAIL'}
                    </td>
                    <td className="px-4 py-2.5 text-right">{formatLatency(r.latencyMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// --- 2. Dedicated AI Diagnosis Page ---
export function AiDiagnosisPage({
  state,
  busyAction,
  onDiagnoseIncident,
  onRunGuidedDrill,
}: {
  state: SystemState;
  busyAction: string | null;
  onDiagnoseIncident: (incidentId: string) => void;
  onRunGuidedDrill: () => void;
}) {
  const { canEditReleases } = useAuthWorkspace();
  const [selectedId, setSelectedId] = useState<string | null>(state.incidents[0]?.id ?? null);

  const activeIncident =
    state.incidents.find((inc) => inc.id === selectedId) ?? state.incidents[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Server-Side Gemini AI ({state.geminiModel}) ·{' '}
            {state.geminiConfigured ? 'Key Configured' : 'Rule-Based Fallback Ready'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            AI Incident Diagnosis
          </h1>
        </div>
        {canEditReleases && state.incidents.length === 0 && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={onRunGuidedDrill}
            className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
          >
            Generate Real Incident via Protection Drill
          </button>
        )}
      </div>

      {!activeIncident ? (
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-10 text-center space-y-3">
          <Cpu className="h-7 w-7 mx-auto opacity-50" />
          <p className="font-display text-2xl font-bold uppercase">No incidents to diagnose yet</p>
          <p className="text-xs opacity-70 max-w-md mx-auto">
            DeployShield never fabricates postmortems. Run a protection drill or trigger a real
            Candidate V2 rollback to analyze immutable evidence snapshots with Gemini AI.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2">
            {state.incidents.map((inc) => (
              <button
                key={inc.id}
                type="button"
                onClick={() => setSelectedId(inc.id)}
                className={`w-full rounded-lg border p-4 text-left transition-colors ${
                  inc.id === activeIncident.id
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : 'border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A]'
                }`}
              >
                <div className="font-mono text-[11px] opacity-80">
                  {inc.id} · {inc.diagnosis ? inc.diagnosis.source : 'Undiagnosed'}
                </div>
                <div className="font-semibold text-sm mt-1 truncate">{inc.title}</div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#354D36]/12 dark:border-[#789575]/20">
              <div>
                <div className="font-mono text-xs text-[#354D36] dark:text-[#A9C7A5]">
                  {activeIncident.id} · {activeIncident.triggerType}
                </div>
                <h2 className="font-display text-2xl font-bold uppercase tracking-tight mt-0.5">
                  {activeIncident.title}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {canEditReleases && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => onDiagnoseIncident(activeIncident.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>
                      {busyAction === 'diagnose'
                        ? 'Analyzing...'
                        : activeIncident.diagnosis
                          ? 'Re-run Diagnosis'
                          : 'Run AI Diagnosis'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void api.downloadIncidentReport(activeIncident.id, 'md')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-3 py-2 text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Report (.md)</span>
                </button>
              </div>
            </div>

            {!activeIncident.diagnosis ? (
              <p className="text-sm opacity-75">
                Click "Run AI Diagnosis" to analyze this incident's immutable request evidence
                snapshot via server-side Gemini AI (with automatic labelled fallback if Gemini is
                unavailable).
              </p>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="font-mono text-xs text-[#354D36] dark:text-[#A9C7A5]">
                  Source: {activeIncident.diagnosis.source} · Model: {activeIncident.diagnosis.model}{' '}
                  · Confidence: {activeIncident.diagnosis.confidence}
                </div>
                {activeIncident.diagnosis.fallbackNotice && (
                  <div className="rounded-md border border-amber-600/35 bg-amber-500/10 p-3 text-xs">
                    {activeIncident.diagnosis.fallbackNotice}
                  </div>
                )}
                <p className="leading-relaxed">{activeIncident.diagnosis.summary}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  {[
                    ['Probable Root Causes', activeIncident.diagnosis.probableRootCauses],
                    ['Supporting Evidence', activeIncident.diagnosis.supportingEvidence],
                    [
                      'Affected Business Functionality',
                      activeIncident.diagnosis.affectedBusinessFunctionality ?? [],
                    ],
                    ['Corrective Actions', activeIncident.diagnosis.correctiveActions],
                    ['Prevention Strategies', activeIncident.diagnosis.preventionStrategies],
                    [
                      'Recovery Verification Steps',
                      activeIncident.diagnosis.recoveryVerificationSteps ?? [],
                    ],
                    [
                      'Known Uncertainties',
                      activeIncident.diagnosis.knownUncertainties ?? [],
                    ],
                  ]
                    .filter(([, items]) => (items as string[]).length > 0)
                    .map(([title, items]) => (
                      <div key={title as string} className="space-y-2">
                        <h3 className="font-display text-lg font-bold uppercase">
                          {title as string}
                        </h3>
                        <ul className="list-disc pl-4 space-y-1 text-xs opacity-85 leading-relaxed">
                          {(items as string[]).map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// --- 3. Dedicated Policy Management Page ---
export function PolicyManagementPage({
  state,
  busyAction,
  onUpdatePolicy,
}: {
  state: SystemState;
  busyAction: string | null;
  onUpdatePolicy: (policy: Partial<ReleasePolicy>) => void;
}) {
  const { canEditReleases } = useAuthWorkspace();
  const [draft, setDraft] = useState<ReleasePolicy>(state.policy);

  useEffect(() => {
    setDraft(state.policy);
  }, [state.policy]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onUpdatePolicy({
      initialCanaryPercent: draft.initialCanaryPercent,
      consecutiveFailureThreshold: draft.consecutiveFailureThreshold,
      recoveryChecksRequired: draft.recoveryChecksRequired,
      autoRollbackEnabled: draft.autoRollbackEnabled,
      requireStableControlPass: draft.requireStableControlPass,
      autoVerifyRecovery: draft.autoVerifyRecovery,
      syntheticMonitoringEnabled: draft.syntheticMonitoringEnabled,
      syntheticIntervalMs: draft.syntheticIntervalMs,
      autoPromoteEnabled: draft.autoPromoteEnabled,
      minSamplesPerStage: draft.minSamplesPerStage,
    });
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
          Automated Guardrails · Project-Scoped Policy
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
          Policy Management
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-6"
      >
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" />
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
            Release Safety Thresholds
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Initial Canary Traffic (%)</label>
            <input
              type="number"
              min={5}
              max={50}
              disabled={!canEditReleases}
              value={draft.initialCanaryPercent}
              onChange={(e) =>
                setDraft((p) => ({ ...p, initialCanaryPercent: Number(e.target.value) }))
              }
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Consecutive Failures for Rollback</label>
            <input
              type="number"
              min={1}
              max={5}
              disabled={!canEditReleases}
              value={draft.consecutiveFailureThreshold}
              onChange={(e) =>
                setDraft((p) => ({ ...p, consecutiveFailureThreshold: Number(e.target.value) }))
              }
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Passing Orders for Recovery</label>
            <input
              type="number"
              min={1}
              max={10}
              disabled={!canEditReleases}
              value={draft.recoveryChecksRequired}
              onChange={(e) =>
                setDraft((p) => ({ ...p, recoveryChecksRequired: Number(e.target.value) }))
              }
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Min Clean Samples per Stage</label>
            <input
              type="number"
              min={1}
              max={20}
              disabled={!canEditReleases}
              value={draft.minSamplesPerStage}
              onChange={(e) =>
                setDraft((p) => ({ ...p, minSamplesPerStage: Number(e.target.value) }))
              }
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Synthetic Probe Interval (ms)</label>
            <input
              type="number"
              min={500}
              max={60000}
              step={500}
              disabled={!canEditReleases}
              value={draft.syntheticIntervalMs}
              onChange={(e) =>
                setDraft((p) => ({ ...p, syntheticIntervalMs: Number(e.target.value) }))
              }
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Progressive Stages</label>
            <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 px-3 py-2 text-sm font-mono opacity-80">
              {draft.progressiveStages.join('% → ')}%
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[#354D36]/12 dark:border-[#789575]/20 text-xs">
          {[
            ['Automatic Rollback on Candidate Failure', 'autoRollbackEnabled'],
            ['Require Passing Stable V1 Control Check', 'requireStableControlPass'],
            ['Auto-Verify Recovery After Rollback', 'autoVerifyRecovery'],
            ['Enable Background Synthetic Canary Probes', 'syntheticMonitoringEnabled'],
            ['Enable Automatic Evidence-Based Stage Promotion', 'autoPromoteEnabled'],
          ].map(([label, key]) => (
            <label key={key} className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEditReleases || key === "requireStableControlPass"}
                checked={Boolean(draft[key as keyof ReleasePolicy])}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, [key]: e.target.checked }))
                }
                className="h-4 w-4 accent-[#354D36]"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs opacity-65">
            {canEditReleases
              ? 'Changes apply immediately to this project engine and are recorded in Audit Logs.'
              : 'Viewer role is read-only. Ask a Developer, Admin, or Owner to modify policies.'}
          </span>
          {canEditReleases && (
            <button
              type="submit"
              disabled={busyAction !== null}
              className="rounded-md bg-[#354D36] px-5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
            >
              {busyAction === 'policy' ? 'Saving...' : 'Save Release Policy'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

// --- 4. Dedicated Architecture Explorer Page ---
export function ArchitectureExplorerPage({
  state,
  onNavigate,
}: {
  state: SystemState;
  onNavigate: (page: AppPageId) => void;
}) {
  const { activeWorkspace, activeProject, myRole } = useAuthWorkspace();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Interactive System Topology · Live Workspace Boundary
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Architecture Explorer
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('integrations')}
          className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3.5 py-2 text-xs font-medium"
        >
          <Network className="h-3.5 w-3.5" />
          <span>Inspect Integrations</span>
        </button>
      </div>

      <CloudArchitectureDiagram state={state} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            <ShieldCheck className="h-4 w-4" />
            <span>Tenant Isolation</span>
          </div>
          <h3 className="font-display text-xl font-bold uppercase">
            {activeWorkspace?.name ?? 'Workspace'}
          </h3>
          <p className="text-xs opacity-75">
            Role: <span className="font-mono uppercase">{myRole ?? 'viewer'}</span> · Engine key{' '}
            <span className="font-mono">
              {activeWorkspace?.id}/{activeProject?.id ?? 'default'}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
          <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Active Application
          </div>
          <h3 className="font-display text-xl font-bold uppercase">
            {activeProject?.name ?? 'ShieldMart Sandbox'}
          </h3>
          <p className="text-xs opacity-75 font-mono">
            Env: {activeProject?.environment ?? 'staging'} · Stable {activeProject?.stableVersion ?? 'v1'} / Candidate{' '}
            {activeProject?.candidateVersion ?? 'v2'}
          </p>
        </div>

        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
          <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            ShieldMart Isolation
          </div>
          <h3 className="font-display text-xl font-bold uppercase">Controlled Test Harness</h3>
          <p className="text-xs opacity-75">
            ShieldMart executes inside this workspace's isolated in-memory engine and never sends
            test transactions to external production URLs.
          </p>
        </div>
      </div>
    </div>
  );
}
