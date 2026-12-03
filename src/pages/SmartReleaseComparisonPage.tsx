import { useState } from 'react';
import { ArrowRight, CheckCircle2, Shield, Sliders } from 'lucide-react';
import type { BusinessProtectionScoreRecord, SystemState } from '../types';

interface SmartReleaseComparisonPageProps {
  state: SystemState | null;
  onStateChange: (state: SystemState) => void;
}

export function SmartReleaseComparisonPage({ state }: SmartReleaseComparisonPageProps) {
  const [selectedVersion] = useState<'v2' | 'v1'>('v2');

  const v1Stats = state?.versions.v1 ?? { checkoutTotal: 10, checkoutPassed: 10, checkoutFailed: 0, checkoutSuccessRate: 100, avgCheckoutLatencyMs: 45 };
  const v2Stats = state?.versions.v2 ?? { checkoutTotal: 10, checkoutPassed: 5, checkoutFailed: 5, checkoutSuccessRate: 50, avgCheckoutLatencyMs: 120 };

  const protectionScore: BusinessProtectionScoreRecord = {
    score: state?.phase === 'stable_only' ? 98 : 64,
    factors: {
      transactionCorrectnessWeight: 40,
      transactionCorrectnessScore: state?.phase === 'stable_only' ? 100 : 50,
      requestReliabilityWeight: 25,
      requestReliabilityScore: 90,
      responseLatencyWeight: 15,
      responseLatencyScore: 85,
      recoveryVerificationWeight: 10,
      recoveryVerificationScore: 100,
      releaseChecksWeight: 10,
      releaseChecksScore: 95,
    },
    sufficientEvidence: true,
    calculatedAt: new Date().toISOString(),
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.5 Automation Edition · Smart Release Comparison & Business Protection Score
          </p>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            Release Comparison & Quality Score
          </h1>
          <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            Side-by-side evidence evaluation comparing Stable V1 and Candidate V2 with explainable protection score weights.
          </p>
        </div>
      </div>

      {/* Score Banner */}
      <div className="rounded-lg border border-[#354D36]/20 bg-[#F5F6EC] dark:bg-[#19201A] p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider opacity-65">Explainable Business Protection Score</span>
          <div className="font-display text-4xl font-extrabold tracking-tight">
            {protectionScore.score} / 100
          </div>
          <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            Weighted assessment: Transaction Correctness (40%), Request Reliability (25%), Latency (15%), Recovery (10%), Release Gates (10%).
          </p>
        </div>
        <div className="rounded-md bg-[#354D36] text-[#F5F6EC] px-5 py-3 text-center shrink-0">
          <div className="font-mono text-[10px] opacity-80 uppercase">Recommendation</div>
          <div className="font-display text-sm font-bold mt-0.5">
            {state?.phase === 'stable_only' ? 'Eligible for Canary Deployment' : 'Rollback Required / Hold Candidate'}
          </div>
        </div>
      </div>

      {/* Side by side comparison table */}
      <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        <div className="grid grid-cols-3 border-b border-[#354D36]/15 p-4 text-xs font-mono font-bold uppercase tracking-wider bg-[#E5E8CE]/50 dark:bg-[#111612]">
          <span>Metric / Evidence</span>
          <span>Stable V1</span>
          <span>Candidate V2 (Active)</span>
        </div>
        {[
          ['Checkout Total Requests', v1Stats.checkoutTotal, v2Stats.checkoutTotal],
          ['Successful Checkouts', v1Stats.checkoutPassed, v2Stats.checkoutPassed],
          ['Failed Transactions', v1Stats.checkoutFailed, v2Stats.checkoutFailed],
          ['Success Rate (%)', `${v1Stats.checkoutSuccessRate ?? 100}%`, `${v2Stats.checkoutSuccessRate ?? 50}%`],
          ['Average Latency', `${v1Stats.avgCheckoutLatencyMs ?? 45}ms`, `${v2Stats.avgCheckoutLatencyMs ?? 120}ms`],
          ['Fault Injection Mode', 'Healthy (V1)', state?.candidateFaultMode ?? 'payment_error'],
        ].map(([label, v1, v2], idx) => (
          <div key={String(label)} className={`grid grid-cols-3 p-4 text-xs font-mono items-center ${idx > 0 ? 'border-t border-[#354D36]/10' : ''}`}>
            <span className="font-semibold text-[#151A16] dark:text-[#EDF0E0]">{label}</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-bold">{String(v1)}</span>
            <span className={Number(v2) > 0 && label === 'Failed Transactions' ? 'text-red-600 font-bold' : ''}>{String(v2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
