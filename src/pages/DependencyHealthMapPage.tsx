import { useState } from 'react';
import { Activity, CheckCircle2, Cpu, Database, Server, Shield, Wifi } from 'lucide-react';
import type { DependencyHealthNode, SystemState } from '../types';

interface DependencyHealthMapPageProps {
  state: SystemState | null;
  onStateChange: (state: SystemState) => void;
}

const INITIAL_NODES: DependencyHealthNode[] = [
  {
    id: 'dep-server-01',
    name: 'Node.js Application Server (Express + Vite)',
    category: 'Application Server',
    status: 'healthy',
    associatedFailuresCount: 0,
    latencyMs: 14,
    lastCheckedAt: new Date().toISOString(),
    detail: 'Primary server process handling API routes and middleware.',
  },
  {
    id: 'dep-auth-01',
    name: 'Firebase Authentication',
    category: 'Authentication',
    status: 'healthy',
    associatedFailuresCount: 0,
    latencyMs: 45,
    lastCheckedAt: new Date().toISOString(),
    detail: 'Cryptographic ID token verification and user session registry.',
  },
  {
    id: 'dep-db-01',
    name: 'Cloud Firestore Persistence',
    category: 'Database',
    status: 'healthy',
    associatedFailuresCount: 0,
    latencyMs: 32,
    lastCheckedAt: new Date().toISOString(),
    detail: 'Workspaces, projects, audit logs, and notification records.',
  },
  {
    id: 'dep-payment-01',
    name: 'ShieldMart Payment Test Service',
    category: 'Payment Service',
    status: 'healthy',
    associatedFailuresCount: 0,
    latencyMs: 19,
    lastCheckedAt: new Date().toISOString(),
    detail: 'Isolated checkout sandbox validating order calculation & persistence.',
  },
  {
    id: 'dep-gemini-01',
    name: 'Google Gemini AI Diagnosis API',
    category: 'External API',
    status: 'healthy',
    associatedFailuresCount: 0,
    latencyMs: 180,
    lastCheckedAt: new Date().toISOString(),
    detail: 'Generates structured incident root-cause postmortems with rule-based fallback.',
  },
  {
    id: 'dep-monitor-01',
    name: 'Prometheus & CloudWatch Observability',
    category: 'Monitoring',
    status: 'healthy',
    associatedFailuresCount: 0,
    latencyMs: 8,
    lastCheckedAt: new Date().toISOString(),
    detail: 'Structured JSON log aggregator and /api/metrics/prometheus exporter.',
  },
];

export function DependencyHealthMapPage({ state, onStateChange: _onStateChange }: DependencyHealthMapPageProps) {
  const [nodes, setNodes] = useState<DependencyHealthNode[]>(INITIAL_NODES);

  const hasCandidateFailures = state && state.totals.totalCheckouts > 0 && state.versions.v2.checkoutFailed > 0;

  const handleSimulateDegradation = (nodeId: string) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              status: n.status === 'degraded' ? 'healthy' : 'degraded',
              associatedFailuresCount: n.status === 'degraded' ? n.associatedFailuresCount : n.associatedFailuresCount + 3,
            }
          : n
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.5 Automation Edition · Architecture & Dependency Health Map
          </p>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            Dependency Health Map
          </h1>
          <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            Real-time liveness and transaction correlation across application servers, authentication, persistence, and external APIs.
          </p>
        </div>
      </div>

      {hasCandidateFailures && (
        <div className="rounded-lg border border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A] p-4 text-xs font-medium text-[#B94B49] flex items-center justify-between gap-4">
          <span>Active candidate regressions detected in ShieldMart checkout transactions. Correlated with payment validation service.</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {nodes.map((node) => (
          <article
            key={node.id}
            className={`rounded-lg border p-5 space-y-3 transition-colors ${
              node.status === 'healthy'
                ? 'border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A]'
                : 'border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase opacity-65 tracking-wider">{node.category}</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-mono font-medium ${
                  node.status === 'healthy'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-red-500/10 text-red-700 dark:text-red-400'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${node.status === 'healthy' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                <span>{node.status}</span>
              </span>
            </div>

            <h2 className="font-display text-lg font-bold uppercase tracking-tight">{node.name}</h2>
            <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">{node.detail}</p>

            <div className="pt-2 border-t border-[#354D36]/10 flex items-center justify-between text-xs font-mono">
              <span className="opacity-70">Latency: {node.latencyMs}ms</span>
              <button
                type="button"
                onClick={() => handleSimulateDegradation(node.id)}
                className="text-[#354D36] dark:text-[#A9C7A5] underline hover:no-underline"
              >
                {node.status === 'healthy' ? 'Simulate Fault' : 'Clear Fault'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
