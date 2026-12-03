import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileJson,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { IncidentRecord, RequestMetricRecord, SystemState } from '../types';
import { api } from '../lib/api';
import {
  formatFaultModeLabel,
  formatFullDateTime,
  formatTimestamp,
} from '../lib/format';

interface IncidentCenterPageProps {
  state: SystemState;
  busyAction: string | null;
  selectedIncidentId: string | null;
  onSelectIncident: (incidentId: string) => void;
  onDiagnoseIncident: (incidentId: string) => void;
  onVerifyRecovery: () => void;
  onRunGuidedDrill: () => void;
  onRefresh?: () => Promise<void>;
}

type IncidentFilter = 'all' | 'verifying_recovery' | 'recovered';

export function IncidentCenterPage({
  state,
  busyAction,
  selectedIncidentId,
  onSelectIncident,
  onDiagnoseIncident,
  onVerifyRecovery,
  onRunGuidedDrill,
  onRefresh,
}: IncidentCenterPageProps) {
  const [filter, setFilter] = useState<IncidentFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [downloadingFormat, setDownloadingFormat] = useState<'md' | 'json' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [escalationBusy, setEscalationBusy] = useState(false);
  const [escalationSeverity, setEscalationSeverity] = useState<'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4'>('SEV-2');
  const [escalationAssignee, setEscalationAssignee] = useState('');
  const [escalationStatus, setEscalationStatus] = useState<'open' | 'acknowledged' | 'investigating' | 'mitigated' | 'resolved'>('investigating');
  const [postIncidentNotes, setPostIncidentNotes] = useState('');

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.incidents.filter((inc) => {
      if (filter !== 'all' && inc.status !== filter) return false;
      if (q) {
        const hay = [
          inc.id,
          inc.title,
          inc.reason,
          inc.stableControlRequestId ?? '',
          ...inc.failingRequestIds,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.incidents, filter, searchQuery]);

  const activeIncident: IncidentRecord | null = useMemo(() => {
    if (filteredIncidents.length === 0) return null;
    if (selectedIncidentId) {
      const found = filteredIncidents.find((i) => i.id === selectedIncidentId);
      if (found) return found;
    }
    return filteredIncidents[0];
  }, [filteredIncidents, selectedIncidentId]);

  useEffect(() => {
    if (activeIncident && activeIncident.id !== selectedIncidentId) {
      onSelectIncident(activeIncident.id);
    }
  }, [activeIncident, selectedIncidentId, onSelectIncident]);

  useEffect(() => {
    if (activeIncident?.escalation) {
      setEscalationSeverity(activeIncident.escalation.severity);
      setEscalationAssignee(activeIncident.escalation.assigneeEmail || '');
      setEscalationStatus(activeIncident.escalation.investigationStatus);
      setPostIncidentNotes(activeIncident.escalation.postIncidentReviewNotes || '');
    }
  }, [activeIncident]);

  const handleUpdateEscalation = async (acknowledge = false) => {
    if (!activeIncident) return;
    setEscalationBusy(true);
    setDownloadError(null);
    try {
      await api.updateIncidentEscalation(activeIncident.id, {
        severity: escalationSeverity,
        assigneeEmail: escalationAssignee.trim() || undefined,
        acknowledge,
        investigationStatus: acknowledge ? 'acknowledged' : escalationStatus,
        postIncidentReviewNotes: postIncidentNotes,
      });
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Unable to update incident escalation.');
    } finally {
      setEscalationBusy(false);
    }
  };

  const linkedEvidenceRequests: RequestMetricRecord[] = useMemo(() => {
    if (!activeIncident) return [];
    const snapshot = activeIncident.evidenceSnapshot;
    const snapshotEntries: RequestMetricRecord[] = snapshot
      ? [
          ...(snapshot.failingRequests ?? []),
          ...(snapshot.stableControlRequest ? [snapshot.stableControlRequest] : []),
          ...(snapshot.recoveryRequests ?? []),
        ]
      : [];
    if (snapshotEntries.length > 0) {
      const seen = new Set<string>();
      return snapshotEntries.filter((r) => {
        if (seen.has(r.id)) return false;
        seen.add(r.id);
        return true;
      });
    }
    const targetIds = new Set<string>([
      ...activeIncident.failingRequestIds,
      ...(activeIncident.stableControlRequestId
        ? [activeIncident.stableControlRequestId]
        : []),
      ...activeIncident.recoveryChecks.map((c) => c.requestId),
    ]);
    return state.recentRequests
      .filter((r) => targetIds.has(r.id))
      .reverse();
  }, [activeIncident, state.recentRequests]);

  const handleDownload = async (incidentId: string, format: 'md' | 'json') => {
    setDownloadingFormat(format);
    setDownloadError(null);
    try {
      await api.downloadIncidentReport(incidentId, format);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Unable to download report.');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const openCount = state.incidents.filter((i) => i.status === 'verifying_recovery').length;
  const recoveredCount = state.incidents.filter((i) => i.status === 'recovered').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-mono tabular-nums text-[#151A16]/65">
              {state.incidents.length} total · {openCount} verifying recovery · {recoveredCount} recovered ·{' '}
              {state.geminiConfigured ? 'Gemini diagnosis ready' : 'Rule-based fallback active'}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#151A16] mt-1">
              Incident Investigation Center
            </h1>
            <p className="text-sm text-[#151A16]/75 mt-1 max-w-2xl">
              Investigate rollback forensics, inspect linked failing and control transactions, generate evidence-based Gemini diagnosis, and export postmortem reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-0.5 rounded-md bg-[#E5E8CE]/75 p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'verifying_recovery', label: 'Verifying' },
                  { id: 'recovered', label: 'Recovered' },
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
                placeholder="Search incident or ID..."
                aria-label="Search incidents"
                className="w-44 rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/35 pl-8 pr-3 py-1.5 text-xs text-[#151A16] placeholder:text-[#151A16]/45 focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>
          </div>
        </div>
      </section>

      {downloadError && (
        <div className="rounded-md border border-[#B94B49]/40 bg-[#F5F6EC] px-4 py-3 text-xs font-medium text-[#B94B49]">
          {downloadError}
        </div>
      )}

      {filteredIncidents.length === 0 ? (
        <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-10 text-center space-y-3">
          <ShieldCheck className="h-8 w-8 text-[#789575] mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16]">
              {state.incidents.length === 0
                ? 'No Rollback Incidents Recorded'
                : 'No Incidents Match This Filter'}
            </h2>
            <p className="text-xs sm:text-sm text-[#151A16]/65 max-w-md mx-auto">
              {state.incidents.length === 0
                ? 'Incidents are created automatically when DeployShield catches consecutive Candidate V2 checkout failures while Stable V1 passes, or when an operator initiates rollback.'
                : 'Adjust your status filter or search query to inspect recorded incidents.'}
            </p>
          </div>
          {state.incidents.length === 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onRunGuidedDrill}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run End-to-End Protection Drill</span>
              </button>
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Incident Selector Rail */}
          <aside className="xl:col-span-4 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#354D36]/12 bg-[#E5E8CE]/45 text-xs font-mono text-[#151A16]/75">
              Recorded Incidents ({filteredIncidents.length})
            </div>
            <div className="divide-y divide-[#354D36]/10 max-h-[640px] overflow-y-auto">
              {filteredIncidents.map((inc) => {
                const selected = activeIncident?.id === inc.id;
                const isVerifying = inc.status === 'verifying_recovery';
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => onSelectIncident(inc.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      selected
                        ? 'bg-[#354D36] text-[#F5F6EC]'
                        : 'bg-[#F5F6EC] text-[#151A16] hover:bg-[#E5E8CE]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-xs tabular-nums">
                      <span className="font-semibold">{inc.id}</span>
                      <span
                        className={
                          selected
                            ? 'text-[#E5E8CE]'
                            : isVerifying
                              ? 'text-[#B94B49] font-semibold'
                              : 'text-[#354D36] font-semibold'
                        }
                      >
                        {isVerifying
                          ? `Verifying ${inc.recoveryChecks.length}/${inc.requiredRecoveryChecks}`
                          : 'Recovered'}
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-medium leading-snug line-clamp-2">
                      {inc.title}
                    </div>
                    <div
                      className={`mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums ${
                        selected ? 'text-[#E5E8CE]/80' : 'text-[#151A16]/60'
                      }`}
                    >
                      <span>{formatTimestamp(inc.rolledBackAt)}</span>
                      <span>
                        {inc.diagnosis
                          ? inc.diagnosis.source === 'gemini'
                            ? 'Gemini Diagnosed'
                            : 'Fallback Diagnosed'
                          : 'Undiagnosed'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Detailed Forensic Investigation Workspace */}
          {activeIncident && (
            <div className="xl:col-span-8 space-y-5">
              {/* Overview & Report Export Actions */}
              <article
                className={`rounded-lg border bg-[#F5F6EC] p-6 space-y-5 ${
                  activeIncident.status === 'verifying_recovery'
                    ? 'border-[#B94B49]/40'
                    : 'border-[#354D36]/15'
                }`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="font-semibold text-[#151A16]">
                        {activeIncident.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium inline-flex items-center gap-1 ${
                          activeIncident.status === 'verifying_recovery'
                            ? 'text-[#B94B49]'
                            : 'text-[#354D36]'
                        }`}
                      >
                        {activeIncident.status === 'verifying_recovery' ? (
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {activeIncident.status === 'verifying_recovery'
                            ? `Verifying Recovery (${activeIncident.recoveryChecks.length}/${activeIncident.requiredRecoveryChecks})`
                            : 'Recovered & Verified'}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#151A16]/65">
                        {activeIncident.triggerType === 'auto_rollback'
                          ? 'Automatic Rollback'
                          : 'Manual Rollback'}
                      </span>
                    </div>

                    <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16]">
                      {activeIncident.title}
                    </h2>
                    <p className="text-sm text-[#151A16]/80 leading-relaxed">
                      {activeIncident.reason}
                    </p>
                  </div>

                  {/* Export & Recovery Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleDownload(activeIncident.id, 'md')}
                      disabled={downloadingFormat !== null}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/60 px-3 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5 text-[#354D36]" aria-hidden="true" />
                      <span>
                        {downloadingFormat === 'md' ? 'Exporting...' : 'Report (.md)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDownload(activeIncident.id, 'json')}
                      disabled={downloadingFormat !== null}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 bg-[#F5F6EC] px-3 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/60 disabled:opacity-50 whitespace-nowrap"
                    >
                      <FileJson className="h-3.5 w-3.5 text-[#354D36]" aria-hidden="true" />
                      <span>
                        {downloadingFormat === 'json' ? 'Exporting...' : 'Report (.json)'}
                      </span>
                    </button>

                    {activeIncident.status === 'verifying_recovery' && (
                      <button
                        type="button"
                        onClick={onVerifyRecovery}
                        disabled={busyAction !== null}
                        className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
                      >
                        {busyAction === 'verify-recovery'
                          ? 'Verifying...'
                          : `Run ${Math.max(0, activeIncident.requiredRecoveryChecks - activeIncident.recoveryChecks.length)} Stable Check(s)`}
                      </button>
                    )}
                  </div>
                </div>

                {/* Timestamps & Metadata */}
                <dl className="grid grid-cols-1 gap-4 pt-4 border-t border-[#354D36]/12 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div>
                    <dt className="text-[#151A16]/60">Detected At</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#151A16]">
                      {formatFullDateTime(activeIncident.detectedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#151A16]/60">Rolled Back At</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#151A16]">
                      {formatFullDateTime(activeIncident.rolledBackAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#151A16]/60">Recovery Verified</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#354D36]">
                      {activeIncident.recoveryVerifiedAt
                        ? formatFullDateTime(activeIncident.recoveryVerifiedAt)
                        : 'Pending'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#151A16]/60">Fault Mode & Exposure</dt>
                    <dd className="mt-1 text-[#151A16]">
                      <span className="font-mono tabular-nums">
                        {activeIncident.previousCandidatePercent}% V2
                      </span>
                      {' · '}
                      <span>{formatFaultModeLabel(activeIncident.faultMode)}</span>
                    </dd>
                  </div>
                </dl>

                {/* Recovery Verification Ledger */}
                <div className="pt-4 border-t border-[#354D36]/12">
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-medium text-[#151A16]">
                      Recovery Verification ({activeIncident.requiredRecoveryChecks} Consecutive Stable V1 Transactions)
                    </span>
                    <span className="font-mono tabular-nums text-[#354D36]">
                      {activeIncident.recoveryChecks.length}/{activeIncident.requiredRecoveryChecks} complete
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {Array.from(
                      { length: activeIncident.requiredRecoveryChecks },
                      (_, i) => i + 1
                    ).map((stepNum) => {
                      const check = activeIncident.recoveryChecks[stepNum - 1];
                      return (
                        <div
                          key={stepNum}
                          className={`rounded-md border px-3.5 py-2.5 text-xs ${
                            check
                              ? 'border-[#354D36]/25 bg-[#E5E8CE]/55'
                              : 'border-[#354D36]/12 bg-[#E5E8CE]/20 text-[#151A16]/55'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono tabular-nums">
                            <span className="font-semibold text-[#151A16]">
                              Check #{stepNum}
                            </span>
                            <span className={check ? 'text-[#354D36] font-medium' : ''}>
                              {check ? 'Passed' : 'Pending'}
                            </span>
                          </div>
                          {check ? (
                            <div className="mt-1 font-mono text-[11px] text-[#151A16]/75 space-y-0.5">
                              <div>{check.orderId ?? check.requestId}</div>
                              <div>
                                {formatTimestamp(check.timestamp)} · {check.latencyMs.toFixed(1)} ms
                              </div>
                            </div>
                          ) : (
                            <div className="mt-1 text-[11px]">
                              Awaiting Stable V1 checkout
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>

              {/* V1.3 Incident Escalation & Post-Incident Review Workflow */}
              <section className="rounded-lg border border-[#354D36]/20 bg-[#F5F6EC] p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#354D36]/12 pb-3">
                  <div>
                    <div className="text-xs font-mono uppercase text-[#354D36]">
                      Enterprise Incident Escalation & On-Call Response
                    </div>
                    <h3 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                      Severity Classification, Acknowledgement & Review
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="px-2.5 py-1 bg-[#354D36] text-[#F5F6EC] font-semibold">
                      {activeIncident.escalation?.severity ?? escalationSeverity}
                    </span>
                    <span className="px-2.5 py-1 border border-[#354D36]/25 text-[#151A16] uppercase">
                      {activeIncident.escalation?.investigationStatus ?? escalationStatus}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-mono uppercase text-[10px] text-[#151A16]/70 mb-1">
                      Incident Severity
                    </label>
                    <select
                      value={escalationSeverity}
                      onChange={(e) =>
                        setEscalationSeverity(
                          e.target.value as 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4'
                        )
                      }
                      className="w-full rounded border border-[#354D36]/25 bg-white px-2.5 py-1.5 text-xs font-mono text-[#151A16]"
                    >
                      <option value="SEV-1">SEV-1 (Critical Dual/Production Impact)</option>
                      <option value="SEV-2">SEV-2 (High Canary Rollback)</option>
                      <option value="SEV-3">SEV-3 (Moderate Degradation)</option>
                      <option value="SEV-4">SEV-4 (Low / Informational)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-mono uppercase text-[10px] text-[#151A16]/70 mb-1">
                      Investigation Status
                    </label>
                    <select
                      value={escalationStatus}
                      onChange={(e) =>
                        setEscalationStatus(
                          e.target.value as
                            | 'open'
                            | 'acknowledged'
                            | 'investigating'
                            | 'mitigated'
                            | 'resolved'
                        )
                      }
                      className="w-full rounded border border-[#354D36]/25 bg-white px-2.5 py-1.5 text-xs font-mono text-[#151A16]"
                    >
                      <option value="open">open</option>
                      <option value="acknowledged">acknowledged</option>
                      <option value="investigating">investigating</option>
                      <option value="mitigated">mitigated</option>
                      <option value="resolved">resolved</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-mono uppercase text-[10px] text-[#151A16]/70 mb-1">
                      Assigned Responder Email
                    </label>
                    <input
                      type="email"
                      value={escalationAssignee}
                      onChange={(e) => setEscalationAssignee(e.target.value)}
                      placeholder="sre-oncall@company.com"
                      className="w-full rounded border border-[#354D36]/25 bg-white px-2.5 py-1.5 text-xs font-mono text-[#151A16]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-mono uppercase text-[10px] text-[#151A16]/70 mb-1">
                    Post-Incident Review & Prevention Notes
                  </label>
                  <textarea
                    rows={2}
                    value={postIncidentNotes}
                    onChange={(e) => setPostIncidentNotes(e.target.value)}
                    placeholder="Document root cause verification, customer impact, and follow-up engineering items..."
                    className="w-full rounded border border-[#354D36]/25 bg-white p-2.5 text-xs text-[#151A16]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#354D36]/12 text-xs">
                  <div className="font-mono text-[11px] text-[#151A16]/70">
                    Notification Channels:{' '}
                    {(activeIncident.escalation?.notificationDeliveries ?? [])
                      .map((n) => `${n.channel}: ${n.status}`)
                      .join(' · ') || 'in_app_workspace: delivered · aws_sns: not_configured'}
                  </div>
                  <div className="flex items-center gap-2">
                    {!activeIncident.escalation?.acknowledgedAt && (
                      <button
                        type="button"
                        disabled={escalationBusy}
                        onClick={() => void handleUpdateEscalation(true)}
                        className="rounded bg-[#E5E8CE] border border-[#354D36]/30 px-3 py-1.5 text-xs font-medium text-[#151A16] hover:bg-[#354D36] hover:text-[#F5F6EC]"
                      >
                        Acknowledge Incident
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={escalationBusy}
                      onClick={() => void handleUpdateEscalation(false)}
                      className="rounded bg-[#354D36] px-3.5 py-1.5 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                    >
                      {escalationBusy ? 'Saving...' : 'Save Escalation & Review'}
                    </button>
                  </div>
                </div>
              </section>

              {/* Gemini Evidence-Based Diagnosis Panel */}
              <section className="rounded-lg border border-[#354D36]/20 bg-[#F5F6EC] p-6 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[#354D36]/12 pb-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-mono text-[#354D36]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {activeIncident.diagnosis
                          ? activeIncident.diagnosis.source === 'gemini'
                            ? `Gemini Evidence-Based Diagnosis · ${activeIncident.diagnosis.model}`
                            : 'Labelled Rule-Based Fallback Diagnosis'
                          : state.geminiConfigured
                            ? 'Server-Side Gemini Diagnosis Ready'
                            : 'Rule-Based Fallback Ready (Gemini Secret Unset)'}
                      </span>
                    </div>
                    <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16] mt-0.5">
                      Root Cause & Prevention Analysis
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDiagnoseIncident(activeIncident.id)}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${busyAction === 'diagnose' ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>
                      {busyAction === 'diagnose'
                        ? 'Analyzing Evidence...'
                        : activeIncident.diagnosis
                          ? 'Re-run Diagnosis'
                          : 'Run Gemini Diagnosis'}
                    </span>
                  </button>
                </div>

                {!activeIncident.diagnosis ? (
                  <div className="py-5 text-center space-y-2">
                    <p className="text-sm font-medium text-[#151A16]">
                      Diagnosis not yet generated for {activeIncident.id}
                    </p>
                    <p className="text-xs text-[#151A16]/65 max-w-lg mx-auto">
                      Click &ldquo;Run Gemini Diagnosis&rdquo; to analyze recorded failing Candidate V2 transactions, Stable V1 control verification, and recovery telemetry via server-side Gemini (with automatic labelled rule-based fallback if unavailable).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {activeIncident.diagnosis.fallbackNotice && (
                      <div className="rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/55 px-4 py-3 text-xs text-[#151A16]/85">
                        <span className="font-semibold text-[#354D36]">
                          Rule-Based Fallback Label:{' '}
                        </span>
                        {activeIncident.diagnosis.fallbackNotice}
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#151A16]/60">
                        <span>
                          Confidence: {activeIncident.diagnosis.confidence.toUpperCase()}
                        </span>
                        <span>
                          Generated {formatFullDateTime(activeIncident.diagnosis.generatedAt)}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-[#151A16]">
                        {activeIncident.diagnosis.summary}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 text-xs">
                      <div className="space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                        <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                          Probable Root Causes
                        </h4>
                        <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 leading-relaxed">
                          {activeIncident.diagnosis.probableRootCauses.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                        <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                          Supporting Evidence
                        </h4>
                        <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 font-mono text-[11px] leading-relaxed">
                          {activeIncident.diagnosis.supportingEvidence.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                        <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                          Affected Business Functionality
                        </h4>
                        <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 leading-relaxed">
                          {(activeIncident.diagnosis.affectedBusinessFunctionality ?? []).map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                        <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                          Corrective Actions
                        </h4>
                        <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 leading-relaxed">
                          {activeIncident.diagnosis.correctiveActions.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                        <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                          Prevention Strategies
                        </h4>
                        <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 leading-relaxed">
                          {activeIncident.diagnosis.preventionStrategies.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                        <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                          Recovery Verification Steps
                        </h4>
                        <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 leading-relaxed">
                          {(activeIncident.diagnosis.recoveryVerificationSteps ?? []).map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      {(activeIncident.diagnosis.knownUncertainties ?? []).length > 0 && (
                        <div className="md:col-span-2 space-y-2 rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/25 p-4">
                          <h4 className="font-display text-base font-bold uppercase text-[#151A16]">
                            Known Uncertainties & Scope Limits
                          </h4>
                          <ul className="space-y-1.5 text-[#151A16]/85 list-disc pl-4 leading-relaxed">
                            {(activeIncident.diagnosis.knownUncertainties ?? []).map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Linked Forensic Request Evidence Table */}
              {linkedEvidenceRequests.length > 0 && (
                <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
                  <div className="px-6 py-4 border-b border-[#354D36]/12">
                    <h3 className="font-display text-lg font-bold uppercase tracking-tight text-[#151A16]">
                      Linked Forensic Request Telemetry
                    </h3>
                    <p className="text-xs text-[#151A16]/65 mt-0.5">
                      Actual server-recorded failing Candidate V2, Stable V1 control, and recovery verification requests for {activeIncident.id}.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 text-[#151A16]/70">
                          <th className="py-2.5 px-5 font-medium">Time</th>
                          <th className="py-2.5 px-3 font-medium">Request ID</th>
                          <th className="py-2.5 px-3 font-medium">Role</th>
                          <th className="py-2.5 px-3 font-medium">Version</th>
                          <th className="py-2.5 px-3 font-medium">Result</th>
                          <th className="py-2.5 px-5 font-medium text-right">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#354D36]/10">
                        {linkedEvidenceRequests.map((req) => {
                          const role = activeIncident.failingRequestIds.includes(req.id)
                            ? 'Trigger Failure'
                            : activeIncident.stableControlRequestId === req.id
                              ? 'V1 Control Check'
                              : 'Recovery Verification';
                          return (
                            <tr key={req.id} className="hover:bg-[#E5E8CE]/25">
                              <td className="py-2.5 px-5 font-mono tabular-nums text-[#151A16]/75 whitespace-nowrap">
                                {formatTimestamp(req.timestamp)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#151A16] whitespace-nowrap">
                                {req.id}
                              </td>
                              <td className="py-2.5 px-3 text-[#151A16]/80 whitespace-nowrap">
                                {role}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap">
                                {req.version.toUpperCase()}
                              </td>
                              <td
                                className={`py-2.5 px-3 font-mono font-medium whitespace-nowrap ${
                                  req.success ? 'text-[#354D36]' : 'text-[#B94B49]'
                                }`}
                              >
                                HTTP {req.httpStatus} ·{' '}
                                {req.success ? req.orderId ?? 'Passed' : req.errorCode ?? 'Failed'}
                              </td>
                              <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[#151A16]/75 whitespace-nowrap">
                                {req.latencyMs.toFixed(1)} ms
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
