import { apiUrl, getAuthHeaders } from '../lib/api';
import { useState } from 'react';
import { CheckCircle2, Play, Plus, Trash2, Send, Sliders } from 'lucide-react';
import type { ApiAssertionRule, ApiTestCase, HttpMethod, SystemState } from '../types';

interface ApiTestingStudioPageProps {
  state: SystemState | null;
  onStateChange: (state: SystemState) => void;
}

const INITIAL_TEST_CASES: ApiTestCase[] = [
  {
    id: 'test-health-01',
    name: 'GET /api/health Liveness Probe',
    method: 'GET',
    endpointPath: '/api/health',
    headers: { 'Content-Type': 'application/json' },
    bodyJson: '',
    expectedStatus: 200,
    maxLatencyMs: 250,
    assertions: [
      { id: 'a1', fieldPath: 'ok', operator: 'equals', expectedValue: true },
      { id: 'a2', fieldPath: 'service', operator: 'equals', expectedValue: 'deployshield-ai' },
    ],
  },
  {
    id: 'test-checkout-v1',
    name: 'POST /api/checkout (v1) Business Transaction Test',
    method: 'POST',
    endpointPath: '/api/checkout',
    headers: { 'Content-Type': 'application/json' },
    bodyJson: JSON.stringify({ targetVersion: 'v1', items: [{ productId: 'prod-kettle-01', quantity: 1 }] }, null, 2),
    expectedStatus: 200,
    maxLatencyMs: 500,
    assertions: [
      { id: 'b1', fieldPath: 'order.verified', operator: 'equals', expectedValue: true },
      { id: 'b2', fieldPath: 'order.servedByVersion', operator: 'equals', expectedValue: 'v1' },
    ],
  },
  {
    id: 'test-checkout-v2',
    name: 'POST /api/checkout (v2) Candidate Regression Check',
    method: 'POST',
    endpointPath: '/api/checkout',
    headers: { 'Content-Type': 'application/json' },
    bodyJson: JSON.stringify({ targetVersion: 'v2', items: [{ productId: 'prod-kettle-01', quantity: 1 }] }, null, 2),
    expectedStatus: 200,
    maxLatencyMs: 500,
    assertions: [
      { id: 'c1', fieldPath: 'order.verified', operator: 'equals', expectedValue: true },
    ],
  },
];

function validateRules(value:unknown): value is ApiAssertionRule[] {
  return Array.isArray(value) && value.length <= 32 && value.every(rule =>
    rule && typeof rule.id === 'string' && typeof rule.fieldPath === 'string' &&
    ['equals','contains','exists','gt','lt'].includes(rule.operator) &&
    ['boolean','number','string'].includes(typeof rule.expectedValue));
}

function validDefinition(value:unknown): value is ApiTestCase {
  if (!value || typeof value !== 'object') return false;
  const test=value as Partial<ApiTestCase>;
  return typeof test.id === 'string' && typeof test.name === 'string' && typeof test.endpointPath === 'string' &&
    ['GET','POST','PUT','PATCH','DELETE'].includes(test.method ?? '') && typeof test.bodyJson === 'string' &&
    Number.isInteger(test.expectedStatus) && Number.isFinite(test.maxLatencyMs) && validateRules(test.assertions) &&
    !!test.headers && typeof test.headers==='object' && Object.entries(test.headers).every(([k,v])=>
      ['content-type','accept'].includes(k.toLowerCase()) && typeof v==='string');
}

