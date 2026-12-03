import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, Save, Server, ShieldAlert, Wrench } from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { upsertIntegrationConfig } from '../lib/firestoreService';
import type {
  IntegrationProviderId,
  IntegrationsReport,
  IntegrationState,
} from '../types';

const STATUS_META: Record<
  IntegrationState,
  { label: string; toneClass: string }
> = {
  connected: {
    label: 'Connected',
    toneClass: 'text-[#354D36] dark:text-[#A9C7A5]',
  },
  unverified: {
    label: 'Unverified',
    toneClass: 'text-amber-700 dark:text-amber-400',
  },
  not_configured: {
    label: 'Not Configured',
    toneClass: 'text-[#151A16]/60 dark:text-[#EDF0E0]/60',
  },
  planned: {
    label: 'Planned',
    toneClass: 'text-[#151A16]/45 dark:text-[#EDF0E0]/45',
  },
};

const WORKSPACE_PROVIDERS: {
  id: IntegrationProviderId;
  label: string;
  secretNote: string;
  placeholderEndpoint: string;
}[] = [
  {
    id: 'aws',
    label: 'AWS (ECS Fargate / ALB / ECR)',
    secretNote: 'Configure IAM via GitHub OIDC (AWS_DEPLOY_ROLE_ARN) — no static keys.',
    placeholderEndpoint: 'https://alb.example.aws',
  },
  {
    id: 'github',
    label: 'GitHub Actions & OIDC',
    secretNote: 'OIDC federation configured in repository secrets/variables.',
    placeholderEndpoint: 'org/deployshield-repo',
  },
  {
    id: 'gemini',
    label: 'Gemini AI Diagnosis',
    secretNote: 'GEMINI_API_KEY is stored strictly in server-side environment secrets.',
    placeholderEndpoint: 'gemini-4-hydrogen',
  },
  {
    id: 'docker',
    label: 'Docker Container Runtime',
    secretNote: 'Dockerfile and docker-compose.yml ready for container builds.',
    placeholderEndpoint: 'ghcr.io/org/deployshield',
  },
  {
    id: 'cloudwatch',
    label: 'Amazon CloudWatch Logs',
    secretNote: 'CLOUDWATCH_LOG_GROUP & LOG_FORMAT=json configured on ECS.',
    placeholderEndpoint: '/ecs/deployshield-ai',
  },
  {
    id: 'grafana',
    label: 'Grafana Dashboards',
    secretNote: 'GRAFANA_URL configured on server; API tokens stay server-side.',
    placeholderEndpoint: 'https://grafana.internal.example',
  },
  {
    id: 'prometheus',
    label: 'Prometheus Scrape Target',
    secretNote: 'Live /metrics endpoint active in Express runtime.',
    placeholderEndpoint: '/metrics',
  },
  {
    id: 'dynamodb',
    label: 'Amazon DynamoDB',
    secretNote: 'PERSISTENCE_BACKEND=dynamodb & DYNAMODB_TABLE_NAME configured on AWS.',
    placeholderEndpoint: 'deployshield-prod-state',
  },
];

