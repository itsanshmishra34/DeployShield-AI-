import { useState } from 'react';
import type { SystemState } from '../types';
import { formatFaultModeLabel, formatPhaseLabel } from '../lib/format';

type NodeId = 'ingress' | 'router' | 'v1' | 'v2' | 'guard' | 'diagnosis';

interface CloudArchitectureDiagramProps {
  state: SystemState;
  compact?: boolean;
}

export function CloudArchitectureDiagram({
  state,
  compact = false,
}: CloudArchitectureDiagramProps) {
  const [selectedNode, setSelectedNode] = useState<NodeId>('router');

  const v2HasFailures = state.versions.v2.checkoutFailed > 0;
  const isRolledBack =
    state.phase === 'verifying_recovery' || state.phase === 'recovered';
  const canaryActive = state.traffic.candidatePercent > 0;

  const nodeDetails: Record<
    NodeId,
    { title: string; subtitle: string; metrics: { label: string; value: string }[]; note: string }
  > = {
    ingress: {
      title: 'ShieldMart Edge & Transaction Lab',
      subtitle: 'Customer checkouts & synthetic probes',
      metrics: [
        { label: 'Total Requests', value: String(state.totals.totalRequests) },
        { label: 'Checkouts Executed', value: String(state.totals.totalCheckouts) },
        { label: 'Health Probes', value: String(state.totals.totalHealthChecks) },
      ],
      note: 'All real ShieldMart orders and Transaction Lab probes enter through the single Node.js application gateway.',
    },
    router: {
      title: 'DeployShield Traffic Router',
      subtitle: 'Weighted canary splitter',
      metrics: [
        { label: 'Engine Phase', value: formatPhaseLabel(state.phase) },
        { label: 'Stable V1 Share', value: `${state.traffic.stablePercent}%` },
        { label: 'Candidate V2 Share', value: `${state.traffic.candidatePercent}%` },
      ],
      note: `Starts candidate deployments at ${state.policy.initialCanaryPercent}% traffic and instantly reverts to 100% Stable V1 when rollback triggers.`,
    },
    v1: {
      title: 'Stable V1 (shieldmart-checkout-v1)',
      subtitle: 'Authoritative production baseline',
      metrics: [
        {
          label: 'Health Probe',
          value:
            state.versions.v1.healthTotal === 0
              ? 'Untested'
              : `${state.versions.v1.healthPassed}/${state.versions.v1.healthTotal} OK`,
        },
        {
          label: 'Checkout Pass Rate',
          value:
            state.versions.v1.checkoutSuccessRate !== null
              ? `${state.versions.v1.checkoutSuccessRate}%`
              : '—',
        },
        {
          label: 'Avg Latency',
          value:
            state.versions.v1.avgCheckoutLatencyMs !== null
              ? `${state.versions.v1.avgCheckoutLatencyMs} ms`
              : '—',
        },
      ],
      note: 'Executes full pricing, tax calculation, order creation, and integrity verification. Used as the live control check before rollback.',
    },
    v2: {
      title: 'Candidate V2 (shieldmart-checkout-v2)',
      subtitle: formatFaultModeLabel(state.candidateFaultMode),
      metrics: [
        {
          label: 'Health Probe',
          value:
            state.versions.v2.healthTotal === 0
              ? 'Untested'
              : `${state.versions.v2.healthPassed}/${state.versions.v2.healthTotal} OK`,
        },
        {
          label: 'Checkout Pass / Fail',
          value: `${state.versions.v2.checkoutPassed} / ${state.versions.v2.checkoutFailed}`,
        },
        {
          label: 'Failure Streak',
          value: `${state.consecutiveCandidateFailures}/${state.consecutiveFailureThreshold}`,
        },
      ],
      note: 'Health endpoint always returns HTTP 200 OK while checkout reflects the active release behavior, demonstrating transaction-level blind spots.',
    },
    guard: {
      title: 'Transaction Guard & Recovery Verifier',
      subtitle: 'Policy-enforced rollback controller',
      metrics: [
        {
          label: 'Auto-Rollback',
          value: state.policy.autoRollbackEnabled ? 'Enabled' : 'Paused',
        },
        {
          label: 'Failure Threshold',
          value: `${state.policy.consecutiveFailureThreshold} consecutive`,
        },
        {
          label: 'Recovery Progress',
          value: `${state.recoverySuccessCount}/${state.recoveryRequiredCount} V1 checks`,
        },
      ],
      note: 'Detects broken checkout transactions even when health checks pass, verifies Stable V1 control health, and requires consecutive passing V1 checkouts before closing recovery.',
    },
    diagnosis: {
      title: 'Incident Ledger & Gemini Diagnosis',
      subtitle: state.geminiConfigured
        ? 'Gemini server-side analysis active'
        : 'Rule-based fallback active (no server key)',
      metrics: [
        { label: 'Incidents Logged', value: String(state.incidents.length) },
        {
          label: 'Diagnosed Incidents',
          value: String(state.incidents.filter((i) => i.diagnosis !== null).length),
        },
        { label: 'Verified Orders', value: String(state.totals.totalVerifiedOrders) },
      ],
      note: 'Correlates failing Candidate V2 request IDs, Stable V1 control checks, and recovery timestamps into structured engineering postmortems and downloadable reports.',
    },
  };

  const detail = nodeDetails[selectedNode];

  const getNodeStyle = (id: NodeId, danger = false) => {
    const selected = selectedNode === id;
    if (danger) {
      return {
        fill: selected ? '#B94B49' : '#F5F6EC',
        stroke: '#B94B49',
        text: selected ? '#F5F6EC' : '#151A16',
        sub: selected ? '#F5F6EC' : '#B94B49',
      };
    }
    return {
      fill: selected ? '#354D36' : '#F5F6EC',
      stroke: selected ? '#354D36' : '#789575',
      text: selected ? '#F5F6EC' : '#151A16',
      sub: selected ? '#E5E8CE' : '#354D36',
    };
  };

  const ingressStyle = getNodeStyle('ingress');
  const routerStyle = getNodeStyle('router');
  const v1Style = getNodeStyle('v1');
  const v2Style = getNodeStyle('v2', v2HasFailures || state.consecutiveCandidateFailures > 0);
  const guardStyle = getNodeStyle('guard', state.phase === 'verifying_recovery');
  const diagStyle = getNodeStyle('diagnosis');

  return (
    <div className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-b border-[#354D36]/12">
        <div>
          <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
            Live Cloud Protection Topology
          </h2>
          <p className="text-xs text-[#151A16]/65 mt-0.5">
            Click any architecture node to inspect live server-recorded metrics and active routing paths.
          </p>
        </div>
        <div className="font-mono text-xs tabular-nums text-[#354D36]">
          V1 {state.traffic.stablePercent}% · V2 {state.traffic.candidatePercent}% · {formatPhaseLabel(state.phase)}
        </div>
      </div>

      <div className={`p-4 sm:p-6 ${compact ? 'space-y-4' : 'grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch'}`}>
        {/* Interactive SVG Topology Canvas */}
        <div className={compact ? '' : 'xl:col-span-8'}>
          <div className="w-full overflow-x-auto rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/45 p-3">
            <svg
              viewBox="0 0 860 320"
              className="w-full min-w-[640px] h-auto select-none"
              role="img"
              aria-label="Interactive DeployShield cloud architecture diagram"
            >
              {/* Subtle architectural grid */}
              <defs>
                <pattern id="ds-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#354D36" strokeOpacity="0.06" strokeWidth="1" />
                </pattern>
                <marker id="arrow-forest" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#354D36" />
                </marker>
                <marker id="arrow-sage" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#789575" />
                </marker>
                <marker id="arrow-danger" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#B94B49" />
                </marker>
              </defs>
              <rect x="0" y="0" width="860" height="320" fill="url(#ds-grid)" rx="4" />

              {/* Connections */}
              {/* Ingress -> Router */}
              <line
                x1="158"
                y1="160"
                x2="212"
                y2="160"
                stroke="#354D36"
                strokeWidth="2.5"
                markerEnd="url(#arrow-forest)"
              />

              {/* Router -> Stable V1 */}
              <path
                d="M 358 140 C 392 140, 392 84, 424 84"
                fill="none"
                stroke="#354D36"
                strokeWidth={state.traffic.stablePercent >= 90 ? 3.5 : 2.5}
                markerEnd="url(#arrow-forest)"
              />
              <text x="380" y="96" fontSize="11" fontFamily="JetBrains Mono, monospace" fill="#354D36" fontWeight="600">
                {state.traffic.stablePercent}%
              </text>

              {/* Router -> Candidate V2 */}
              <path
                d="M 358 180 C 392 180, 392 236, 424 236"
                fill="none"
                stroke={v2HasFailures ? '#B94B49' : '#789575'}
                strokeWidth={canaryActive ? 2.5 : 1.5}
                strokeDasharray={canaryActive ? undefined : '5 4'}
                markerEnd={v2HasFailures ? 'url(#arrow-danger)' : 'url(#arrow-sage)'}
              />
              <text
                x="380"
                y="232"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
                fill={v2HasFailures ? '#B94B49' : '#354D36'}
                fontWeight="600"
              >
                {state.traffic.candidatePercent}%
              </text>

              {/* Stable V1 -> Guard */}
              <path
                d="M 594 84 C 626 84, 626 128, 656 128"
                fill="none"
                stroke="#354D36"
                strokeWidth="2"
                markerEnd="url(#arrow-forest)"
              />

              {/* Candidate V2 -> Guard */}
              <path
                d="M 594 236 C 626 236, 626 172, 656 172"
                fill="none"
                stroke={v2HasFailures ? '#B94B49' : '#789575'}
                strokeWidth="2"
                markerEnd={v2HasFailures ? 'url(#arrow-danger)' : 'url(#arrow-sage)'}
              />

              {/* Guard -> Diagnosis */}
              <line
                x1="744"
                y1="196"
                x2="744"
                y2="232"
                stroke="#354D36"
                strokeWidth="2"
                markerEnd="url(#arrow-forest)"
              />

              {/* Rollback feedback loop: Guard -> Router */}
              <path
                d="M 744 104 L 744 26 L 286 26 L 286 112"
                fill="none"
                stroke={isRolledBack ? '#B94B49' : '#789575'}
                strokeWidth={isRolledBack ? 2.5 : 1.5}
                strokeDasharray="6 4"
                markerEnd={isRolledBack ? 'url(#arrow-danger)' : 'url(#arrow-sage)'}
              />
              <text
                x="456"
                y="19"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
                fill={isRolledBack ? '#B94B49' : '#354D36'}
                fontWeight="600"
              >
                {isRolledBack
                  ? 'AUTO-ROLLBACK FEEDBACK ACTIVE (100% V1)'
                  : `AUTO-ROLLBACK LOOP (${state.policy.consecutiveFailureThreshold} V2 FAILURES -> 100% V1)`}
              </text>

              {/* Node 1: Ingress */}
              <g
                onClick={() => setSelectedNode('ingress')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNode('ingress')}
              >
                <rect
                  x="16"
                  y="116"
                  width="142"
                  height="88"
                  rx="6"
                  fill={ingressStyle.fill}
                  stroke={ingressStyle.stroke}
                  strokeWidth="2"
                />
                <text x="28" y="142" fontSize="13" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fill={ingressStyle.text}>
                  SHIELDMART EDGE
                </text>
                <text x="28" y="160" fontSize="10.5" fontFamily="Space Grotesk, sans-serif" fill={ingressStyle.sub}>
                  Shoppers & Lab
                </text>
                <text x="28" y="186" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={ingressStyle.text}>
                  {state.totals.totalRequests} reqs
                </text>
              </g>

              {/* Node 2: Router */}
              <g
                onClick={() => setSelectedNode('router')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNode('router')}
              >
                <rect
                  x="216"
                  y="116"
                  width="142"
                  height="88"
                  rx="6"
                  fill={routerStyle.fill}
                  stroke={routerStyle.stroke}
                  strokeWidth="2"
                />
                <text x="228" y="142" fontSize="13" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fill={routerStyle.text}>
                  TRAFFIC ROUTER
                </text>
                <text x="228" y="160" fontSize="10.5" fontFamily="Space Grotesk, sans-serif" fill={routerStyle.sub}>
                  Weighted Splitter
                </text>
                <text x="228" y="186" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={routerStyle.text}>
                  V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}%
                </text>
              </g>

              {/* Node 3: Stable V1 */}
              <g
                onClick={() => setSelectedNode('v1')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNode('v1')}
              >
                <rect
                  x="428"
                  y="44"
                  width="166"
                  height="82"
                  rx="6"
                  fill={v1Style.fill}
                  stroke={v1Style.stroke}
                  strokeWidth="2"
                />
                <text x="440" y="69" fontSize="13.5" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fill={v1Style.text}>
                  STABLE V1 RUNTIME
                </text>
                <text x="440" y="86" fontSize="10.5" fontFamily="Space Grotesk, sans-serif" fill={v1Style.sub}>
                  Health OK · Checkout OK
                </text>
                <text x="440" y="110" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={v1Style.text}>
                  {state.versions.v1.checkoutPassed} pass · {state.versions.v1.checkoutFailed} fail
                </text>
              </g>

              {/* Node 4: Candidate V2 */}
              <g
                onClick={() => setSelectedNode('v2')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNode('v2')}
              >
                <rect
                  x="428"
                  y="194"
                  width="166"
                  height="82"
                  rx="6"
                  fill={v2Style.fill}
                  stroke={v2Style.stroke}
                  strokeWidth="2"
                />
                <text x="440" y="219" fontSize="13.5" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fill={v2Style.text}>
                  CANDIDATE V2 RUNTIME
                </text>
                <text x="440" y="236" fontSize="10.5" fontFamily="Space Grotesk, sans-serif" fill={v2Style.sub}>
                  {state.candidateFaultMode === 'healthy' ? 'Health OK · Checkout OK' : 'Health 200 · Checkout Risk'}
                </text>
                <text x="440" y="260" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={v2Style.text}>
                  {state.versions.v2.checkoutPassed} pass · {state.versions.v2.checkoutFailed} fail
                </text>
              </g>

              {/* Node 5: Transaction Guard */}
              <g
                onClick={() => setSelectedNode('guard')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNode('guard')}
              >
                <rect
                  x="660"
                  y="104"
                  width="182"
                  height="92"
                  rx="6"
                  fill={guardStyle.fill}
                  stroke={guardStyle.stroke}
                  strokeWidth="2"
                />
                <text x="672" y="130" fontSize="13" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fill={guardStyle.text}>
                  TRANSACTION GUARD
                </text>
                <text x="672" y="148" fontSize="10.5" fontFamily="Space Grotesk, sans-serif" fill={guardStyle.sub}>
                  Order & Recovery Verifier
                </text>
                <text x="672" y="176" fontSize="11" fontFamily="JetBrains Mono, monospace" fill={guardStyle.text}>
                  Recovery: {state.recoverySuccessCount}/{state.recoveryRequiredCount}
                </text>
              </g>

              {/* Node 6: Gemini Diagnosis */}
              <g
                onClick={() => setSelectedNode('diagnosis')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedNode('diagnosis')}
              >
                <rect
                  x="660"
                  y="236"
                  width="182"
                  height="68"
                  rx="6"
                  fill={diagStyle.fill}
                  stroke={diagStyle.stroke}
                  strokeWidth="2"
                />
                <text x="672" y="261" fontSize="13" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fill={diagStyle.text}>
                  GEMINI DIAGNOSIS
                </text>
                <text x="672" y="280" fontSize="10.5" fontFamily="JetBrains Mono, monospace" fill={diagStyle.sub}>
                  {state.incidents.length} incident{state.incidents.length === 1 ? '' : 's'}
                </text>
              </g>
            </svg>
          </div>
        </div>

        {/* Selected Node Live Inspector */}
        <div
          className={`${
            compact ? '' : 'xl:col-span-4'
          } rounded-md border border-[#354D36]/15 bg-[#E5E8CE]/35 p-5 flex flex-col justify-between gap-4`}
        >
          <div className="space-y-3">
            <div>
              <div className="text-xs font-mono text-[#354D36]">
                Selected Node Inspector
              </div>
              <h3 className="font-display text-xl font-bold text-[#151A16] mt-0.5 leading-tight">
                {detail.title}
              </h3>
              <p className="text-xs text-[#151A16]/70 mt-0.5">{detail.subtitle}</p>
            </div>

            <dl className="divide-y divide-[#354D36]/12 border-y border-[#354D36]/12 text-xs">
              {detail.metrics.map((m) => (
                <div key={m.label} className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-[#151A16]/65">{m.label}</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#151A16]">
                    {m.value}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="text-xs leading-relaxed text-[#151A16]/75">{detail.note}</p>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#354D36]/12">
            {(
              [
                ['ingress', 'Edge'],
                ['router', 'Router'],
                ['v1', 'Stable V1'],
                ['v2', 'Candidate V2'],
                ['guard', 'Guard'],
                ['diagnosis', 'Diagnosis'],
              ] as [NodeId, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedNode(id)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  selectedNode === id
                    ? 'bg-[#354D36] text-[#F5F6EC]'
                    : 'bg-[#F5F6EC] text-[#151A16]/75 hover:text-[#151A16]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
