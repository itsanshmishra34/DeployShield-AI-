import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  History,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Search,
  Shield,
  Terminal,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatFullDateTime, formatTimestamp } from '../lib/format';
import type { SystemState } from '../types';

interface AutomationToolsPageProps {
  state: SystemState;
  onStateChange: (state: SystemState) => void;
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/(api[_-]?key|secret|token|password)\s*[:=]\s*["']?[^"'\s,}]+["']?/gi, '$1=[REDACTED]');
}

export function AutomationToolsPage({ state, onStateChange }: AutomationToolsPageProps) {
  const [activeTab, setActiveTab] = useState<'time-machine' | 'terminal' | 'reports'>('time-machine');

  // --- Deployment Time Machine State ---
  const [confirmRestoreVersion, setConfirmRestoreVersion] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);

  // --- Live Deployment Terminal State ---
  const [terminalSearch, setTerminalSearch] = useState('');
  const [terminalLevel, setTerminalLevel] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [paused, setPaused] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);

  // --- Automated Technical Reports State ---
  const [reportType, setReportType] = useState<
    | 'release_validation'
    | 'incident_investigation'
    | 'recovery_verification'
    | 'version_comparison'
    | 'business_transaction_testing'
    | 'controlled_workload_comparison'
  >('release_validation');

  const registeredVersions = useMemo(() => {
    const v1 = state.versions.v1;
    const v2 = state.versions.v2;
    return [
      {
        versionId: 'v1.0.0-stable (V1)',
        commitSha: 'a19f4c2',
        containerImage: 'public.ecr.aws/deployshield/shieldmart-service:v1.0.0-stable',
        deployedAt: state.releaseEvents[state.releaseEvents.length - 1]?.timestamp ?? state.updatedAt,
        outcome: 'Verified Healthy Baseline',
        checkoutStats: `${v1.checkoutPassed}/${v1.checkoutTotal} passed (${v1.checkoutSuccessRate}%)`,
        incidentCount: 0,
        lastVerifiedHealthy: state.updatedAt,
        canRestore: state.traffic.stablePercent < 100 || state.phase !== 'stable_only',
      },
      {
        versionId: 'v2.0.0-candidate (V2)',
        commitSha: 'e84b91d',
        containerImage: 'public.ecr.aws/deployshield/shieldmart-service:v2.0.0-rc1',
        deployedAt: state.updatedAt,
        outcome:
          state.phase === 'canary_active'
            ? `Canary Active (${state.traffic.candidatePercent}%)`
            : state.incidents.length > 0
              ? 'Rolled Back due to Business Regression'
              : 'Standby Candidate',
        checkoutStats: `${v2.checkoutPassed}/${v2.checkoutTotal} passed (${v2.checkoutSuccessRate}%)`,
        incidentCount: state.incidents.length,
        lastVerifiedHealthy: v2.checkoutPassed > 0 && v2.checkoutFailed === 0 ? state.updatedAt : 'Not Verified',
        canRestore: false,
      },
    ];
  }, [state]);

  const handleRestoreStableVersion = async (versionId: string) => {
    setRestoring(true);
    setRestoreFeedback(null);
    try {
      const rollbackRes = await api.manualRollback(
        `Deployment Time Machine restoration to verified stable version ${versionId}`
      );
      onStateChange(rollbackRes.state);
      const verifyRes = await api.verifyRecovery();
      onStateChange(verifyRes.state);
      setRestoreFeedback(
        `Restored 100% traffic to ${versionId} and executed ${verifyRes.executed.length} live recovery verification transaction(s).`
      );
      setConfirmRestoreVersion(null);
    } catch (err) {
      setRestoreFeedback(
        err instanceof Error ? err.message : 'Unable to restore version.'
      );
    } finally {
      setRestoring(false);
    }
  };

  const terminalEntries = useMemo(() => {
    const entries = state.releaseEvents.map((ev) => {
      const level: 'info' | 'warn' | 'error' =
        ev.type === 'auto_rollback' || ev.type === 'manual_rollback'
          ? 'error'
          : ev.type === 'fault_mode_changed'
            ? 'warn'
            : 'info';
      return {
        id: ev.id,
        timestamp: ev.timestamp,
        level,
        service: 'release-guardian-engine',
        releaseId: ev.candidatePercent > 0 ? 'rel-v2-canary' : 'rel-v1-stable',
        correlationId: ev.id,
        message: redactSensitiveText(ev.summary),
      };
    });

    const q = terminalSearch.trim().toLowerCase();
    return entries.filter((e) => {
      if (terminalLevel !== 'all' && e.level !== terminalLevel) return false;
      if (q) {
        const hay = `${e.id} ${e.service} ${e.releaseId} ${e.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.releaseEvents, terminalSearch, terminalLevel]);

  const handleCopyTerminalLogs = () => {
    const text = terminalEntries
      .map(
        (e) =>
          `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.service}] [corr=${e.correlationId}] ${e.message}`
      )
      .join('\n');
    void navigator.clipboard?.writeText(text);
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 2000);
  };

  const handleDownloadTerminalLogs = () => {
    const text = terminalEntries
      .map(
        (e) =>
          `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.service}] [corr=${e.correlationId}] ${e.message}`
      )
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deployshield-terminal-logs-${Date.now()}.log`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const buildReportPayload = () => {
    return {
      reportType,
      generatedAt: new Date().toISOString(),
      platformVersion: 'DeployShield AI V1.5 Automation Edition',
      phase: state.phase,
      trafficAllocation: state.traffic,
      policy: state.policy,
      measurements: {
        totalRequests: state.totals.totalRequests,
        totalCheckouts: state.totals.totalCheckouts,
        totalVerifiedOrders: state.totals.totalVerifiedOrders,
        totalRollbacks: state.totals.totalRollbacks,
        v1Stats: state.versions.v1,
        v2Stats: state.versions.v2,
        observability: state.observability,
      },
      recordedIncidents: state.incidents.map((inc) => ({
        id: inc.id,
        title: inc.title,
        status: inc.status,
        detectedAt: inc.detectedAt,
        rolledBackAt: inc.rolledBackAt,
        recoveryVerifiedAt: inc.recoveryVerifiedAt,
        failingRequestIds: inc.failingRequestIds,
        stableControlRequestId: inc.stableControlRequestId,
      })),
      knownLimitations: [
        'Measurements reflect actual executed transactions in the current workspace session.',
        'Financial impact figures are excluded from authoritative technical evidence reports unless explicitly modeled.',
      ],
    };
  };

  const handleExportReport = (format: 'json' | 'csv' | 'print') => {
    const payload = buildReportPayload();
    if (format === 'print') {
      window.print();
      return;
    }
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deployshield-${reportType}-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }
    if (format === 'csv') {
      const rows = [
        ['Report Type', 'Generated At', 'Phase', 'Stable V1 %', 'Candidate V2 %', 'Total Checkouts', 'Verified Orders', 'Rollbacks'],
        [
          payload.reportType,
          payload.generatedAt,
          payload.phase,
          String(payload.trafficAllocation.stablePercent),
          String(payload.trafficAllocation.candidatePercent),
          String(payload.measurements.totalCheckouts),
          String(payload.measurements.totalVerifiedOrders),
          String(payload.measurements.totalRollbacks),
        ],
      ];
      const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deployshield-${reportType}-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-5">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.5 Automation Edition · Time Machine, Live Log Stream & Technical Evidence Reports
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Deployment Time Machine & Live Terminal
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['time-machine', 'Deployment Time Machine', History],
              ['terminal', 'Live Deployment Terminal', Terminal],
              ['reports', 'Automated Technical Reports', FileText],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === id
                  ? 'bg-[#354D36] text-[#F5F6EC]'
                  : 'border border-[#354D36]/25 bg-[#F5F6EC] dark:bg-[#19201A] hover:bg-[#354D36]/10'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: DEPLOYMENT TIME MACHINE */}
      {activeTab === 'time-machine' && (
        <section className="space-y-4">
          {restoreFeedback && (
            <div className="rounded-md border border-[#354D36]/30 bg-[#354D36]/10 p-3.5 text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{restoreFeedback}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4">
            {registeredVersions.map((ver) => (
              <article
                key={ver.versionId}
                className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#354D36]/12 pb-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-display text-2xl font-bold uppercase">
                        {ver.versionId}
                      </span>
                      <span className="rounded bg-[#354D36]/10 px-2.5 py-0.5 font-mono text-xs text-[#354D36] dark:text-[#A9C7A5]">
                        commit {ver.commitSha}
                      </span>
                    </div>
                    <div className="font-mono text-xs opacity-70 mt-1">
                      Image: {ver.containerImage}
                    </div>
                  </div>

                  <div>
                    {ver.versionId.includes('V1') && (
                      <>
                        {confirmRestoreVersion === ver.versionId ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={restoring}
                              onClick={() => void handleRestoreStableVersion(ver.versionId)}
                              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                            >
                              {restoring ? 'Restoring & Verifying...' : 'Confirm Restore & Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreVersion(null)}
                              className="rounded-md border border-[#354D36]/25 px-3 py-2 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreVersion(ver.versionId)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Restore & Verify Stable Version</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <dt className="opacity-65">Release Outcome</dt>
                    <dd className="font-mono font-semibold mt-1">{ver.outcome}</dd>
                  </div>
                  <div>
                    <dt className="opacity-65">Business Transaction Results</dt>
                    <dd className="font-mono font-semibold mt-1">{ver.checkoutStats}</dd>
                  </div>
                  <div>
                    <dt className="opacity-65">Associated Incidents</dt>
                    <dd className="font-mono font-semibold mt-1">{ver.incidentCount}</dd>
                  </div>
                  <div>
                    <dt className="opacity-65">Last Verified Healthy</dt>
                    <dd className="font-mono mt-1">
                      {ver.lastVerifiedHealthy !== 'Not Verified'
                        ? formatTimestamp(ver.lastVerifiedHealthy as string)
                        : 'Not Verified'}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: LIVE DEPLOYMENT TERMINAL */}
      {activeTab === 'terminal' && (
        <section className="rounded-lg border border-[#354D36]/25 bg-[#151A16] text-[#E5E8CE] overflow-hidden">
          <div className="p-4 border-b border-[#E5E8CE]/15 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-xs">
              <Terminal className="h-4 w-4 text-[#A9C7A5]" />
              <span>deployshield://live-deployment-stream (Read-Only Sanitized Log Viewer)</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="search"
                  value={terminalSearch}
                  onChange={(e) => setTerminalSearch(e.target.value)}
                  placeholder="Filter logs..."
                  className="rounded border border-[#E5E8CE]/20 bg-[#19201A] pl-8 pr-2.5 py-1 text-xs font-mono text-[#E5E8CE]"
                />
              </div>

              <select
                value={terminalLevel}
                onChange={(e) =>
                  setTerminalLevel(e.target.value as 'all' | 'info' | 'warn' | 'error')
                }
                aria-label="Filter log severity"
                className="rounded border border-[#E5E8CE]/20 bg-[#19201A] px-2.5 py-1 text-xs font-mono text-[#E5E8CE]"
              >
                <option value="all">ALL LEVELS</option>
                <option value="info">INFO</option>
                <option value="warn">WARN</option>
                <option value="error">ERROR</option>
              </select>

              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1 rounded border border-[#E5E8CE]/20 px-2.5 py-1 text-xs font-mono hover:bg-[#E5E8CE]/10"
              >
                {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                <span>{paused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyTerminalLogs}
                className="inline-flex items-center gap-1 rounded border border-[#E5E8CE]/20 px-2.5 py-1 text-xs font-mono hover:bg-[#E5E8CE]/10"
              >
                <Copy className="h-3 w-3" />
                <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadTerminalLogs}
                className="inline-flex items-center gap-1 rounded bg-[#354D36] px-2.5 py-1 text-xs font-mono text-[#F5F6EC]"
              >
                <Download className="h-3 w-3" />
                <span>Download .log</span>
              </button>
            </div>
          </div>

          <div className="p-4 font-mono text-xs space-y-2 max-h-[460px] overflow-y-auto">
            {terminalEntries.length === 0 ? (
              <div className="py-10 text-center opacity-60">
                No log entries match your current filter.
              </div>
            ) : (
              terminalEntries.map((entry) => (
                <div key={entry.id} className="leading-relaxed break-all">
                  <span className="opacity-55">[{formatFullDateTime(entry.timestamp)}]</span>{' '}
                  <span
                    className={`font-bold uppercase ${
                      entry.level === 'error'
                        ? 'text-[#F09A98]'
                        : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-[#A9C7A5]'
                    }`}
                  >
                    [{entry.level}]
                  </span>{' '}
                  <span className="opacity-70">[{entry.service}]</span>{' '}
                  <span className="opacity-65">[rel={entry.releaseId}]</span>{' '}
                  <span className="opacity-65">[corr={entry.correlationId}]</span>{' '}
                  <span>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 3: AUTOMATED TECHNICAL REPORTS */}
      {activeTab === 'reports' && (
        <section className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#354D36]/12 pb-4">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold uppercase">
                Automated Technical Evidence Reports
              </h2>
              <p className="text-xs opacity-75">
                Export authoritative release validation, incident investigation, recovery verification, and workload comparison evidence in JSON, CSV, or print-friendly PDF format.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportReport('json')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC]"
              >
                <FileJson className="h-3.5 w-3.5" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportReport('csv')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 px-3.5 py-2 text-xs font-medium"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportReport('print')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 px-3.5 py-2 text-xs font-medium"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print / PDF</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium" htmlFor="rep-type">
              Select Technical Report Template
            </label>
            <select
              id="rep-type"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as typeof reportType)}
              className="w-full sm:w-96 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            >
              <option value="release_validation">1. Release Validation Report</option>
              <option value="incident_investigation">2. Incident Investigation Report</option>
              <option value="recovery_verification">3. Recovery Verification Report</option>
              <option value="version_comparison">4. Version Comparison Report (V1 vs V2)</option>
              <option value="business_transaction_testing">5. Business Transaction Testing Report</option>
              <option value="controlled_workload_comparison">6. Controlled Workload Comparison Report</option>
            </select>
          </div>

          <pre className="rounded-md bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto max-h-96">
            {JSON.stringify(buildReportPayload(), null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
