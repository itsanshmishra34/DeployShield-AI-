import { useMemo, useState } from 'react';
import { Download, FileText, Search, ShieldCheck } from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import type { AuditAction } from '../types';

const ACTION_LABELS: Record<AuditAction, string> = {
  login: 'Login',
  project_created: 'Project Created',
  project_updated: 'Project Updated',
  project_archived: 'Project Archived',
  project_deleted: 'Project Deleted',
  policy_changed: 'Policy Changed',
  release_initiated: 'Release Initiated',
  stage_promoted: 'Stage Promoted',
  manual_rollback: 'Manual Rollback',
  auto_rollback: 'Automatic Rollback',
  recovery_verified: 'Recovery Verified',
  incident_escalated: 'Incident Escalated',
  transaction_journey_saved: 'Transaction Journey Saved',
  workspace_created: 'Workspace Created',
  workspace_updated: 'Workspace Updated',
  member_invited: 'Member Invited',
  member_updated: 'Member Updated',
  member_removed: 'Member Removed',
  integration_updated: 'Integration Updated',
  release_approved: 'Release Approved',
  release_rejected: 'Release Rejected',
  deployment_gate_blocked: 'Deployment Gate Blocked',
  kill_switch_activated: 'Kill Switch Activated',
  kill_switch_deactivated: 'Kill Switch Deactivated',
  circuit_breaker_tripped: 'Circuit Breaker Tripped',
  slo_updated: 'SLO Config Updated',
  resilience_experiment_run: 'Resilience Experiment Run',
  session_revoked: 'Session Revoked',
  config_restored: 'DR Config Restored',
};

export function AuditLogsPage() {
  const { activeWorkspace, auditLogs } = useAuthWorkspace();
  const [searchText, setSearchText] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | AuditAction>('all');

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (
        q &&
        !`${entry.actorEmail} ${entry.action} ${entry.summary} ${entry.resourceId ?? ''} ${entry.correlationId ?? ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, searchText, actionFilter]);

  const handleExportJson = () => {
    const payload = {
      disclaimer:
        'AUDIT EVIDENCE NOTICE: This export contains operational and security audit evidence recorded by DeployShield AI. It does not constitute a formal third-party regulatory certification (such as SOC 2, ISO 27001, or GDPR certification).',
      exportedAt: new Date().toISOString(),
      workspace: activeWorkspace?.slug ?? 'workspace',
      recordCount: filtered.length,
      records: filtered,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deployshield-audit-${activeWorkspace?.slug ?? 'workspace'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportServerCsv = async () => {
    const csv = await api.exportServerAuditEvidenceCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deployshield-compliance-evidence-${activeWorkspace?.slug ?? 'workspace'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Immutable Append-Only Trail · Zero Credentials Logged
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Audit Logs & Compliance Evidence
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3.5 py-2 text-xs font-medium hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24] disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Workspace JSON ({filtered.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportServerCsv()}
            className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Server Compliance CSV</span>
          </button>
        </div>
      </div>

      {/* Explicit non-certification compliance disclaimer */}
      <div className="rounded-md border border-[#354D36]/20 bg-[#F5F6EC] dark:bg-[#19201A] p-4 flex items-start gap-3 text-xs">
        <ShieldCheck className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5] shrink-0 mt-0.5" />
        <div className="text-[#151A16]/80 dark:text-[#EDF0E0]/80">
          <span className="font-mono uppercase font-semibold text-[#354D36] dark:text-[#A9C7A5]">
            Compliance Evidence Scope:{' '}
          </span>
          This append-only audit ledger provides verifiable operational and security evidence (actor, role, timestamp, correlation ID, previous/resulting state, and outcome). It is designed to support internal governance and security reviews and does not claim formal third-party regulatory certification (such as SOC 2, ISO 27001, or GDPR).
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search
            className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#151A16]/45 dark:text-[#EDF0E0]/45"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search actor, resource ID, correlation ID, or summary..."
            aria-label="Search audit logs"
            className="w-full rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'all' | AuditAction)}
          aria-label="Filter audit action"
          className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3 py-2 text-xs"
        >
          <option value="all">All Actions</option>
          {(Object.keys(ACTION_LABELS) as AuditAction[]).map((act) => (
            <option key={act} value={act}>
              {ACTION_LABELS[act]}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-10 text-center space-y-2">
          <FileText className="h-6 w-6 mx-auto text-[#354D36]/60 dark:text-[#A9C7A5]/60" aria-hidden="true" />
          <p className="font-display text-2xl font-bold uppercase">No audit entries match</p>
          <p className="text-xs text-[#151A16]/70 dark:text-[#EDF0E0]/70">
            Authenticated actions across logins, projects, policies, approvals, releases, rollbacks, kill switch activations, and workspace changes are logged here automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#354D36]/12 dark:border-[#789575]/20 text-[#151A16]/60 dark:text-[#EDF0E0]/60">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Outcome</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Summary</th>
                  <th className="px-4 py-3 font-medium">Workspace / Resource</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10 dark:divide-[#789575]/15">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#E5E8CE]/35 dark:hover:bg-[#232D24]/40">
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-[#151A16]/70 dark:text-[#EDF0E0]/70">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium whitespace-nowrap text-[#354D36] dark:text-[#A9C7A5]">
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] uppercase">
                      <span
                        className={`px-2 py-0.5 rounded-sm ${
                          entry.outcome === 'blocked' || entry.outcome === 'failed'
                            ? 'bg-[#B94B49]/15 text-[#B94B49]'
                            : 'bg-[#354D36]/15 text-[#354D36] dark:text-[#A9C7A5]'
                        }`}
                      >
                        {entry.outcome ?? 'success'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{entry.actorEmail}</td>
                    <td className="px-4 py-3 max-w-md">{entry.summary}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#151A16]/65 dark:text-[#EDF0E0]/65 whitespace-nowrap">
                      {entry.workspaceId}
                      {entry.resourceId ? ` / ${entry.resourceId}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

