import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { recordAuditLog } from '../lib/firestoreService';
import type {
  AssertionOperator,
  CustomTransactionJourney,
  HttpMethod,
  SystemState,
  TransactionAssertion,
  TransactionJourneyExecutionResult,
  TransactionStepDefinition,
  TransactionTemplateId,
} from '../types';

interface TransactionBuilderPageProps {
  state: SystemState;
  onStateChange: (next: SystemState) => void;
}

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const OPERATORS: { id: AssertionOperator; label: string }[] = [
  { id: 'exists', label: 'exists (not null)' },
  { id: 'equals', label: 'equals (==)' },
  { id: 'not_equals', label: 'not_equals (!=)' },
  { id: 'contains', label: 'contains substring' },
  { id: 'gt', label: 'greater than (>)' },
  { id: 'gte', label: 'greater or equal (>=)' },
  { id: 'lt', label: 'less than (<)' },
  { id: 'lte', label: 'less or equal (<=)' },
];

export function TransactionBuilderPage({
  state,
  onStateChange,
}: TransactionBuilderPageProps) {
  const { activeWorkspaceId, activeProjectId, canEditReleases, pushToast } =
    useAuthWorkspace();

  const [journeys, setJourneys] = useState<CustomTransactionJourney[]>(
    state.customJourneys ?? []
  );
  const [templates, setTemplates] = useState<
    Omit<CustomTransactionJourney, 'id' | 'updatedAt'>[]
  >([]);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string>(
    state.customJourneys?.[0]?.id ?? ''
  );

  // Active editor draft
  const [draftId, setDraftId] = useState<string>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] =
    useState<TransactionTemplateId>('ecommerce_checkout');
  const [targetMode, setTargetMode] = useState<
    'internal_shieldmart' | 'external_authorized'
  >('internal_shieldmart');
  const [stableBaseUrl, setStableBaseUrl] = useState('');
  const [candidateBaseUrl, setCandidateBaseUrl] = useState('');
  const [isolatedTestEnvironmentApproved, setIsolatedTestEnvironmentApproved] =
    useState(false);
  const [steps, setSteps] = useState<TransactionStepDefinition[]>([]);

  const [targetVersion, setTargetVersion] = useState<'auto' | 'v1' | 'v2'>('auto');
  const [busy, setBusy] = useState<string | null>(null);
  const [lastExecution, setLastExecution] =
    useState<TransactionJourneyExecutionResult | null>(
      state.lastJourneyResults?.[0] ?? null
    );
  const [ssrfCheckMessage, setSsrfCheckMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const loadJourneyIntoDraft = useCallback((j: CustomTransactionJourney) => {
    setDraftId(j.id);
    setName(j.name);
    setDescription(j.description);
    setTemplateId(j.templateId);
    setTargetMode(j.targetMode);
    setStableBaseUrl(j.stableBaseUrl ?? '');
    setCandidateBaseUrl(j.candidateBaseUrl ?? '');
    setIsolatedTestEnvironmentApproved(Boolean(j.isolatedTestEnvironmentApproved));
    setSteps(structuredClone(j.steps));
    setSsrfCheckMessage(null);
  }, []);

  useEffect(() => {
    void api
      .getTransactionJourneys()
      .then((res) => {
        setJourneys(res.journeys);
        setTemplates(res.templates);
        if (res.journeys.length > 0 && !draftId) {
          setSelectedJourneyId(res.journeys[0].id);
          loadJourneyIntoDraft(res.journeys[0]);
        }
      })
      .catch(() => undefined);
  }, [activeWorkspaceId, activeProjectId, draftId, loadJourneyIntoDraft]);

  const handleLoadTemplate = (
    tpl: Omit<CustomTransactionJourney, 'id' | 'updatedAt'>
  ) => {
    setDraftId('');
    setName(tpl.name);
    setDescription(tpl.description);
    setTemplateId(tpl.templateId);
    setTargetMode(tpl.targetMode);
    setStableBaseUrl('');
    setCandidateBaseUrl('');
    setIsolatedTestEnvironmentApproved(Boolean(tpl.isolatedTestEnvironmentApproved));
    setSteps(structuredClone(tpl.steps));
    setSsrfCheckMessage(null);
    pushToast({
      title: 'Template loaded into editor',
      description: `${tpl.name} (${tpl.steps.length} sequential steps)`,
      variant: 'info',
    });
  };

  const handleValidateUrls = async () => {
    if (targetMode === 'internal_shieldmart') {
      setSsrfCheckMessage({
        ok: true,
        text: 'Internal ShieldMart mode uses in-memory routing and requires no external network access.',
      });
      return;
    }
    setBusy('validate-url');
    try {
      for (const u of [stableBaseUrl, candidateBaseUrl]) {
        if (!u.trim()) {
          setSsrfCheckMessage({
            ok: false,
            text: 'Both Stable V1 and Candidate V2 base HTTPS URLs are required for external mode.',
          });
          return;
        }
        const check = await api.validateTargetUrl(u.trim());
        if (!check.allowed) {
          setSsrfCheckMessage({
            ok: false,
            text: `Blocked by SSRF Guard: ${check.reason ?? u}`,
          });
          return;
        }
      }
      setSsrfCheckMessage({
        ok: true,
        text: 'Both HTTPS endpoints passed SSRF, loopback, RFC1918, and metadata IP validation.',
      });
    } catch (err) {
      setSsrfCheckMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'URL validation failed.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveJourney = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEditReleases) return;
    setBusy('save');
    try {
      const res = await api.saveTransactionJourney({
        id: draftId || '',
        name,
        description,
        templateId,
        targetMode,
        stableBaseUrl: targetMode === 'external_authorized' ? stableBaseUrl : undefined,
        candidateBaseUrl:
          targetMode === 'external_authorized' ? candidateBaseUrl : undefined,
        isolatedTestEnvironmentApproved,
        steps,
      });
      setJourneys(res.state.customJourneys);
      setSelectedJourneyId(res.journey.id);
      loadJourneyIntoDraft(res.journey);
      onStateChange(res.state);
      pushToast({
        title: 'Business transaction journey saved',
        description: `${res.journey.name} (${res.journey.steps.length} steps)`,
        variant: 'success',
      });
      if (activeWorkspaceId) {
        await recordAuditLog({
          workspaceId: activeWorkspaceId,
          projectId: activeProjectId ?? undefined,
          action: 'transaction_journey_saved',
          resourceId: res.journey.id,
          summary: `Saved custom business transaction journey "${res.journey.name}" (${res.journey.steps.length} steps).`,
        }).catch(() => undefined);
      }
    } catch (err) {
      pushToast({
        title: 'Unable to save journey',
        description: err instanceof Error ? err.message : 'Save failed.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleExecuteJourney = async (journeyIdToRun?: string) => {
    const id = journeyIdToRun || selectedJourneyId || draftId;
    if (!id) {
      pushToast({
        title: 'Save journey first',
        description: 'Save your changes before executing the sequential journey.',
        variant: 'warning',
      });
      return;
    }
    setBusy('execute');
    try {
      const res = await api.executeTransactionJourney({
        journeyId: id,
        targetVersion,
      });
      setLastExecution(res.execution);
      onStateChange(res.state);
      pushToast({
        title: res.execution.passed
          ? `Journey Passed on ${res.execution.version.toUpperCase()}`
          : `Journey Failed on ${res.execution.version.toUpperCase()}`,
        description:
          res.execution.failureReason ??
          `All ${(res.execution.stepResults ?? res.execution.steps).length} steps passed in ${res.execution.totalLatencyMs} ms.`,
        variant: res.execution.passed ? 'success' : 'error',
      });
    } catch (err) {
      pushToast({
        title: 'Execution failed',
        description: err instanceof Error ? err.message : 'Unable to execute journey.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteJourney = async (id: string) => {
    if (!canEditReleases || journeys.length <= 1) return;
    setBusy('delete');
    try {
      const res = await api.deleteTransactionJourney(id);
      const state = res.state;
      if (!state) return;
      setJourneys(state.customJourneys);
      onStateChange(state);
      if (state.customJourneys.length > 0) {
        setSelectedJourneyId(state.customJourneys[0].id);
        loadJourneyIntoDraft(state.customJourneys[0]);
      }
      pushToast({ title: 'Journey deleted', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Unable to delete journey',
        description: err instanceof Error ? err.message : 'Delete failed.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}`,
        name: `Step ${prev.length + 1}: Business Verification`,
        method: 'POST',
        path: '/api/v1/checkout',
        headers: { 'Content-Type': 'application/json' },
        bodyJson: '{"items":[{"productId":"prod-kettle-01","quantity":1}]}',
        expectedStatus: 200,
        maxLatencyMs: 900,
        assertions: [
          {
            id: `assert-${Date.now()}`,
            fieldPath: 'ok',
            operator: 'equals',
            expectedValue: 'true',
            critical: true,
          },
        ],
      },
    ]);
  };

  const updateStep = (
    idx: number,
    patch: Partial<TransactionStepDefinition>
  ) => {
    setSteps((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const removeStep = (idx: number) => {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const addAssertion = (stepIdx: number) => {
    const newAssertion: TransactionAssertion = {
      id: `assert-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      fieldPath: 'order.total',
      operator: 'gt',
      expectedValue: '0',
      critical: true,
    };
    setSteps((prev) =>
      prev.map((s, i) =>
        i === stepIdx ? { ...s, assertions: [...s.assertions, newAssertion] } : s
      )
    );
  };

  const updateAssertion = (
    stepIdx: number,
    assertIdx: number,
    patch: Partial<TransactionAssertion>
  ) => {
    setSteps((prev) =>
      prev.map((s, i) =>
        i === stepIdx
          ? {
              ...s,
              assertions: s.assertions.map((a, ai) =>
                ai === assertIdx ? { ...a, ...patch } : a
              ),
            }
          : s
      )
    );
  };

  const removeAssertion = (stepIdx: number, assertIdx: number) => {
    setSteps((prev) =>
      prev.map((s, i) =>
        i === stepIdx
          ? {
              ...s,
              assertions: s.assertions.filter((_, ai) => ai !== assertIdx),
            }
          : s
      )
    );
  };

  const hasDeleteMethod = steps.some((s) => s.method === 'DELETE');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Sequential Customer Journey Verification · SSRF Protected
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Custom Business Transaction Builder
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1 max-w-2xl">
            Build multi-step HTTP customer journeys with critical and non-critical JSON field assertions, status checks, and latency budgets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={targetVersion}
            onChange={(e) => setTargetVersion(e.target.value as 'auto' | 'v1' | 'v2')}
            aria-label="Target execution version"
            className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3 py-2 text-xs font-mono"
          >
            <option value="auto">Route: Weighted Router (Auto)</option>
            <option value="v1">Route: Force Stable V1</option>
            <option value="v2">Route: Force Candidate V2</option>
          </select>

          <button
            type="button"
            disabled={busy !== null || !canEditReleases}
            onClick={() => void handleExecuteJourney()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{busy === 'execute' ? 'Executing Journey...' : 'Execute Journey Now'}</span>
          </button>
        </div>
      </div>

      {/* 6 Reusable Business Journey Templates */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold uppercase">
              Reusable Business Transaction Templates (6)
            </h2>
            <p className="text-xs opacity-70">
              Load a pre-configured multi-step customer journey template into the builder below.
            </p>
          </div>
          <Layers className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {templates.map((tpl) => (
            <button
              key={tpl.templateId}
              type="button"
              onClick={() => handleLoadTemplate(tpl)}
              className="rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 bg-white/70 dark:bg-[#111612] p-3 text-left hover:border-[#354D36] transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">{tpl.name}</span>
                <span className="font-mono text-[10px] text-[#354D36] dark:text-[#A9C7A5]">
                  {tpl.steps.length} steps
                </span>
              </div>
              <p className="text-[11px] opacity-75 mt-1 line-clamp-2">{tpl.description}</p>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Project Journeys Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold uppercase">
                Saved Journeys ({journeys.length})
              </h3>
              {canEditReleases && templates[0] && (
                <button
                  type="button"
                  onClick={() => handleLoadTemplate(templates[0])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {journeys.map((j) => {
                const active = j.id === selectedJourneyId;
                return (
                  <div
                    key={j.id}
                    className={`rounded-md border p-3 transition-colors ${
                      active
                        ? 'border-[#354D36] bg-[#E5E8CE]/80 dark:bg-[#232D24]'
                        : 'border-[#354D36]/15 dark:border-[#789575]/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedJourneyId(j.id);
                          loadJourneyIntoDraft(j);
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="font-mono text-[10px] opacity-65">
                          {j.templateId} · {j.steps.length} step(s)
                        </div>
                        <div className="text-xs font-semibold truncate mt-0.5">{j.name}</div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleExecuteJourney(j.id)}
                          disabled={busy !== null}
                          title="Run this journey"
                          className="inline-flex h-7 w-7 items-center justify-center rounded bg-[#354D36] text-[#F5F6EC] hover:bg-[#2a3e2b]"
                        >
                          <Play className="h-3 w-3" />
                        </button>
                        {journeys.length > 1 && canEditReleases && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteJourney(j.id)}
                            title="Delete journey"
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#B94B49]/35 text-[#B94B49]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Latest Step-by-Step Execution Telemetry */}
          {lastExecution && (
            <div className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold">
                  Last Execution · {lastExecution.version.toUpperCase()}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${
                    lastExecution.passed
                      ? 'text-[#354D36] dark:text-[#A9C7A5]'
                      : 'text-[#B94B49]'
                  }`}
                >
                  {lastExecution.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  <span>{lastExecution.passed ? 'PASSED' : 'FAILED'}</span>
                </span>
              </div>

              <div className="text-xs opacity-80">
                {lastExecution.journeyName} · Total Latency:{' '}
                <span className="font-mono">{lastExecution.totalLatencyMs} ms</span>
              </div>

              {lastExecution.failureReason && (
                <div className="rounded border border-[#B94B49]/40 bg-[#B94B49]/10 p-2.5 text-xs text-[#B94B49] dark:text-[#F09A98]">
                  {lastExecution.failureReason}
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-[#354D36]/12">
                {(lastExecution.stepResults ?? lastExecution.steps).map((sr, i) => (
                  <div
                    key={`${sr.stepId}-${i}`}
                    className="rounded border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-2.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold">
                        #{i + 1} {sr.method} · HTTP {sr.httpStatus}
                      </span>
                      <span
                        className={
                          sr.passed
                            ? 'text-[#354D36] dark:text-[#A9C7A5]'
                            : 'text-[#B94B49]'
                        }
                      >
                        {sr.latencyMs} ms · {sr.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-80">{sr.stepName}</div>
                    {(sr.assertionResults ?? sr.assertions).map((ar) => (
                      <div
                        key={ar.assertionId}
                        className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-[#354D36]/10"
                      >
                        <span>
                          {ar.fieldPath} {ar.operator} {ar.expectedValue ?? ''}
                          {ar.critical ? ' [CRITICAL]' : ' [WARN]'}
                        </span>
                        <span
                          className={
                            ar.passed
                              ? 'text-[#354D36] dark:text-[#A9C7A5]'
                              : 'text-[#B94B49]'
                          }
                        >
                          actual={String(ar.actualValue ?? '')}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Journey Step Editor Form */}
        <form
          onSubmit={handleSaveJourney}
          className="lg:col-span-8 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#354D36]/12 dark:border-[#789575]/20">
            <div>
              <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                {draftId ? `Editing ${draftId}` : 'Unsaved Template Draft'}
              </div>
              <h2 className="font-display text-2xl font-bold uppercase">
                Journey Configuration & Steps
              </h2>
            </div>

            {canEditReleases && (
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{busy === 'save' ? 'Saving...' : 'Save Transaction Journey'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Journey Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Target Execution Mode</label>
              <select
                value={targetMode}
                onChange={(e) =>
                  setTargetMode(
                    e.target.value as 'internal_shieldmart' | 'external_authorized'
                  )
                }
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs"
              >
                <option value="internal_shieldmart">
                  Internal ShieldMart Harness (In-Memory V1/V2)
                </option>
                <option value="external_authorized">
                  Authorized External HTTPS Service (SSRF Protected)
                </option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs"
            />
          </div>

          {targetMode === 'external_authorized' && (
            <div className="rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 bg-white/50 dark:bg-[#111612] p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium">
                    Authorized Stable V1 Base URL (HTTPS)
                  </label>
                  <input
                    type="url"
                    required
                    value={stableBaseUrl}
                    onChange={(e) => setStableBaseUrl(e.target.value)}
                    placeholder="https://api-v1.example.com"
                    className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium">
                    Authorized Candidate V2 Base URL (HTTPS)
                  </label>
                  <input
                    type="url"
                    required
                    value={candidateBaseUrl}
                    onChange={(e) => setCandidateBaseUrl(e.target.value)}
                    placeholder="https://api-v2.example.com"
                    className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleValidateUrls()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#354D36]/30 bg-[#E5E8CE]/70 dark:bg-[#232D24] px-3 py-1.5 text-xs font-medium"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Validate Endpoints Against SSRF Guard</span>
                </button>
                {ssrfCheckMessage && (
                  <span
                    className={`text-xs font-mono ${
                      ssrfCheckMessage.ok
                        ? 'text-[#354D36] dark:text-[#A9C7A5]'
                        : 'text-[#B94B49]'
                    }`}
                  >
                    {ssrfCheckMessage.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {hasDeleteMethod && (
            <label className="flex items-start gap-2.5 rounded-md border border-amber-600/40 bg-amber-500/10 p-3 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={isolatedTestEnvironmentApproved}
                onChange={(e) => setIsolatedTestEnvironmentApproved(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#354D36]"
              />
              <span>
                <span className="font-semibold block">
                  Approve DELETE method for Isolated Test Environment
                </span>
                <span className="opacity-80">
                  One or more steps use HTTP DELETE. DeployShield blocks destructive DELETE probes unless you explicitly confirm this journey targets an isolated test environment.
                </span>
              </span>
            </label>
          )}

          {/* Sequential Steps List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold uppercase">
                Sequential HTTP Steps ({steps.length})
              </h3>
              <button
                type="button"
                onClick={addStep}
                className="inline-flex items-center gap-1 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-3 py-1.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Step</span>
              </button>
            </div>

            {steps.map((step, sIdx) => (
              <div
                key={step.id}
                className="rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 bg-white/60 dark:bg-[#111612] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                    Step #{sIdx + 1}
                  </span>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeStep(sIdx)}
                      className="text-xs text-[#B94B49] hover:underline"
                    >
                      Remove Step
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5 space-y-1">
                    <label className="block text-[11px] font-medium">Step Name</label>
                    <input
                      type="text"
                      value={step.name}
                      onChange={(e) => updateStep(sIdx, { name: e.target.value })}
                      className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-medium">Method</label>
                    <select
                      value={step.method}
                      onChange={(e) =>
                        updateStep(sIdx, { method: e.target.value as HttpMethod })
                      }
                      className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2 py-1.5 text-xs font-mono"
                    >
                      {HTTP_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5 space-y-1">
                    <label className="block text-[11px] font-medium">Endpoint Path</label>
                    <input
                      type="text"
                      value={step.pathOrUrl}
                      onChange={(e) => updateStep(sIdx, { pathOrUrl: e.target.value })}
                      className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium">
                      Expected HTTP Status Code
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={599}
                      value={step.expectedStatus}
                      onChange={(e) =>
                        updateStep(sIdx, { expectedStatus: Number(e.target.value) })
                      }
                      className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium">
                      Max Step Latency Budget (ms)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={10000}
                      step={50}
                      value={step.maxLatencyMs}
                      onChange={(e) =>
                        updateStep(sIdx, { maxLatencyMs: Number(e.target.value) })
                      }
                      className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>

                {step.method !== 'GET' && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium">
                      JSON Request Payload
                    </label>
                    <textarea
                      rows={2}
                      value={step.bodyJson ?? ''}
                      onChange={(e) => updateStep(sIdx, { bodyJson: e.target.value })}
                      className="w-full rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                )}

                {/* Field Assertions */}
                <div className="pt-2 border-t border-[#354D36]/12 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-semibold">
                      Response Field Assertions ({step.assertions.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => addAssertion(sIdx)}
                      className="text-[11px] font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline"
                    >
                      + Add Assertion
                    </button>
                  </div>

                  {step.assertions.map((a, aIdx) => (
                    <div
                      key={a.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs"
                    >
                      <input
                        type="text"
                        value={a.fieldPath}
                        onChange={(e) =>
                          updateAssertion(sIdx, aIdx, { fieldPath: e.target.value })
                        }
                        placeholder="order.total"
                        className="sm:col-span-3 rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2 py-1 text-xs font-mono"
                      />
                      <select
                        value={a.operator}
                        onChange={(e) =>
                          updateAssertion(sIdx, aIdx, {
                            operator: e.target.value as AssertionOperator,
                          })
                        }
                        className="sm:col-span-3 rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2 py-1 text-xs font-mono"
                      >
                        {OPERATORS.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        disabled={a.operator === 'exists'}
                        value={String(a.expectedValue ?? '')}
                        onChange={(e) =>
                          updateAssertion(sIdx, aIdx, {
                            expectedValue: e.target.value,
                          })
                        }
                        placeholder={a.operator === 'exists' ? '(any non-null)' : 'expected'}
                        className="sm:col-span-3 rounded border border-[#354D36]/25 bg-white dark:bg-[#19201A] px-2 py-1 text-xs font-mono disabled:opacity-40"
                      />
                      <label className="sm:col-span-2 flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={a.critical}
                          onChange={(e) =>
                            updateAssertion(sIdx, aIdx, { critical: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-[#354D36]"
                        />
                        <span>Critical</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeAssertion(sIdx, aIdx)}
                        className="sm:col-span-1 text-right text-[#B94B49] text-[11px] hover:underline"
                      >
                        Del
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}
