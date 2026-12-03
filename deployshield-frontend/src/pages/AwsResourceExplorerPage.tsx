import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { formatFullDateTime } from '../lib/format';
import type { AwsResourceExplorerSnapshot, SystemState } from '../types';

interface AwsResourceExplorerPageProps {
  state: SystemState;
  onStateChange: (next: SystemState) => void;
}

export function AwsResourceExplorerPage({
  state,
  onStateChange,
}: AwsResourceExplorerPageProps) {
  const { activeWorkspaceId, canEditReleases, canManageWorkspace, pushToast } =
    useAuthWorkspace();

  const [snapshot, setSnapshot] = useState<AwsResourceExplorerSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [clusterArn, setClusterArn] = useState('');
  const [serviceArn, setServiceArn] = useState('');
  const [stableTargetGroupArn, setStableTargetGroupArn] = useState('');
  const [candidateTargetGroupArn, setCandidateTargetGroupArn] = useState('');
  const [targetCandidatePercent, setTargetCandidatePercent] = useState(
    state.traffic.candidatePercent
  );

  const loadSnapshot = useCallback(async () => {
    if (!activeWorkspaceId) return;
    setLoading(true);
    try {
      const res = await api.getAwsExplorer();
      setSnapshot(res);
      setClusterArn(res.deploymentControl.clusterArn ?? '');
      setServiceArn(res.deploymentControl.serviceArn ?? '');
      setStableTargetGroupArn(res.deploymentControl.stableTargetGroupArn ?? '');
      setCandidateTargetGroupArn(res.deploymentControl.candidateTargetGroupArn ?? '');
    } catch (err) {
      pushToast({
        title: 'AWS Explorer error',
        description: err instanceof Error ? err.message : 'Unable to inspect AWS status.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, pushToast]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleToggleApproval = async (approved: boolean) => {
    if (!canManageWorkspace) {
      pushToast({
        title: 'Admin or Owner role required',
        description: 'Only Workspace Owners or Admins can approve production AWS automation.',
        variant: 'warning',
      });
      return;
    }
    setBusy('approve');
    try {
      const res = await api.setAwsApproval({
        approved,
        clusterArn,
        serviceArn,
        stableTargetGroupArn,
        candidateTargetGroupArn,
      });
      setSnapshot((prev) =>
        prev ? { ...prev, deploymentControl: res.deploymentControl } : prev
      );
      pushToast({
        title: approved
          ? 'Production AWS Automation Approved'
          : 'Production AWS Automation Revoked',
        description: res.deploymentControl.scopeNotice,
        variant: approved ? 'success' : 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Approval update failed',
        description: err instanceof Error ? err.message : 'Unable to update approval.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveTargetArns = async (e: FormEvent) => {
    e.preventDefault();
    if (!snapshot) return;
    await handleToggleApproval(snapshot.deploymentControl.productionAutomationApproved);
  };

  const handleShiftTraffic = async (pct: number) => {
    setBusy('shift');
    try {
      const res = await api.shiftAwsTraffic(pct);
      onStateChange(res.state);
      setTargetCandidatePercent(pct);
      setSnapshot((prev) =>
        prev ? { ...prev, deploymentControl: res.adapter } : prev
      );
      pushToast({
        title: `ALB Weighted Target Shift: ${100 - pct}% V1 / ${pct}% V2`,
        description: res.adapter.lastActionSummary ?? 'Traffic weights updated.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Traffic shift blocked',
        description:
          err instanceof Error
            ? err.message
            : 'Enable Production Automation Approval first.',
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
            AWS Cloud-Native Control Plane · Region {snapshot?.region ?? 'us-east-1'} ·{' '}
            {snapshot?.credentialsConfigured
              ? 'IAM Credentials Detected'
              : 'Local / No AWS Credentials Required'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            AWS Integration Centre & Resource Explorer
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1 max-w-2xl">
            Inspect verified status for Amazon ECS, AWS Fargate, Amazon ECR, Application Load Balancer, CloudWatch, DynamoDB, and Amazon SNS, and manage the approval-gated ECS/ALB deployment control adapter.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSnapshot()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3.5 py-2 text-xs font-medium self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Re-verify AWS Resources</span>
        </button>
      </div>

      {/* 7 AWS Services Status Grid */}
      {snapshot && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {snapshot.resources.map((res) => {
            const isConnected = res.status === 'connected';
            const isUnverified = res.status === 'unverified';
            return (
              <article
                key={res.id}
                className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] uppercase text-[#354D36] dark:text-[#A9C7A5]">
                        {res.service} · {res.region}
                      </span>
                      <h2 className="font-display text-xl font-bold uppercase mt-0.5">
                        {res.displayName}
                      </h2>
                    </div>
                    <Cloud className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5] shrink-0" />
                  </div>

                  <p className="text-xs opacity-80 leading-relaxed">{res.detail}</p>
                </div>

                <div className="pt-3 border-t border-[#354D36]/12 dark:border-[#789575]/20 space-y-1 text-xs font-mono">
                  <div className="flex items-center justify-between">
                    <span className="opacity-60">Status:</span>
                    <span
                      className={`font-semibold uppercase ${
                        isConnected
                          ? 'text-[#354D36] dark:text-[#A9C7A5]'
                          : isUnverified
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'opacity-65'
                      }`}
                    >
                      {res.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className=" truncate opacity-75" title={res.identifier}>
                    ID: {res.identifier}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Narrowly Scoped ECS / ALB Deployment Control Adapter */}
      {snapshot && (
        <section className="rounded-lg border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-[#354D36]/15 dark:border-[#789575]/20">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                <Sliders className="h-3.5 w-3.5" />
                <span>Narrowly Scoped Deployment Control Adapter (ECS / ALB Only)</span>
              </div>
              <h2 className="font-display text-2xl font-bold uppercase mt-0.5">
                Production Automation Approval & Weighted Target Group Control
              </h2>
              <p className="text-xs opacity-75 mt-1 max-w-3xl">
                {snapshot.deploymentControl.scopeNotice}
              </p>
            </div>

            <div className="shrink-0">
              {snapshot.deploymentControl.productionAutomationApproved ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36] bg-[#354D36] px-3 py-1.5 text-xs font-mono text-[#F5F6EC]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Production Automation Approved</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-600/40 bg-amber-500/10 px-3 py-1.5 text-xs font-mono text-amber-800 dark:text-amber-300">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Approval Required Before Traffic Shift</span>
                </span>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveTargetArns} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium">
                  Amazon ECS Cluster ARN / Name
                </label>
                <input
                  type="text"
                  value={clusterArn}
                  onChange={(e) => setClusterArn(e.target.value)}
                  placeholder="arn:aws:ecs:us-east-1:123456789012:cluster/deployshield-cluster"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium">
                  ECS Fargate Service ARN / Name
                </label>
                <input
                  type="text"
                  value={serviceArn}
                  onChange={(e) => setServiceArn(e.target.value)}
                  placeholder="arn:aws:ecs:us-east-1:123456789012:service/deployshield-svc"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium">
                  ALB Stable V1 Target Group ARN
                </label>
                <input
                  type="text"
                  value={stableTargetGroupArn}
                  onChange={(e) => setStableTargetGroupArn(e.target.value)}
                  placeholder="arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/v1-stable"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium">
                  ALB Candidate V2 Target Group ARN
                </label>
                <input
                  type="text"
                  value={candidateTargetGroupArn}
                  onChange={(e) => setCandidateTargetGroupArn(e.target.value)}
                  placeholder="arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/v2-canary"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#354D36]/12">
              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManageWorkspace || busy !== null}
                  checked={snapshot.deploymentControl.productionAutomationApproved}
                  onChange={(e) => void handleToggleApproval(e.target.checked)}
                  className="h-4 w-4 accent-[#354D36]"
                />
                <span className="font-medium">
                  Explicitly approve automated ALB target-group weight shifts & emergency rollbacks for this workspace
                </span>
              </label>

              {canManageWorkspace && (
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="rounded-md border border-[#354D36]/30 bg-[#E5E8CE]/80 dark:bg-[#232D24] px-3.5 py-1.5 text-xs font-medium"
                >
                  Save Target ARNs
                </button>
              )}
            </div>
          </form>

          {/* Approval-Gated Weighted Traffic Shift Controls */}
          <div className="pt-4 border-t border-[#354D36]/15 dark:border-[#789575]/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold">
                ALB Listener Rule Weighted Forwarding ({state.traffic.stablePercent}% Stable V1 /{' '}
                {state.traffic.candidatePercent}% Candidate V2)
              </div>
              {snapshot.deploymentControl.lastActionSummary ? (
                <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                  {snapshot.deploymentControl.lastActionSummary} (
                  {snapshot.deploymentControl.lastActionAt
                    ? formatFullDateTime(snapshot.deploymentControl.lastActionAt)
                    : ''}
                  )
                </div>
              ) : (
                <div className="text-xs opacity-70">
                  Select a canary stage weight or trigger an immediate 0% V2 emergency rollback.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[10, 25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={busy !== null || !canEditReleases}
                  onClick={() => void handleShiftTraffic(pct)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-mono font-medium transition-colors ${
                    targetCandidatePercent === pct
                      ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                      : 'border-[#354D36]/25 dark:border-[#789575]/35 hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24]'
                  }`}
                >
                  Shift {pct}% V2
                </button>
              ))}

              <button
                type="button"
                disabled={busy !== null || !canEditReleases}
                onClick={() => void handleShiftTraffic(0)}
                className="inline-flex items-center gap-1 rounded-md border border-[#B94B49]/45 px-3 py-1.5 text-xs font-medium text-[#B94B49] hover:bg-[#B94B49]/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Emergency 100% V1 Rollback</span>
              </button>
            </div>
          </div>

          {!snapshot.credentialsConfigured && (
            <div className="rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/45 dark:bg-[#111612] p-3 text-xs flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5] shrink-0 mt-0.5" />
              <span>
                Local / Sandbox Guarantee: DeployShield runs cleanly without AWS credentials. Traffic shifts above synchronize directly with the workspace release protection engine while logging the exact ALB target-group weight mutations.
              </span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
