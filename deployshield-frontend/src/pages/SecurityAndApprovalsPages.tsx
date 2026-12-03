import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  KeyRound,
  Lock,
  Power,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { formatFullDateTime } from '../lib/format';
import { recordAuditLog } from '../lib/firestoreService';
import type {
  DeploymentGateReport,
  ProjectEnvironment,
  SecurityCommandCenterSnapshot,
  SecuritySeverity,
  SystemState,
} from '../types';

// ============================================================================
// 1. V1.3 SECURITY COMMAND CENTER PAGE
// ============================================================================
export function SecurityCenterPage({
  state,
}: {
  state: SystemState;
}) {
  const {
    activeWorkspaceId,
    firebaseUser,
    myRole,
    canManageWorkspace,
    canAuditSecurity,
    pushToast,
  } = useAuthWorkspace();

  const [snapshot, setSnapshot] = useState<SecurityCommandCenterSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'ALL' | SecuritySeverity>('ALL');

  const loadSecuritySnapshot = useCallback(async () => {
    if (!activeWorkspaceId) return;
    setLoading(true);
    try {
      const data = await api.getSecurityCommandCenter();
      setSnapshot(data);
    } catch (err) {
      pushToast({
        title: 'Security Command Center access restricted',
        description:
          err instanceof Error
            ? err.message
            : 'Requires Owner, Admin, or Security Auditor role.',
        variant: 'warning',
      });
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, pushToast]);

  useEffect(() => {
    void loadSecuritySnapshot();
  }, [loadSecuritySnapshot, state.updatedAt]);

  const handleRevokeSession = async (sessionId: string) => {
    if (!canManageWorkspace) {
      pushToast({
        title: 'Owner or Admin role required',
        description: 'Only Workspace Owners or Admins can revoke team sessions.',
        variant: 'warning',
      });
      return;
    }
    setBusySessionId(sessionId);
    try {
      await api.revokeSession(sessionId, 'Revoked from Security Command Center');
      if (activeWorkspaceId && firebaseUser?.email) {
        await recordAuditLog({
          workspaceId: activeWorkspaceId,
          resourceId: sessionId,
          action: 'session_revoked',
          summary: `Revoked active session ${sessionId} from Security Command Center.`,
          previousState: 'revoked=false',
          resultingState: 'revoked=true',
          outcome: 'success',
        });
      }
      pushToast({
        title: 'Session revoked',
        description: `Session ${sessionId} has been revoked immediately on the server.`,
        variant: 'success',
      });
      await loadSecuritySnapshot();
    } catch (err) {
      pushToast({
        title: 'Session revocation failed',
        description: err instanceof Error ? err.message : 'Unable to revoke session.',
        variant: 'error',
      });
    } finally {
      setBusySessionId(null);
    }
  };

  const handleExportEvidence = async (format: 'json' | 'csv') => {
    try {
      if (format === 'csv') {
        const csv = await api.exportServerAuditEvidenceCsv();
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `deployshield-compliance-evidence-${activeWorkspaceId ?? 'workspace'}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const json = await api.exportServerAuditEvidenceJson();
        const blob = new Blob([JSON.stringify(json, null, 2)], {
          type: 'application/json;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `deployshield-compliance-evidence-${activeWorkspaceId ?? 'workspace'}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
      pushToast({
        title: `Exported ${format.toUpperCase()} Compliance Evidence`,
        description: 'Downloaded append-only audit and security evidence bundle.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export evidence.',
        variant: 'error',
      });
    }
  };

  const filteredFindings =
    snapshot?.findings.filter(
      (f) => severityFilter === 'ALL' || f.severity === severityFilter
    ) ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.3 Enterprise Security Architecture · Role: {(myRole ?? 'viewer').toUpperCase()}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Security Command Center
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1 max-w-3xl">
            Deterministic configuration findings, active session revocation, 5-role RBAC permission governance, and real-time security event telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAuditSecurity && (
            <>
              <button
                type="button"
                onClick={() => void handleExportEvidence('json')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3 py-2 text-xs font-medium hover:bg-[#E5E8CE]/60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Evidence JSON</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportEvidence('csv')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3 py-2 text-xs font-medium hover:bg-[#E5E8CE]/60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Evidence CSV</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void loadSecuritySnapshot()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] text-[#F5F6EC] px-3.5 py-2 text-xs font-medium hover:bg-[#283B29]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4">
          <div className="text-[11px] font-mono uppercase opacity-65">Open Findings</div>
          <div className="font-mono text-2xl font-bold mt-1">
            {snapshot?.findings.filter((f) => f.status === 'open').length ?? 0}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">
            {snapshot?.findings.filter((f) => f.status === 'verified_secure').length ?? 0} verified secure
          </div>
        </div>
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4">
          <div className="text-[11px] font-mono uppercase opacity-65">Active Sessions</div>
          <div className="font-mono text-2xl font-bold mt-1 text-[#354D36] dark:text-[#A9C7A5]">
            {snapshot?.activeSessions.filter((s) => !s.revoked).length ?? 1}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">
            {snapshot?.activeSessions.filter((s) => s.revoked).length ?? 0} revoked
          </div>
        </div>
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4">
          <div className="text-[11px] font-mono uppercase opacity-65">Blocked RBAC / API</div>
          <div className="font-mono text-2xl font-bold mt-1">
            {snapshot?.permissionViolationCount ?? 0}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">Server-enforced 403s</div>
        </div>
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4">
          <div className="text-[11px] font-mono uppercase opacity-65">Failed Auth Attempts</div>
          <div className="font-mono text-2xl font-bold mt-1">
            {snapshot?.failedLoginAttemptsCount ?? 0}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">Rate-limited at 25/min</div>
        </div>
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4">
          <div className="text-[11px] font-mono uppercase opacity-65">Kill Switch Status</div>
          <div
            className={`font-mono text-lg font-bold mt-1 uppercase ${
              state.killSwitch.active
                ? 'text-[#B94B49]'
                : 'text-[#354D36] dark:text-[#A9C7A5]'
            }`}
          >
            {state.killSwitch.active ? 'FROZEN (ACTIVE)' : 'STANDBY (ARMED)'}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">
            Circuit: {state.circuitBreaker.status.toUpperCase()}
          </div>
        </div>
      </section>

      {/* Deterministic Configuration & Posture Findings */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#354D36]/12 dark:border-[#789575]/20">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">
              Deterministic Security Posture & Configuration Findings
            </h2>
            <p className="text-xs opacity-75">
              Evaluated from real server configuration, webhook HMAC secrets, RBAC enforcement, and release policies. Never fabricated.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Critical', 'High', 'Medium', 'Low', 'Informational'] as const).map(
              (sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-mono ${
                    severityFilter === sev
                      ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                      : 'border-[#354D36]/20 hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24]'
                  }`}
                >
                  {sev}
                </button>
              )
            )}
          </div>
        </div>

        {filteredFindings.length === 0 ? (
          <div className="rounded-md border border-[#354D36]/15 bg-[#E5E8CE]/40 dark:bg-[#111612] p-6 text-center text-xs font-mono">
            No findings recorded for the selected severity filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredFindings.map((finding) => (
              <article
                key={finding.id}
                className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/70 dark:bg-[#111612] p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono uppercase opacity-70">
                      {finding.category} · {finding.severity}
                    </span>
                    <h3 className="text-sm font-bold mt-0.5">{finding.title}</h3>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-mono uppercase shrink-0 ${
                      finding.status === 'verified_secure'
                        ? 'border-[#354D36]/35 bg-[#354D36]/10 text-[#354D36] dark:text-[#A9C7A5]'
                        : finding.severity === 'Critical' || finding.severity === 'High'
                          ? 'border-[#B94B49]/40 bg-[#B94B49]/10 text-[#B94B49]'
                          : 'border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {finding.status === 'verified_secure' ? 'Verified Secure' : 'Open Finding'}
                  </span>
                </div>
                <p className="text-xs opacity-80">{finding.evidence}</p>
                {finding.status === 'open' && (
                  <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                    Remediation: {finding.remediation}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Active Session Management & Revocation */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#354D36]/12 dark:border-[#789575]/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">
              Active Session Management & Revocation
            </h2>
            <p className="text-xs opacity-75">
              Inspect verified JWT sessions across this workspace, detect new device fingerprints, and immediately revoke compromised sessions.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 dark:bg-[#111612] font-mono uppercase opacity-75">
                <th className="py-2.5 px-4">Session ID</th>
                <th className="py-2.5 px-4">Actor Email</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Device / IP</th>
                <th className="py-2.5 px-4">Last Active</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#354D36]/10">
              {(snapshot?.activeSessions ?? []).map((sess) => (
                <tr key={sess.sessionId} className="hover:bg-[#E5E8CE]/25">
                  <td className="py-3 px-4 font-mono">{sess.sessionId}</td>
                  <td className="py-3 px-4 font-medium">{sess.email}</td>
                  <td className="py-3 px-4 font-mono uppercase">{sess.role}</td>
                  <td className="py-3 px-4 font-mono text-[11px] max-w-xs truncate">
                    {sess.ipAddress} · {sess.userAgent}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {formatFullDateTime(sess.lastActiveAt)}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {sess.revoked ? (
                      <span className="text-[#B94B49] font-semibold">REVOKED</span>
                    ) : sess.suspiciousLoginDetected ? (
                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                        NEW FINGERPRINT
                      </span>
                    ) : (
                      <span className="text-[#354D36] dark:text-[#A9C7A5] font-semibold">
                        ACTIVE
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {!sess.revoked && canManageWorkspace && (
                      <button
                        type="button"
                        disabled={busySessionId === sess.sessionId}
                        onClick={() => void handleRevokeSession(sess.sessionId)}
                        className="rounded border border-[#B94B49]/40 px-2.5 py-1 text-xs font-medium text-[#B94B49] hover:bg-[#B94B49]/10"
                      >
                        {busySessionId === sess.sessionId ? 'Revoking...' : 'Revoke Session'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5-Role Enterprise Access Control (RBAC) Matrix */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#354D36]/12 dark:border-[#789575]/20">
          <h2 className="font-display text-2xl font-bold uppercase">
            Enterprise Access Control (5-Role RBAC Matrix)
          </h2>
          <p className="text-xs opacity-75">
            Enforced server-side on every protected backend API endpoint and in Firestore security rules.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 dark:bg-[#111612] font-mono uppercase">
                <th className="py-2.5 px-4">Capability</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4 text-center">Owner</th>
                <th className="py-2.5 px-4 text-center">Admin</th>
                <th className="py-2.5 px-4 text-center">Developer</th>
                <th className="py-2.5 px-4 text-center">Security Auditor</th>
                <th className="py-2.5 px-4 text-center">Viewer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#354D36]/10">
              {(snapshot?.rbacMatrix ?? []).map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 px-4 font-medium">{row.capability}</td>
                  <td className="py-3 px-4 font-mono text-[11px] opacity-75">{row.category}</td>
                  {(['owner', 'admin', 'developer', 'security_auditor', 'viewer'] as const).map(
                    (roleKey) => (
                      <td key={roleKey} className="py-3 px-4 text-center font-mono">
                        {row[roleKey] ? (
                          <span className="text-[#354D36] dark:text-[#A9C7A5] font-bold">
                            ALLOW
                          </span>
                        ) : (
                          <span className="opacity-45">DENY</span>
                        )}
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Real-Time Security Event Ledger */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#354D36]/12 dark:border-[#789575]/20">
          <h2 className="font-display text-2xl font-bold uppercase">
            Real-Time Security Event Ledger
          </h2>
          <p className="text-xs opacity-75">
            Append-only log of authentication activity, blocked RBAC attempts, deployment gate violations, session revocations, and webhook signature checks.
          </p>
        </div>

        {(snapshot?.recentSecurityEvents ?? []).length === 0 ? (
          <div className="p-6 text-center text-xs font-mono opacity-75">
            No findings or security violation events recorded in current window.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 dark:bg-[#111612] font-mono uppercase">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Event & Detail</th>
                  <th className="py-2.5 px-4">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10">
                {(snapshot?.recentSecurityEvents ?? []).map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      {formatFullDateTime(ev.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold">{ev.severity}</td>
                    <td className="py-2.5 px-4 font-mono">{ev.category}</td>
                    <td className="py-2.5 px-4 font-mono">{ev.actorEmail}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold">{ev.title}</div>
                      <div className="opacity-75 text-[11px]">{ev.detail}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono uppercase">
                      <span
                        className={
                          ev.outcome === 'blocked' || ev.outcome === 'failed'
                            ? 'text-[#B94B49] font-semibold'
                            : 'text-[#354D36] dark:text-[#A9C7A5]'
                        }
                      >
                        {ev.outcome}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-6 py-3 border-t border-[#354D36]/12 bg-[#E5E8CE]/35 dark:bg-[#111612] text-[11px] font-mono opacity-80">
          {snapshot?.complianceDisclaimer ??
            'DeployShield AI provides operational audit trails and security telemetry for engineering governance. It does not claim external regulatory certification.'}
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// 2. V1.3 DEPLOYMENT SECURITY GATE, PRODUCTION APPROVALS & KILL SWITCH PAGE
// ============================================================================
export function DeploymentApprovalsPage({
  state,
  onStateChange,
}: {
  state: SystemState;
  onStateChange: (next: SystemState) => void;
}) {
  const {
    activeWorkspaceId,
    activeProjectId,
    activeProject,
    firebaseUser,
    canEditReleases,
    canManageWorkspace,
    pushToast,
  } = useAuthWorkspace();

  const [selectedEnv, setSelectedEnv] = useState<ProjectEnvironment>(
    activeProject?.environment ?? 'production'
  );
  const [gateReport, setGateReport] = useState<DeploymentGateReport>(state.lastGateReport);
  const [candidateVersionInput, setCandidateVersionInput] = useState(
    activeProject?.candidateVersion ?? 'shieldmart-checkout-v2.0.0-rc1'
  );
  const [reviewCommentInput, setReviewCommentInput] = useState('');
  const [singleOwnerOverride, setSingleOwnerOverride] = useState(false);

  // Kill Switch controls
  const [killReason, setKillReason] = useState(
    'Emergency production release freeze & canary halt'
  );
  const [reauthConfirmed, setReauthConfirmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const refreshGate = useCallback(
    async (env: ProjectEnvironment) => {
      setBusy('gate');
      try {
        const rep = await api.evaluateDeploymentGate(env);
        setGateReport(rep);
      } catch (err) {
        pushToast({
          title: 'Gate evaluation failed',
          description: err instanceof Error ? err.message : 'Unable to evaluate gate.',
          variant: 'error',
        });
      } finally {
        setBusy(null);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    void refreshGate(selectedEnv);
  }, [refreshGate, selectedEnv, state.phase, state.killSwitch.active]);

  const handleRequestApproval = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEditReleases) return;
    setBusy('request');
    try {
      const res = await api.requestReleaseApproval({
        projectId: activeProjectId ?? 'default-project',
        projectName: activeProject?.name ?? 'ShieldMart Checkout Service',
        environment: selectedEnv,
        candidateVersion: candidateVersionInput,
      });
      onStateChange(res.state);
      pushToast({
        title: `Release Approval Requested (${res.approval.id})`,
        description: `Queued for ${selectedEnv.toUpperCase()} environment review.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Approval request failed',
        description: err instanceof Error ? err.message : 'Unable to request approval.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleReviewApproval = async (
    approvalId: string,
    decision: 'approved' | 'rejected'
  ) => {
    if (!canManageWorkspace) {
      pushToast({
        title: 'Owner or Admin role required',
        description: 'Only Workspace Owners or Admins can approve production releases.',
        variant: 'warning',
      });
      return;
    }
    setBusy(approvalId);
    try {
      const res = await api.reviewReleaseApproval(approvalId, {
        decision,
        comments:
          reviewCommentInput.trim() ||
          (decision === 'approved'
            ? 'Verified 10-check Deployment Security Gate; approved for canary rollout.'
            : 'Rejected due to unresolved release risk.'),
        allowAdminSelfApprovalInSingleOwnerWorkspace: singleOwnerOverride,
      });
      onStateChange(res.state);
      if (activeWorkspaceId && firebaseUser?.email) {
        await recordAuditLog({
          workspaceId: activeWorkspaceId,
          projectId: activeProjectId ?? undefined,
          resourceId: approvalId,
          action: decision === 'approved' ? 'release_approved' : 'release_rejected',
          summary: `Release request ${approvalId} ${decision} (${res.approval.environment}).`,
          previousState: 'status=pending',
          resultingState: `status=${decision}`,
          outcome: 'success',
        });
      }
      pushToast({
        title: `Release ${decision.toUpperCase()} (${approvalId})`,
        description: res.approval.reviewComments ?? '',
        variant: decision === 'approved' ? 'success' : 'info',
      });
      setReviewCommentInput('');
    } catch (err) {
      pushToast({
        title: 'Approval review blocked',
        description: err instanceof Error ? err.message : 'Unable to review request.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleDeployApprovedRelease = async (approvalId: string, env: ProjectEnvironment) => {
    setBusy(`deploy-${approvalId}`);
    try {
      const next = await api.deployCandidate(state.candidateFaultMode, {
        environment: env,
        approvalId,
        enforceApprovalGate: true,
      });
      onStateChange(next);
      pushToast({
        title: 'Approved Canary Release Activated',
        description: `Candidate V2 deployed at ${next.traffic.candidatePercent}% canary traffic.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Deployment blocked by Security Gate',
        description: err instanceof Error ? err.message : 'Unable to deploy candidate.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleToggleKillSwitch = async (targetActive: boolean) => {
    if (!canManageWorkspace) {
      pushToast({
        title: 'Owner or Admin required',
        description: 'Only Workspace Owners or Admins can operate the Emergency Kill Switch.',
        variant: 'warning',
      });
      return;
    }
    if (!reauthConfirmed) {
      pushToast({
        title: 'Step-Up Reauthentication Confirmation Required',
        description:
          'Confirm the step-up operator verification checkbox before toggling the Emergency Kill Switch.',
        variant: 'warning',
      });
      return;
    }

    setBusy('kill-switch');
    try {
      const next = await api.setEmergencyKillSwitch({
        active: targetActive,
        reason: killReason,
        reauthConfirmed: true,
      });
      onStateChange(next);
      if (activeWorkspaceId && firebaseUser?.email) {
        await recordAuditLog({
          workspaceId: activeWorkspaceId,
          projectId: activeProjectId ?? undefined,
          action: targetActive ? 'kill_switch_activated' : 'kill_switch_deactivated',
          summary: `${targetActive ? 'Activated' : 'Deactivated'} Emergency Kill Switch: ${killReason}`,
          previousState: `killSwitch.active=${!targetActive}`,
          resultingState: `killSwitch.active=${targetActive}`,
          outcome: 'success',
        });
      }
      pushToast({
        title: targetActive
          ? 'EMERGENCY KILL SWITCH ACTIVATED'
          : 'Emergency Kill Switch Cleared',
        description: targetActive
          ? 'All canary promotions, new deployments, and synthetic probes are frozen.'
          : 'Normal release protection operations may resume.',
        variant: targetActive ? 'warning' : 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Kill Switch operation failed',
        description: err instanceof Error ? err.message : 'Unable to toggle Kill Switch.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.3 Release Governance · 10-Check Pre-Deployment Gate · Production Approvals · Kill Switch
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Deployment Security Gate & Production Approvals
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1 max-w-3xl">
            Enforce mandatory pre-deployment security checks, environment-scoped release approvals, and the step-up authenticated Emergency Kill Switch.
          </p>
        </div>
      </div>

      {/* Emergency Kill Switch Control Panel */}
      <section
        className={`rounded-lg border p-6 space-y-4 ${
          state.killSwitch.active
            ? 'border-[#B94B49] bg-[#B94B49]/10'
            : 'border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono uppercase">
              <AlertOctagon
                className={`h-4 w-4 ${
                  state.killSwitch.active ? 'text-[#B94B49]' : 'text-[#354D36] dark:text-[#A9C7A5]'
                }`}
              />
              <span>Section 8 · Emergency Release Freeze & Kill Switch</span>
            </div>
            <h2 className="font-display text-2xl font-bold uppercase">
              {state.killSwitch.active
                ? 'EMERGENCY KILL SWITCH ACTIVE — RELEASES & PROMOTIONS FROZEN'
                : 'Emergency Kill Switch (Armed & Standby)'}
            </h2>
            <p className="text-xs opacity-80 max-w-3xl">
              Immediately stops active canary promotions, freezes new releases, pauses synthetic traffic, suspends production automation, and restores 100% traffic to Stable V1 ONLY when Stable V1 is verified healthy.
            </p>
          </div>

          <span
            className={`rounded-md border px-3 py-1.5 text-xs font-mono font-bold uppercase shrink-0 ${
              state.killSwitch.active
                ? 'border-[#B94B49] bg-[#B94B49] text-white'
                : 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
            }`}
          >
            {state.killSwitch.active ? 'ACTIVE FREEZE' : 'NORMAL OPERATION'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium mb-1">
              Operator Reason / Audit Justification
            </label>
            <input
              type="text"
              value={killReason}
              onChange={(e) => setKillReason(e.target.value)}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={reauthConfirmed}
                onChange={(e) => setReauthConfirmed(e.target.checked)}
                className="h-4 w-4 accent-[#354D36]"
              />
              <span>
                Confirm Step-Up Operator Reauthentication & Audit Record ({firebaseUser?.email})
              </span>
            </label>

            <div className="flex items-center gap-2">
              {!state.killSwitch.active ? (
                <button
                  type="button"
                  disabled={busy !== null || !canManageWorkspace}
                  onClick={() => void handleToggleKillSwitch(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#B94B49] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9e3d3b] disabled:opacity-50"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>Activate Emergency Kill Switch</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null || !canManageWorkspace}
                  onClick={() => void handleToggleKillSwitch(false)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-4 py-2 text-xs font-semibold text-[#F5F6EC] hover:bg-[#273a28] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Deactivate Kill Switch & Unfreeze Releases</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 10-Check Pre-Deployment Security Gate Inspector */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#354D36]/12 dark:border-[#789575]/20">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">
              10-Check Pre-Deployment Security Gate
            </h2>
            <p className="text-xs opacity-75">
              Every deployment is verified against all 10 governance checks before traffic allocation can change.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(['development', 'staging', 'production'] as const).map((env) => (
              <button
                key={env}
                type="button"
                onClick={() => setSelectedEnv(env)}
                className={`rounded-md border px-3 py-1.5 text-xs font-mono uppercase ${
                  selectedEnv === env
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : 'border-[#354D36]/25 hover:bg-[#E5E8CE]/60'
                }`}
              >
                {env}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {gateReport.checks.map((chk) => (
            <div
              key={chk.id}
              className={`rounded-md border p-3.5 flex items-start justify-between gap-3 ${
                chk.passed
                  ? 'border-[#354D36]/15 bg-white/60 dark:bg-[#111612]'
                  : 'border-[#B94B49]/40 bg-[#B94B49]/10'
              }`}
            >
              <div className="space-y-1">
                <div className="text-xs font-bold">{chk.label}</div>
                <div className="text-xs opacity-80">{chk.reason}</div>
                <div className="text-[11px] font-mono opacity-65">{chk.evidence}</div>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-mono font-bold uppercase shrink-0 ${
                  chk.passed
                    ? 'bg-[#354D36]/15 text-[#354D36] dark:text-[#A9C7A5]'
                    : 'bg-[#B94B49] text-white'
                }`}
              >
                {chk.passed ? 'PASS' : chk.blocking ? 'BLOCKED' : 'WARN'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Production Approval Request & Review Queue */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#354D36]/12 dark:border-[#789575]/20">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">
              Environment-Aware Release Approval Workflow
            </h2>
            <p className="text-xs opacity-75">
              Development: Automatic release allowed · Staging: Configurable approval · Production: Mandatory explicit Owner/Admin approval before activation.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleRequestApproval}
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Target Environment</label>
            <select
              value={selectedEnv}
              onChange={(e) => setSelectedEnv(e.target.value as ProjectEnvironment)}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono uppercase"
            >
              <option value="development">DEVELOPMENT (Auto Allowed)</option>
              <option value="staging">STAGING (Configurable)</option>
              <option value="production">PRODUCTION (Mandatory Approval)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Candidate Build Version</label>
            <input
              type="text"
              value={candidateVersionInput}
              onChange={(e) => setCandidateVersionInput(e.target.value)}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={busy !== null || !canEditReleases}
              className="w-full rounded-md bg-[#354D36] text-[#F5F6EC] px-4 py-2 text-xs font-semibold hover:bg-[#273a28] disabled:opacity-50"
            >
              Request {selectedEnv.toUpperCase()} Release Approval
            </button>
          </div>
        </form>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <input
            type="text"
            value={reviewCommentInput}
            onChange={(e) => setReviewCommentInput(e.target.value)}
            placeholder="Optional reviewer decision comment..."
            className="flex-1 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-1.5 text-xs"
          />
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={singleOwnerOverride}
              onChange={(e) => setSingleOwnerOverride(e.target.checked)}
              className="h-4 w-4 accent-[#354D36]"
            />
            <span>Single-Owner Workspace Admin Review Override</span>
          </label>
        </div>

        {state.approvalRequests.length === 0 ? (
          <div className="rounded-md border border-[#354D36]/15 bg-[#E5E8CE]/40 dark:bg-[#111612] p-5 text-center text-xs font-mono opacity-75">
            No release approval requests submitted yet. Use the form above to submit a Production release request.
          </div>
        ) : (
          <div className="space-y-3">
            {state.approvalRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-md border border-[#354D36]/20 bg-white/75 dark:bg-[#111612] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="font-bold">{req.id}</span>
                    <span>·</span>
                    <span className="uppercase font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                      {req.environment}
                    </span>
                    <span>·</span>
                    <span>{req.candidateVersion}</span>
                    <span>·</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] uppercase font-bold ${
                        req.status === 'approved'
                          ? 'bg-[#354D36] text-[#F5F6EC]'
                          : req.status === 'rejected'
                            ? 'bg-[#B94B49] text-white'
                            : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <div className="text-xs opacity-80">
                    Requested by <span className="font-mono">{req.requestedByEmail}</span> at{' '}
                    {formatFullDateTime(req.requestedAt)} · Initial Canary:{' '}
                    {req.initialCanaryPercent}%
                  </div>
                  {req.reviewedByEmail && (
                    <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                      Reviewed by {req.reviewedByEmail} ({formatFullDateTime(req.reviewedAt!)}): &ldquo;
                      {req.reviewComments}&rdquo;
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {req.status === 'pending' && canManageWorkspace && (
                    <>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleReviewApproval(req.id, 'approved')}
                        className="rounded-md bg-[#354D36] text-[#F5F6EC] px-3 py-1.5 text-xs font-medium hover:bg-[#273a28]"
                      >
                        Approve Release
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleReviewApproval(req.id, 'rejected')}
                        className="rounded-md border border-[#B94B49]/40 text-[#B94B49] px-3 py-1.5 text-xs font-medium hover:bg-[#B94B49]/10"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {req.status === 'approved' && canEditReleases && (
                    <button
                      type="button"
                      disabled={busy !== null || state.killSwitch.active}
                      onClick={() =>
                        void handleDeployApprovedRelease(req.id, req.environment)
                      }
                      className="rounded-md bg-[#354D36] text-[#F5F6EC] px-3.5 py-1.5 text-xs font-semibold hover:bg-[#273a28] disabled:opacity-45"
                    >
                      Activate Approved Canary ({req.initialCanaryPercent}%)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