export function ApiTestingStudioPage({ state: _state, onStateChange: _onStateChange }: ApiTestingStudioPageProps) {
  const [testCases, setTestCases] = useState<ApiTestCase[]>(INITIAL_TEST_CASES);
  const [selectedTestId, setSelectedTestId] = useState<string>(INITIAL_TEST_CASES[0].id);
  const [activeTab, setActiveTab] = useState<'request' | 'assertions' | 'results' | 'collections'>('request');
  const [editError,setEditError] = useState('');
  const [executing, setExecuting] = useState(false);

  const activeTest = testCases.find((t) => t.id === selectedTestId) ?? testCases[0];

  const handleUpdateActiveTest = (updates: Partial<ApiTestCase>) => {
    setTestCases((prev) =>
      prev.map((t) => (t.id === activeTest.id ? { ...t, ...updates } : t))
    );
  };

  function saveSuite() {
    const definitions=testCases.map(({lastResult,...definition})=>definition);
    const url=URL.createObjectURL(new Blob([JSON.stringify(definitions,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='shieldmart-tests.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function loadSuite(file?:File) {
    if (!file) return;
    try {
      if(file.size>131072) throw new Error('Suite exceeds 128 KiB.');
      const cases:unknown=JSON.parse(await file.text());
      if(!Array.isArray(cases) || !cases.length || cases.length>32 || !cases.every(validDefinition) || new Set(cases.map(t=>t.id)).size!==cases.length)
        throw new Error('Invalid test suite. Use an exported collection with unique IDs.');
      setTestCases(cases.map(({lastResult,...t})=>t));setSelectedTestId(cases[0].id);setEditError('');
    } catch(e) {setEditError(e instanceof Error?e.message:'Cannot read suite.');}
  }
  const runCase = async (test: ApiTestCase) => {
    const start = performance.now();
    let result: NonNullable<ApiTestCase['lastResult']>;
    try {
      if (!['/api/health', '/api/v1/health', '/api/v2/health', '/api/checkout'].includes(test.endpointPath)) {
        throw new Error('Choose a ShieldMart checkout or health endpoint.');
      }
      const response = await fetch(apiUrl(test.endpointPath), {
        method: test.method, signal: AbortSignal.timeout(5000),
        headers: await getAuthHeaders(test.headers),
        redirect: 'error',
        body: test.method !== 'GET' && test.bodyJson ? test.bodyJson : undefined,
      });
      const responsePreview = await response.text();
      const latencyMs = Math.round(performance.now() - start);
      let json: unknown;
      try { json = JSON.parse(responsePreview); } catch { json = undefined; }
      const passes = test.assertions.every(rule => {
        let field: unknown = json;
        for (const key of rule.fieldPath.split('.')) {
          if (typeof field !== 'object' || field === null || !Object.hasOwn(field, key)) return false;
          field = (field as Record<string, unknown>)[key];
        }
        switch (rule.operator) {
          case 'exists': return field !== undefined && field !== null;
          case 'equals': return field === rule.expectedValue;
          case 'contains': return typeof field === 'string' && field.includes(String(rule.expectedValue));
          case 'gt': return typeof field === 'number' && field > Number(rule.expectedValue);
          case 'lt': return typeof field === 'number' && field < Number(rule.expectedValue);
        }
      });
      result = { success: passes && response.status === test.expectedStatus && latencyMs <= test.maxLatencyMs,
        status: response.status, latencyMs, executedAt: new Date().toISOString(), responsePreview };
    } catch (error) {
      result = { success: false, status: 0, latencyMs: Math.round(performance.now() - start),
        executedAt: new Date().toISOString(), responsePreview: error instanceof Error ? error.message : 'Request failed.' };
    }
    setTestCases(previous => previous.map(item => item.id === test.id ? { ...item, lastResult: result } : item));
  };

  const runCases = async (cases: ApiTestCase[]) => {
    setExecuting(true);
    setActiveTab('results');
    try {
      for (const item of cases) {
        setSelectedTestId(item.id);
        await runCase(item);
      }
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.5 Automation Edition · API Testing Studio
          </p>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            API Testing Studio & Suite Execution
          </h1>
          <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            Configure authorized endpoints, HTTP assertions, latency budgets, and execute automated regression test collections.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void runCases(testCases)}
            disabled={executing || !!editError}
            className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-4 py-2 text-xs font-medium hover:bg-[#E5E8CE] dark:hover:bg-[#232D24]"
          >
            <Play className="h-4 w-4" />
            <span>Run Suite ({testCases.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void runCases([activeTest])}
            disabled={executing || !!editError}
            className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
          >
            <Send className="h-4 w-4" />
            <span>{executing ? 'Sending...' : 'Send Request'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4"><button className="underline" onClick={saveSuite}>Save suite JSON</button>
        <label>Load suite <input type="file" accept=".json" onChange={e=>void loadSuite(e.target.files?.[0])} /></label></div>
      {editError && <p role="alert">{editError}</p>}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Test collection sidebar */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-bold uppercase tracking-wider opacity-70">
              Test Collection ({testCases.length})
            </span>
            <button
              type="button"
              onClick={() => {
                const newTest: ApiTestCase = {
                  id: `test-${Date.now()}`,
                  name: 'New Custom Endpoint Test',
                  method: 'GET',
                  endpointPath: '/api/health',
                  headers: { 'Content-Type': 'application/json' },
                  bodyJson: '',
                  expectedStatus: 200,
                  maxLatencyMs: 300,
                  assertions: [],
                };
                setTestCases([...testCases, newTest]);
                setSelectedTestId(newTest.id);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#354D36] dark:text-[#A9C7A5]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Test</span>
            </button>
          </div>

          <div className="space-y-2">
            {testCases.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTestId(t.id)}
                className={`w-full text-left rounded-lg border p-3.5 transition-colors ${
                  selectedTestId === t.id
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : 'border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] hover:bg-[#E5E8CE]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold uppercase">{t.method}</span>
                  {t.lastResult && (
                    <span
                      className={`h-2 w-2 rounded-full ${
                        t.lastResult.success ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                  )}
                </div>
                <div className="font-display text-sm font-bold truncate mt-1">{t.name}</div>
                <div className="font-mono text-[11px] opacity-75 truncate">{t.endpointPath}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Test configuration & inspector */}
        <div className="lg:col-span-8 space-y-5">
          <div className="flex border-b border-[#354D36]/15 dark:border-[#789575]/20">
            {[
              ['request', 'Endpoint & Payload'],
              ['assertions', 'Assertions & Budgets'],
              ['results', 'Response Inspector'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as 'request' | 'assertions' | 'results' | 'collections')}
                className={`px-5 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === id
                    ? 'border-[#354D36] text-[#354D36] dark:text-[#A9C7A5] font-semibold'
                    : 'border-transparent opacity-75 hover:opacity-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'request' && (
            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium" htmlFor="t-name">Test Case Name</label>
                <input
                  id="t-name"
                  type="text"
                  value={activeTest.name}
                  onChange={(e) => handleUpdateActiveTest({ name: e.target.value })}
                  className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-4 space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="t-method">HTTP Method</label>
                  <select
                    id="t-method"
                    value={activeTest.method}
                    onChange={(e) => handleUpdateActiveTest({ method: e.target.value as HttpMethod })}
                    className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                  >
                    {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-8 space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="t-path">Authorized Endpoint Path / URL</label>
                  <input
                    id="t-path"
                    type="text"
                    value={activeTest.endpointPath}
                    onChange={(e) => handleUpdateActiveTest({ endpointPath: e.target.value })}
                    className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <label className="block">Accept header<input className="block w-full rounded border p-2" value={activeTest.headers.Accept ?? ''} placeholder="application/json" onChange={e=>handleUpdateActiveTest({headers:{...activeTest.headers,Accept:e.target.value}})} /></label>
              {activeTest.method !== 'GET' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="t-body">JSON Request Body</label>
                  <textarea
                    id="t-body"
                    rows={6}
                    value={activeTest.bodyJson}
                    onChange={(e) => handleUpdateActiveTest({ bodyJson: e.target.value })}
                    className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] p-3 text-xs font-mono"
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === 'assertions' && (
            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
              <label className="block">Value assertions (JSON)
                <textarea key={activeTest.id + JSON.stringify(activeTest.assertions)} className="block w-full rounded border p-2 font-mono" rows={6} defaultValue={JSON.stringify(activeTest.assertions,null,2)}
                  onBlur={e=>{try{const rules:unknown=JSON.parse(e.target.value);if(!validateRules(rules))throw new Error('Each rule needs id, fieldPath, operator and expectedValue.');handleUpdateActiveTest({assertions:rules});setEditError('');}catch(err){setEditError(err instanceof Error?err.message:'Invalid assertions.');}}} /></label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="t-status">Expected HTTP Status</label>
                  <input
                    id="t-status"
                    type="number"
                    value={activeTest.expectedStatus}
                    onChange={(e) => handleUpdateActiveTest({ expectedStatus: Number(e.target.value) })}
                    className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="t-latency">Max Latency Budget (ms)</label>
                  <input
                    id="t-latency"
                    type="number"
                    value={activeTest.maxLatencyMs}
                    onChange={(e) => handleUpdateActiveTest({ maxLatencyMs: Number(e.target.value) })}
                    className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'results' && (
            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
              {activeTest.lastResult ? (
                <>
                  <div className="flex items-center justify-between border-b border-[#354D36]/10 pb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-3 w-3 rounded-full ${
                          activeTest.lastResult.success ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                      />
                      <span className="font-display font-bold">
                        {activeTest.lastResult.success ? 'Assertion Checks Passed' : 'Assertion Failed'}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-mono">
                      <span>Status: {activeTest.lastResult.status}</span>
                      <span>Latency: {activeTest.lastResult.latencyMs}ms</span>
                    </div>
                  </div>
                  <pre className="rounded bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto max-h-96">
                    {activeTest.lastResult.responsePreview}
                  </pre>
                </>
              ) : (
                <div className="text-center py-12 text-xs opacity-60">
                  Click "Send Request" to execute the API test and inspect actual response output.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
