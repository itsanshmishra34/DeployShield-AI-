import { useMemo, useState } from 'react';
import type { RequestMetricRecord, SystemState } from '../types';
import { formatSourceLabel, formatTimestamp } from '../lib/format';

interface LiveChartsProps {
  state: SystemState;
  compact?: boolean;
}

export function LiveCharts({ state, compact = false }: LiveChartsProps) {
  const [hoveredReq, setHoveredReq] = useState<RequestMetricRecord | null>(null);

  // Chronological slice of up to 36 real recorded requests
  const chronological = useMemo(() => {
    return [...state.recentRequests].slice(0, 36).reverse();
  }, [state.recentRequests]);

  const maxLatency = useMemo(() => {
    if (chronological.length === 0) return 10;
    const peak = Math.max(...chronological.map((r) => r.latencyMs));
    return Math.max(2, Math.ceil(peak * 1.25));
  }, [chronological]);

  const v1Total = state.versions.v1.checkoutTotal + state.versions.v1.healthTotal;
  const v2Total = state.versions.v2.checkoutTotal + state.versions.v2.healthTotal;
  const totalExecuted = v1Total + v2Total;

  const v1ExecShare = totalExecuted > 0 ? Math.round((v1Total / totalExecuted) * 100) : 0;
  const v2ExecShare = totalExecuted > 0 ? 100 - v1ExecShare : 0;

  const inspected = hoveredReq ?? chronological[chronological.length - 1] ?? null;

  return (
    <div className={`grid grid-cols-1 gap-4 ${compact ? 'lg:grid-cols-12' : 'lg:grid-cols-12'}`}>
      {/* Live Request & Latency Timeline Chart */}
      <section className="lg:col-span-7 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
              Live Request Latency & Outcomes
            </h2>
            <p className="text-xs text-[#151A16]/65 mt-0.5">
              Measured execution latency (ms) across the latest {chronological.length} real server requests.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-[#151A16]/75">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#354D36]" aria-hidden="true" />
              V1 Pass
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#789575]" aria-hidden="true" />
              V2 Pass
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#B94B49]" aria-hidden="true" />
              Failed
            </span>
          </div>
        </div>

        {chronological.length === 0 ? (
          <div className="h-44 rounded-md border border-dashed border-[#354D36]/20 bg-[#E5E8CE]/35 flex flex-col items-center justify-center text-center px-4">
            <div className="text-sm font-medium text-[#151A16]">
              Waiting for live request telemetry
            </div>
            <p className="text-xs text-[#151A16]/65 mt-1 max-w-sm">
              Charts render exclusively from real backend executions. Run a checkout test, health probe, or live demo to plot live latency.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="w-full overflow-x-auto rounded-md border border-[#354D36]/12 bg-[#E5E8CE]/35 p-3">
              <svg
                viewBox="0 0 560 170"
                className="w-full min-w-[360px] h-44"
                role="img"
                aria-label="Live request latency bar chart"
              >
                {/* Horizontal reference lines */}
                {[0, 0.5, 1].map((ratio) => {
                  const y = 142 - ratio * 116;
                  const val = (ratio * maxLatency).toFixed(1);
                  return (
                    <g key={ratio}>
                      <line
                        x1="44"
                        y1={y}
                        x2="548"
                        y2={y}
                        stroke="#354D36"
                        strokeOpacity="0.12"
                        strokeDasharray="3 3"
                      />
                      <text
                        x="38"
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#151A16"
                        fillOpacity="0.6"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Axis unit label */}
                <text
                  x="6"
                  y="14"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#151A16"
                  fillOpacity="0.55"
                >
                  ms
                </text>

                {/* Request bars */}
                {chronological.map((req, idx) => {
                  const slotWidth = 500 / Math.max(chronological.length, 8);
                  const barW = Math.max(6, Math.min(20, slotWidth - 4));
                  const x = 48 + idx * slotWidth + (slotWidth - barW) / 2;
                  const barH = Math.max(6, (req.latencyMs / maxLatency) * 116);
                  const y = 142 - barH;
                  const fill = !req.success
                    ? '#B94B49'
                    : req.version === 'v1'
                      ? '#354D36'
                      : '#789575';
                  const isActive = inspected?.id === req.id;

                  return (
                    <g
                      key={req.id}
                      onMouseEnter={() => setHoveredReq(req)}
                      onClick={() => setHoveredReq(req)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={barH}
                        rx="2"
                        fill={fill}
                        fillOpacity={isActive ? 1 : 0.82}
                        stroke={isActive ? '#151A16' : 'none'}
                        strokeWidth={isActive ? 1.5 : 0}
                      />
                      {!req.success && (
                        <circle cx={x + barW / 2} cy={Math.max(16, y - 6)} r="2.5" fill="#B94B49" />
                      )}
                    </g>
                  );
                })}

                {/* Baseline */}
                <line x1="44" y1="142" x2="548" y2="142" stroke="#354D36" strokeOpacity="0.3" />
                <text
                  x="48"
                  y="160"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#151A16"
                  fillOpacity="0.6"
                >
                  {formatTimestamp(chronological[0]?.timestamp ?? null)}
                </text>
                <text
                  x="544"
                  y="160"
                  textAnchor="end"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#151A16"
                  fillOpacity="0.6"
                >
                  {formatTimestamp(chronological[chronological.length - 1]?.timestamp ?? null)}
                </text>
              </svg>
            </div>

            {inspected && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#151A16]/80 pt-1">
                <span>
                  {inspected.id} · {inspected.version.toUpperCase()} {inspected.endpoint} · {formatSourceLabel(inspected.source)}
                </span>
                <span className={inspected.success ? 'text-[#354D36] font-semibold' : 'text-[#B94B49] font-semibold'}>
                  HTTP {inspected.httpStatus} · {inspected.latencyMs.toFixed(1)} ms
                  {inspected.orderId ? ` · ${inspected.orderId}` : inspected.errorCode ? ` · ${inspected.errorCode}` : ''}
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Stable vs Candidate Traffic & Pass-Rate Visualization */}
      <section className="lg:col-span-5 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 flex flex-col justify-between gap-5">
        <div>
          <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
            Stable vs. Candidate Traffic
          </h2>
          <p className="text-xs text-[#151A16]/65 mt-0.5">
            Configured routing weight compared against actual executed traffic and checkout pass rates.
          </p>
        </div>

        <div className="space-y-4">
          {/* Configured split */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#151A16]">Configured Router Split</span>
              <span className="font-mono tabular-nums text-[#151A16]/75">
                V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-sm bg-[#E5E8CE] flex">
              <div
                className="h-full bg-[#354D36] transition-all duration-200"
                style={{ width: `${state.traffic.stablePercent}%` }}
              />
              <div
                className="h-full bg-[#789575] transition-all duration-200"
                style={{ width: `${state.traffic.candidatePercent}%` }}
              />
            </div>
          </div>

          {/* Observed traffic split */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#151A16]">Observed Executed Requests</span>
              <span className="font-mono tabular-nums text-[#151A16]/75">
                {totalExecuted === 0 ? 'No requests yet' : `V1 ${v1Total} (${v1ExecShare}%) / V2 ${v2Total} (${v2ExecShare}%)`}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-sm bg-[#E5E8CE] flex">
              {totalExecuted > 0 && (
                <>
                  <div
                    className="h-full bg-[#354D36] transition-all duration-200"
                    style={{ width: `${v1ExecShare}%` }}
                  />
                  <div
                    className="h-full bg-[#789575] transition-all duration-200"
                    style={{ width: `${v2ExecShare}%` }}
                  />
                </>
              )}
            </div>
          </div>

          {/* Checkout reliability bars */}
          <div className="pt-3 border-t border-[#354D36]/12 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#151A16]/80">Stable V1 Checkout Reliability</span>
                <span className="font-mono font-semibold tabular-nums text-[#354D36]">
                  {state.versions.v1.checkoutSuccessRate !== null
                    ? `${state.versions.v1.checkoutSuccessRate}% (${state.versions.v1.checkoutPassed}/${state.versions.v1.checkoutTotal})`
                    : 'Untested'}
                </span>
              </div>
              <div className="h-2 w-full rounded-sm bg-[#E5E8CE] overflow-hidden">
                <div
                  className="h-full bg-[#354D36] transition-all duration-200"
                  style={{ width: `${state.versions.v1.checkoutSuccessRate ?? 0}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#151A16]/80">Candidate V2 Checkout Reliability</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    state.versions.v2.checkoutFailed > 0 ? 'text-[#B94B49]' : 'text-[#354D36]'
                  }`}
                >
                  {state.versions.v2.checkoutSuccessRate !== null
                    ? `${state.versions.v2.checkoutSuccessRate}% (${state.versions.v2.checkoutPassed}/${state.versions.v2.checkoutTotal})`
                    : 'Untested'}
                </span>
              </div>
              <div className="h-2 w-full rounded-sm bg-[#E5E8CE] overflow-hidden flex">
                {state.versions.v2.checkoutTotal > 0 && (
                  <>
                    <div
                      className="h-full bg-[#789575] transition-all duration-200"
                      style={{ width: `${state.versions.v2.checkoutSuccessRate ?? 0}%` }}
                    />
                    <div
                      className="h-full bg-[#B94B49] transition-all duration-200"
                      style={{ width: `${100 - (state.versions.v2.checkoutSuccessRate ?? 0)}%` }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#354D36]/12 flex items-center justify-between text-xs font-mono tabular-nums text-[#151A16]/70">
          <span>V1 Health: {state.versions.v1.healthPassed}/{state.versions.v1.healthTotal}</span>
          <span>V2 Health: {state.versions.v2.healthPassed}/{state.versions.v2.healthTotal}</span>
        </div>
      </section>
    </div>
  );
}
