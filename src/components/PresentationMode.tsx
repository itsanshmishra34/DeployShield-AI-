import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { IncidentRecord, SystemState } from '../types';
import { api } from '../lib/api';
import { CloudArchitectureDiagram } from './CloudArchitectureDiagram';
import { LiveCharts } from './LiveCharts';
import { formatPhaseLabel, formatTimestamp } from '../lib/format';

interface PresentationModeProps {
  state: SystemState;
  onStateChange: (nextState: SystemState) => void;
  onClose: () => void;
  onOpenIncident: (incidentId: string) => void;
}

type StageStatus = 'pending' | 'running' | 'passed' | 'alert' | 'failed';

interface DemoStage {
  id: string;
  index: string;
  label: string;
  status: StageStatus;
  summary: string;
  timestamp: string | null;
}

const INITIAL_STAGES: DemoStage[] = [
  {
    id: 'healthy_release',
    index: '01',
    label: 'Healthy Release',
    status: 'pending',
    summary: 'Verify Stable V1 health check and complete a real baseline checkout order.',
    timestamp: null,
  },
  {
    id: 'faulty_candidate',
    index: '02',
    label: 'Faulty Candidate',
    status: 'pending',
    summary: 'Deploy Candidate V2 with payment fault while proving V2 /health still passes 200 OK.',
    timestamp: null,
  },
  {
    id: 'canary_traffic',
    index: '03',
    label: 'Canary Traffic',
    status: 'pending',
    summary: 'Route live traffic: Stable V1 succeeds while Candidate V2 records its first failure.',
    timestamp: null,
  },
  {
    id: 'failed_checkout',
    index: '04',
    label: 'Failed Checkout',
    status: 'pending',
    summary: 'Second consecutive Candidate V2 checkout fails and breaches release policy threshold.',
    timestamp: null,
  },
  {
    id: 'auto_rollback',
    index: '05',
    label: 'Automatic Rollback',
    status: 'pending',
    summary: 'Stable V1 control checkout passes; router automatically restores 100% Stable V1.',
    timestamp: null,
  },
  {
    id: 'verified_recovery',
    index: '06',
    label: 'Verified Recovery',
    status: 'pending',
    summary: 'Verify 3 consecutive passing routed checkouts on Stable V1 before closing recovery.',
    timestamp: null,
  },
  {
    id: 'incident_report',
    index: '07',
    label: 'Incident Report',
    status: 'pending',
    summary: 'Generate evidence-based Gemini diagnosis (or labelled fallback) and downloadable postmortem.',
    timestamp: null,
  },
];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function PresentationMode({
  state,
  onStateChange,
  onClose,
  onOpenIncident,
}: PresentationModeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const unmountedRef = useRef(false);
  const runIdRef = useRef(0);
  const onCloseRef = useRef(onClose);

  const [stages, setStages] = useState<DemoStage[]>(INITIAL_STAGES);
  const [running, setRunning] = useState(false);
  const [demoIncident, setDemoIncident] = useState<IncidentRecord | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Keep latest onClose reference without ever restarting or cancelling an active presentation
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Strict mount/unmount lifecycle cancellation (completely decoupled from props/state)
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // Keyboard & fullscreen event listeners (never sets unmountedRef)
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onCloseRef.current();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Browser iframe may restrict fullscreen API; overlay already occupies 100% viewport.
    }
  };

  const updateStage = (id: string, patch: Partial<DemoStage>) => {
    setStages((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  };

  const runLiveDemo = async () => {
    const currentRunId = ++runIdRef.current;
    const isStale = () => unmountedRef.current || runIdRef.current !== currentRunId;

    setRunning(true);
    setDemoError(null);
    setDemoIncident(null);
    setStages(INITIAL_STAGES);

    let currentStageId = 'healthy_release';

    try {
      // Stage 1: Healthy Release
      currentStageId = 'healthy_release';
      updateStage('healthy_release', { status: 'running' });
      const resetRes = await api.resetSession();
      if (isStale()) return;
      onStateChange(resetRes.state);

      const v1Health = await api.runHealthCheck('v1');
      if (isStale()) return;
      onStateChange(v1Health.state);

      const v1Order = await api.runLabCheckout({
        targetVersion: 'v1',
        customerName: 'Presentation Baseline Buyer',
        customerEmail: 'baseline@shieldmart.example',
      });
      if (isStale()) return;
      onStateChange(v1Order.state);

      const v1HealthStatus = v1Health.metrics[0]?.httpStatus;
      if (v1HealthStatus !== 200 || !v1Order.request.success || !v1Order.order?.verified) {
        throw new Error(
          `Baseline verification failed (V1 health HTTP ${v1HealthStatus ?? 'N/A'}, checkout success=${String(v1Order.request.success)}).`
        );
      }

      updateStage('healthy_release', {
        status: 'passed',
        summary: `Stable V1 /health returned HTTP 200 and checkout verified order ${v1Order.order.id} in ${v1Order.request.latencyMs.toFixed(1)} ms.`,
        timestamp: v1Order.request.timestamp,
      });
      await sleep(500);
      if (isStale()) return;

      // Stage 2: Faulty Candidate
      currentStageId = 'faulty_candidate';
      updateStage('faulty_candidate', { status: 'running' });
      const deployRes = await api.deployCandidate('payment_error');
      if (isStale()) return;
      onStateChange(deployRes.state);

      const v2Health = await api.runHealthCheck('v2');
      if (isStale()) return;
      onStateChange(v2Health.state);

      const v2HealthStatus = v2Health.metrics[0]?.httpStatus;
      if (
        deployRes.state.traffic.candidatePercent <= 0 ||
        deployRes.state.phase !== 'canary_active' ||
        v2HealthStatus !== 200
      ) {
        throw new Error(
          `Candidate deployment check failed (V2 allocation=${deployRes.state.traffic.candidatePercent}%, V2 health HTTP ${v2HealthStatus ?? 'N/A'}).`
        );
      }

      updateStage('faulty_candidate', {
        status: 'passed',
        summary: `Candidate V2 deployed at ${deployRes.state.traffic.candidatePercent}% canary with payment settlement defect — yet V2 /health returned HTTP ${v2HealthStatus} OK.`,
        timestamp: v2Health.metrics[0]?.timestamp ?? new Date().toISOString(),
      });
      await sleep(550);
      if (isStale()) return;

      // Stage 3: Canary Traffic
      currentStageId = 'canary_traffic';
      updateStage('canary_traffic', { status: 'running' });
      const canaryV1 = await api.runLabCheckout({
        targetVersion: 'v1',
        customerName: 'Canary Window V1 Buyer',
        customerEmail: 'v1-canary@shieldmart.example',
      });
      if (isStale()) return;
      onStateChange(canaryV1.state);

      const fail1 = await api.runLabCheckout({
        targetVersion: 'v2',
        customerName: 'Canary Window V2 Buyer 1',
        customerEmail: 'v2-canary1@shieldmart.example',
      });
      if (isStale()) return;
      onStateChange(fail1.state);

      if (!canaryV1.request.success || fail1.request.success) {
        throw new Error(
          `Canary divergence check failed (V1 success=${String(canaryV1.request.success)}, V2 success=${String(fail1.request.success)}).`
        );
      }

      updateStage('canary_traffic', {
        status: 'alert',
        summary: `V1 verified ${canaryV1.request.orderId ?? ''}, while Candidate V2 ${fail1.request.id} failed with HTTP ${fail1.request.httpStatus} (${fail1.request.errorCode}). Failure streak: ${fail1.state.consecutiveCandidateFailures}/${fail1.state.consecutiveFailureThreshold}.`,
        timestamp: fail1.request.timestamp,
      });
      await sleep(600);
      if (isStale()) return;

      // Stage 4: Failed Checkout -> triggers backend auto-rollback
      currentStageId = 'failed_checkout';
      updateStage('failed_checkout', { status: 'running' });
      const fail2 = await api.runLabCheckout({
        targetVersion: 'v2',
        customerName: 'Canary Window V2 Buyer 2',
        customerEmail: 'v2-canary2@shieldmart.example',
      });
      if (isStale()) return;
      onStateChange(fail2.state);

      if (fail2.request.success) {
        throw new Error('Expected second Candidate V2 checkout to fail, but it succeeded.');
      }

      updateStage('failed_checkout', {
        status: 'alert',
        summary: `Candidate V2 ${fail2.request.id} failed consecutively with HTTP ${fail2.request.httpStatus} (${fail2.request.errorCode}), breaching the ${fail2.state.policy.consecutiveFailureThreshold}-failure policy threshold.`,
        timestamp: fail2.request.timestamp,
      });
      await sleep(450);
      if (isStale()) return;

      // Stage 5: Automatic Rollback (strictly verified against backend response)
      currentStageId = 'auto_rollback';
      updateStage('auto_rollback', { status: 'running' });
      await sleep(350);
      if (isStale()) return;

      const incidentId = fail2.triggeredIncidentId;
      if (
        !fail2.autoRollbackTriggered ||
        !incidentId ||
        fail2.state.traffic.stablePercent !== 100 ||
        fail2.state.traffic.candidatePercent !== 0
      ) {
        throw new Error(
          `Automatic rollback was not verified by the backend (autoRollbackTriggered=${String(fail2.autoRollbackTriggered)}, allocation=V1 ${fail2.state.traffic.stablePercent}% / V2 ${fail2.state.traffic.candidatePercent}%).`
        );
      }

      if (fail2.state.policy.requireStableControlPass && !fail2.controlCheckRequest?.success) {
        throw new Error('Stable V1 control verification did not succeed prior to rollback.');
      }

      updateStage('auto_rollback', {
        status: 'passed',
        summary: `Stable V1 control verification (${fail2.controlCheckRequest?.id ?? 'V1 control'}) passed HTTP ${fail2.controlCheckRequest?.httpStatus ?? 201}. Traffic verified at 100% Stable V1 / 0% Candidate V2 (${incidentId}).`,
        timestamp: fail2.controlCheckRequest?.timestamp ?? new Date().toISOString(),
      });
      await sleep(500);
      if (isStale()) return;

      // Stage 6: Verified Recovery (verify actual backend recovery evidence — never fabricate)
      currentStageId = 'verified_recovery';
      updateStage('verified_recovery', { status: 'running' });

      let postRecoveryState = fail2.state;
      let recoveryCompleted = fail2.recoveryCompleted;
      let recoveryExecuted = fail2.recoveryExecuted ?? [];

      if (!recoveryCompleted || postRecoveryState.phase !== 'recovered') {
        const recoveryRes = await api.verifyRecovery();
        if (isStale()) return;
        onStateChange(recoveryRes.state);
        postRecoveryState = recoveryRes.state;
        recoveryCompleted = recoveryRes.recoveryCompleted;
        recoveryExecuted = recoveryRes.executed;
      }

      const verifiedIncident = postRecoveryState.incidents.find((inc) => inc.id === incidentId);
      const hasVerifiedChecks =
        Boolean(verifiedIncident) &&
        verifiedIncident!.status === 'recovered' &&
        Boolean(verifiedIncident!.recoveryVerifiedAt) &&
        verifiedIncident!.recoveryChecks.length >= verifiedIncident!.requiredRecoveryChecks;

      if (!recoveryCompleted || postRecoveryState.phase !== 'recovered' || !hasVerifiedChecks) {
        throw new Error(
          `Recovery verification incomplete (phase=${postRecoveryState.phase}, checks=${verifiedIncident?.recoveryChecks.length ?? 0}/${verifiedIncident?.requiredRecoveryChecks ?? 3}).`
        );
      }

      const verifiedIds = verifiedIncident!.recoveryChecks
        .map((c) => c.orderId ?? c.requestId)
        .join(', ');
      const lastTimestamp =
        recoveryExecuted[recoveryExecuted.length - 1]?.timestamp ??
        verifiedIncident!.recoveryVerifiedAt ??
        new Date().toISOString();

      updateStage('verified_recovery', {
        status: 'passed',
        summary: `Verified recovery across ${verifiedIncident!.recoveryChecks.length}/${verifiedIncident!.requiredRecoveryChecks} consecutive routed Stable V1 checkouts (${verifiedIds}).`,
        timestamp: lastTimestamp,
      });
      await sleep(450);
      if (isStale()) return;

      // Stage 7: Incident Report & Gemini Diagnosis
      currentStageId = 'incident_report';
      updateStage('incident_report', { status: 'running' });
      const diagRes = await api.diagnoseIncident(incidentId);
      if (isStale()) return;
      onStateChange(diagRes.state);

      if (
        !diagRes.incident ||
        !diagRes.diagnosis ||
        diagRes.diagnosis.probableRootCauses.length === 0 ||
        diagRes.diagnosis.supportingEvidence.length === 0
      ) {
        throw new Error('Backend diagnosis response lacked required root cause or supporting evidence.');
      }

      setDemoIncident(diagRes.incident);
      updateStage('incident_report', {
        status: 'passed',
        summary:
          diagRes.diagnosis.source === 'gemini'
            ? `Gemini (${diagRes.diagnosis.model}) completed evidence-based diagnosis for ${incidentId}. Ready to export.`
            : `Labelled rule-based fallback completed evidence-based diagnosis for ${incidentId}. Ready to export.`,
        timestamp: diagRes.diagnosis.generatedAt,
      });
    } catch (err) {
      if (!isStale()) {
        const message = err instanceof Error ? err.message : 'Live demo encountered an error.';
        updateStage(currentStageId, {
          status: 'failed',
          summary: message,
          timestamp: new Date().toISOString(),
        });
        setDemoError(message);
      }
    } finally {
      if (!isStale()) {
        setRunning(false);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#E5E8CE] text-[#151A16] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="DeployShield AI Live Presentation Mode"
    >
      {/* Presentation Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#354D36]/15 bg-[#F5F6EC]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#354D36] text-[#F5F6EC]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold uppercase tracking-tight text-[#151A16] leading-none truncate">
                DEPLOYSHIELD AI · LIVE PRESENTATION
              </div>
              <div className="font-mono text-[11px] text-[#354D36] mt-0.5 truncate">
                {formatPhaseLabel(state.phase)} · V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}%
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void runLiveDemo()}
              disabled={running}
              className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs sm:text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {running ? (
                <RotateCcw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{running ? 'Executing Live Workflow...' : 'Start Live Demo'}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleBrowserFullscreen()}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/50 text-[#151A16] hover:bg-[#E5E8CE]"
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#354D36]/20 bg-[#F5F6EC] px-3 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/70 whitespace-nowrap"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {demoError && (
          <div className="rounded-md border border-[#B94B49]/40 bg-[#F5F6EC] px-4 py-3 text-xs font-medium text-[#B94B49]">
            {demoError}
          </div>
        )}

        {/* 7-Stage Live Backend Workflow Rail */}
        <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-xs font-mono text-[#354D36]">
                Real Backend Execution Sequence
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#151A16] mt-0.5">
                Healthy Release → Auto-Rollback → Incident Report
              </h1>
            </div>
            <div className="font-mono text-xs tabular-nums text-[#151A16]/70">
              {stages.filter((s) => s.status === 'passed' || s.status === 'alert').length}/7 stages verified
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7">
            {stages.map((stage) => {
              const borderClass =
                stage.status === 'running'
                  ? 'border-[#354D36] bg-[#E5E8CE]/80'
                  : stage.status === 'failed'
                    ? 'border-[#B94B49] bg-[#B94B49]/12'
                    : stage.status === 'alert'
                      ? 'border-[#B94B49]/45 bg-[#B94B49]/8'
                      : stage.status === 'passed'
                        ? 'border-[#354D36]/30 bg-[#E5E8CE]/45'
                        : 'border-[#354D36]/12 bg-[#F5F6EC]';

              return (
                <div
                  key={stage.id}
                  className={`rounded-md border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${borderClass}`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="font-semibold text-[#354D36]">{stage.index}</span>
                      {stage.status === 'passed' && (
                        <CheckCircle2 className="h-4 w-4 text-[#354D36]" aria-hidden="true" />
                      )}
                      {stage.status === 'alert' && (
                        <ShieldAlert className="h-4 w-4 text-[#B94B49]" aria-hidden="true" />
                      )}
                      {stage.status === 'failed' && (
                        <XCircle className="h-4 w-4 text-[#B94B49]" aria-hidden="true" />
                      )}
                      {stage.status === 'running' && (
                        <span className="text-[11px] font-semibold text-[#354D36]">Running</span>
                      )}
                    </div>
                    <h2 className="font-display text-base font-bold uppercase tracking-tight text-[#151A16] leading-tight">
                      {stage.label}
                    </h2>
                    <p className="text-[11px] leading-relaxed text-[#151A16]/75">
                      {stage.summary}
                    </p>
                  </div>
                  <div className="font-mono text-[10px] tabular-nums text-[#151A16]/55">
                    {stage.timestamp ? formatTimestamp(stage.timestamp) : 'Waiting'}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live Diagnosis Output when Stage 7 Completes */}
        {demoIncident && demoIncident.diagnosis && (
          <section className="rounded-lg border border-[#354D36]/25 bg-[#F5F6EC] p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[#354D36]/12 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <Sparkles className="h-3.5 w-3.5 text-[#354D36]" aria-hidden="true" />
                  <span className="font-semibold text-[#354D36]">
                    {demoIncident.diagnosis.source === 'gemini'
                      ? `Gemini Diagnosis (${demoIncident.diagnosis.model})`
                      : 'Labelled Rule-Based Fallback Diagnosis'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#151A16]/65">{demoIncident.id}</span>
                </div>
                <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-[#151A16]">
                  Evidence-Based Incident Postmortem
                </h2>
                <p className="text-sm text-[#151A16]/80 max-w-3xl">
                  {demoIncident.diagnosis.summary}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void api.downloadIncidentReport(demoIncident.id, 'md')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Report (.md)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenIncident(demoIncident.id)}
                  className="rounded-md border border-[#354D36]/25 px-3.5 py-2 text-xs font-medium text-[#151A16] hover:bg-[#E5E8CE]/60 whitespace-nowrap"
                >
                  Open in Incident Center
                </button>
              </div>
            </div>

            {demoIncident.diagnosis.fallbackNotice && (
              <div className="rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/50 px-4 py-2.5 text-xs text-[#151A16]/80">
                {demoIncident.diagnosis.fallbackNotice}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold uppercase text-[#151A16]">
                  Probable Root Causes
                </h3>
                <ul className="space-y-1.5 text-[#151A16]/80 list-disc pl-4">
                  {demoIncident.diagnosis.probableRootCauses.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold uppercase text-[#151A16]">
                  Supporting Evidence
                </h3>
                <ul className="space-y-1.5 text-[#151A16]/80 list-disc pl-4 font-mono text-[11px]">
                  {demoIncident.diagnosis.supportingEvidence.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold uppercase text-[#151A16]">
                  Corrective Actions
                </h3>
                <ul className="space-y-1.5 text-[#151A16]/80 list-disc pl-4">
                  {demoIncident.diagnosis.correctiveActions.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold uppercase text-[#151A16]">
                  Prevention Strategies
                </h3>
                <ul className="space-y-1.5 text-[#151A16]/80 list-disc pl-4">
                  {demoIncident.diagnosis.preventionStrategies.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* Live Interactive Topology & Live Charts */}
        <CloudArchitectureDiagram state={state} />
        <LiveCharts state={state} compact />
      </div>
    </div>
  );
}