export function IntegrationStatusPage() {
  const { activeWorkspaceId, integrationConfigs, canManageWorkspace, pushToast } =
    useAuthWorkspace();
  const [report, setReport] = useState<IntegrationsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifyingGemini, setVerifyingGemini] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedProvider, setSelectedProvider] = useState<IntegrationProviderId>('aws');
  const [enabled, setEnabled] = useState(false);
  const [region, setRegion] = useState('us-east-1');
  const [endpoint, setEndpoint] = useState('');
  const [repository, setRepository] = useState('');
  const [notes, setNotes] = useState('');
  const [savingCfg, setSavingCfg] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await api.getIntegrations();
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load integration status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const existing = integrationConfigs.find((c) => c.provider === selectedProvider);
    setEnabled(existing?.enabled ?? false);
    setRegion(existing?.region ?? 'us-east-1');
    setEndpoint(existing?.endpoint ?? '');
    setRepository(existing?.repository ?? '');
    setNotes(existing?.notes ?? '');
  }, [selectedProvider, integrationConfigs]);

  const handleVerifyGemini = async () => {
    setVerifyingGemini(true);
    try {
      const res = await api.verifyGeminiIntegration();
      pushToast({
        title: res.ok ? 'Gemini verified live' : 'Gemini verification failed',
        description: res.message,
        variant: res.ok ? 'success' : 'warning',
      });
    } catch (err) {
      pushToast({
        title: 'Verification failed',
        description: err instanceof Error ? err.message : 'Admin or Owner role required.',
        variant: 'error',
      });
    } finally {
      setVerifyingGemini(false);
    }
  };

  const handleSaveProviderConfig = async () => {
    if (!activeWorkspaceId) return;
    setSavingCfg(true);
    try {
      await upsertIntegrationConfig({
        workspaceId: activeWorkspaceId,
        provider: selectedProvider,
        enabled,
        region,
        endpoint,
        repository,
        notes,
      });
      pushToast({
        title: `${selectedProvider.toUpperCase()} configuration saved`,
        description: 'Non-secret workspace metadata persisted; secrets remain strictly server-side.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Save denied',
        description: err instanceof Error ? err.message : 'Admin or Owner role required.',
        variant: 'error',
      });
    } finally {
      setSavingCfg(false);
    }
  };

  const currentProviderMeta =
    WORKSPACE_PROVIDERS.find((p) => p.id === selectedProvider) ?? WORKSPACE_PROVIDERS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Honest Runtime Verification · Server-Side Secrets Only
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Integration Center
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {canManageWorkspace && (
            <button
              type="button"
              disabled={verifyingGemini}
              onClick={() => void handleVerifyGemini()}
              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              {verifyingGemini ? 'Probing Gemini...' : 'Verify Gemini Live'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3 py-2 text-xs font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-[#B94B49]/40 bg-[#B94B49]/10 p-4 text-xs text-[#B94B49]">
          {error}
        </div>
      )}

      {report && (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Connected', report.counts.connected, 'text-[#354D36] dark:text-[#A9C7A5]'],
              ['Unverified', report.counts.unverified, 'text-amber-700 dark:text-amber-400'],
              ['Not Configured', report.counts.not_configured, 'opacity-75'],
              ['Planned', report.counts.planned, 'opacity-55'],
            ].map(([label, count, cls]) => (
              <div
                key={label as string}
                className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4"
              >
                <dt className="text-xs opacity-65">{label as string}</dt>
                <dd className={`mt-1 font-mono text-2xl font-bold tabular-nums ${cls as string}`}>
                  {count as number}
                </dd>
              </div>
            ))}
          </dl>

          {/* Live Runtime Integrations Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.items.map((item) => {
              const meta = STATUS_META[item.status];
              return (
                <article
                  key={item.id}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2 text-xs font-mono">
                    <span className="opacity-65">{item.category}</span>
                    <span className={`font-semibold inline-flex items-center gap-1 ${meta.toneClass}`}>
                      {item.status === 'connected' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : item.status === 'unverified' ? (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                      {meta.label}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold uppercase tracking-tight">
                    {item.name}
                  </h2>
                  <p className="text-xs opacity-80 leading-relaxed">{item.summary}</p>
                  <p className="text-[11px] font-mono opacity-70 pt-2 border-t border-[#354D36]/10 dark:border-[#789575]/15">
                    {item.evidence}
                  </p>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Workspace Non-Secret Integration Settings Editor */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" />
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
              Workspace Integration Configuration
            </h2>
          </div>
          <span className="text-xs font-mono opacity-65">
            Secrets stay strictly on server
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {WORKSPACE_PROVIDERS.map((p) => {
            const saved = integrationConfigs.find((c) => c.provider === p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProvider(p.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-mono transition-colors ${
                  selectedProvider === p.id
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : 'border-[#354D36]/20 dark:border-[#789575]/30 hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24]'
                }`}
              >
                {p.id.toUpperCase()}
                {saved?.enabled ? ' ✓' : ''}
              </button>
            );
          })}
        </div>

        <div className="space-y-4 pt-2 border-t border-[#354D36]/12 dark:border-[#789575]/20">
          <div className="flex items-start gap-2 text-xs opacity-80">
            <Server className="h-4 w-4 shrink-0 mt-0.5 text-[#354D36] dark:text-[#A9C7A5]" />
            <div>
              <div className="font-semibold text-sm">{currentProviderMeta.label}</div>
              <div>{currentProviderMeta.secretNote}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Region / Cluster</label>
              <input
                type="text"
                disabled={!canManageWorkspace}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="us-east-1"
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono disabled:opacity-60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Endpoint / Resource Identifier</label>
              <input
                type="text"
                disabled={!canManageWorkspace}
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder={currentProviderMeta.placeholderEndpoint}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono disabled:opacity-60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Repository / Namespace</label>
              <input
                type="text"
                disabled={!canManageWorkspace}
                value={repository}
                onChange={(e) => setRepository(e.target.value)}
                placeholder="org/service-repo"
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageWorkspace}
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#354D36]"
              />
              <span>Mark this provider configured for workspace workflows (verification remains live-checked)</span>
            </label>

            {canManageWorkspace && (
              <button
                type="button"
                disabled={savingCfg}
                onClick={() => void handleSaveProviderConfig()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingCfg ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
