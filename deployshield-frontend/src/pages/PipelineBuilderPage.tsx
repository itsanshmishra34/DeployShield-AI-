import { useState } from 'react';
import { Download, GitBranch, Play, Plus, RefreshCw, Save, Trash2, CheckCircle2 } from 'lucide-react';
import type { PipelineConfig, PipelineStageConfig, PipelineStageId, SystemState } from '../types';

interface PipelineBuilderPageProps {
  state: SystemState | null;
  onStateChange: (state: SystemState) => void;
}

const DEFAULT_STAGES: PipelineStageConfig[] = [
  { id: 'source_checkout', label: '1. Source Checkout', enabled: true, timeoutSeconds: 60, critical: true },
  { id: 'dependency_install', label: '2. Dependency Installation (npm ci)', enabled: true, timeoutSeconds: 120, critical: true },
  { id: 'build', label: '3. Application Build (TypeScript / Vite)', enabled: true, timeoutSeconds: 180, critical: true },
  { id: 'unit_testing', label: '4. Unit Test Suite (Node.js)', enabled: true, timeoutSeconds: 120, critical: true },
  { id: 'integration_testing', label: '5. API Integration Tests', enabled: true, timeoutSeconds: 150, critical: true },
  { id: 'container_build', label: '6. Docker Image Build (ECS Fargate)', enabled: true, timeoutSeconds: 240, critical: true },
  { id: 'deployment', label: '7. Candidate Canary Deployment (10%)', enabled: true, timeoutSeconds: 90, critical: true },
  { id: 'health_validation', label: '8. HTTP Liveness & /health Probe', enabled: true, timeoutSeconds: 60, critical: true },
  { id: 'business_transaction_validation', label: '9. Business Transaction Verification (ShieldMart)', enabled: true, timeoutSeconds: 180, critical: true },
  { id: 'release_approval', label: '10. Production Approval Gate', enabled: true, timeoutSeconds: 300, critical: true },
  { id: 'promotion', label: '11. Progressive Promotion (100%)', enabled: true, timeoutSeconds: 120, critical: true },
  { id: 'rollback', label: '12. Automatic Rollback & Recovery Verification', enabled: true, timeoutSeconds: 120, critical: true },
];

export function PipelineBuilderPage({ state: _state, onStateChange: _onStateChange }: PipelineBuilderPageProps) {
  const [pipelineName, setPipelineName] = useState('DeployShield Autonomous CI/CD Pipeline V1.5');
  const [pipelineEnv, setPipelineEnv] = useState<'development' | 'staging' | 'production'>('production');
  const [stages, setStages] = useState<PipelineStageConfig[]>(DEFAULT_STAGES);
  const [savedPipelines, setSavedPipelines] = useState<PipelineConfig[]>([]);
  const [activeTab, setActiveTab] = useState<'builder' | 'yaml' | 'history'>('builder');
  const [savedToast, setSavedToast] = useState(false);

  const handleToggleStage = (id: PipelineStageId) => {
    setStages((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    );
  };

  const handleMoveStage = (index: number, direction: 'up' | 'down') => {
    const nextIndex = direction === 'up' ? index - 1 : index + 1;
    if (nextIndex < 0 || nextIndex >= stages.length) return;
    const copy = [...stages];
    const temp = copy[index];
    copy[index] = copy[nextIndex];
    copy[nextIndex] = temp;
    setStages(copy);
  };

  const enabled = stages.filter(s=>s.enabled);
  const invalidOrder = !enabled.length || enabled.some((s,index) => index > 0 &&
    DEFAULT_STAGES.findIndex(x=>x.id===s.id) < DEFAULT_STAGES.findIndex(x=>x.id===enabled[index-1].id));
  const generateYaml = () => {
    const enabledStages = stages.filter((s) => s.enabled);
    const commands: Record<PipelineStageId, string> = {
      source_checkout: 'git show --no-patch --oneline HEAD',
      dependency_install: 'npm ls --depth=0',
      build: 'npm run build',
      unit_testing: 'npm test',
      integration_testing: 'node --import tsx --test tests/runtime.test.ts',
      container_build: 'docker build -t deployshield-check .',
      deployment: "node --import tsx --test --test-name-pattern='Canary starts' tests/audit.test.ts",
      health_validation: "node --import tsx --test --test-name-pattern='Stable V1 health' tests/audit.test.ts",
      business_transaction_validation: "node --import tsx --test --test-name-pattern='order integrity' tests/audit.test.ts",
      release_approval: "node --import tsx --test --test-name-pattern='Deployment Security Gate' tests/audit.test.ts",
      promotion: "node --import tsx --test --test-name-pattern='stage promotion' tests/audit.test.ts",
      rollback: "node --import tsx --test --test-name-pattern='automatic rollback' tests/audit.test.ts",
    };
    const steps = enabledStages.map(stage => [
      '      - name: ' + JSON.stringify(stage.label),
      '        timeout-minutes: ' + Math.max(1, Math.ceil(stage.timeoutSeconds / 60)),
      '        run: ' + commands[stage.id],
    ].join('\n'));
    return [
      'name: DeployShield release verification (' + pipelineEnv + ')',
      'on: [push, pull_request]', 'permissions:', '  contents: read', 'jobs:', '  verify:',
      '    runs-on: ubuntu-latest', '    steps:', '      - uses: actions/checkout@v4',
      '      - uses: actions/setup-node@v4', '        with:', '          node-version: "22"',
      '          cache: npm', '      - run: npm ci', ...steps, '',
    ].join('\n');
  };

  const handleSavePipeline = () => {
    const newPipeline: PipelineConfig = {
      id: `pipe-${Date.now()}`,
      name: pipelineName,
      description: `Configured with ${stages.filter((s) => s.enabled).length} active stages.`,
      environment: pipelineEnv,
      stages,
      updatedAt: new Date().toISOString(),
    };
    setSavedPipelines((prev) => [newPipeline, ...prev]);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  const handleDownloadYaml = () => {
    const yaml = generateYaml();
    const blob = new Blob([yaml], { type: 'text/yaml;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `deployshield-pipeline-${pipelineEnv}.yml`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            V1.5 Automation Edition · Visual CI/CD Pipeline Builder
          </p>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
            Autonomous Release Pipeline
          </h1>
          <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            Configure stage sequencing, timeout policies, business transaction checks, and export valid GitHub Actions workflow YAML.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={invalidOrder} onClick={handleDownloadYaml}
            className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-4 py-2 text-xs font-medium hover:bg-[#E5E8CE] dark:hover:bg-[#232D24]"
          >
            <Download className="h-4 w-4" />
            <span>Download YAML</span>
          </button>
          <button
            type="button"
            disabled={invalidOrder || !pipelineName.trim()} onClick={handleSavePipeline}
            className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
          >
            <Save className="h-4 w-4" />
            <span>Save Pipeline</span>
          </button>
        </div>
      </div>

      {invalidOrder && <p role="alert">Select at least one stage and keep dependencies in numbered order.</p>}
      {savedToast && (
        <div className="rounded-md border border-[#354D36]/30 bg-[#354D36] text-[#F5F6EC] p-3 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          <span>Template saved for this page session.</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-[#354D36]/15 dark:border-[#789575]/20">
        {[
          ['builder', 'Visual Stage Builder'],
          ['yaml', 'GitHub Actions YAML Generator'],
          ['history', 'Session templates'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id as 'builder' | 'yaml' | 'history')}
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

      {activeTab === 'builder' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium" htmlFor="pipe-name">Pipeline Name</label>
              <input
                id="pipe-name"
                type="text"
                value={pipelineName}
                onChange={(e) => setPipelineName(e.target.value)}
                className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium" htmlFor="pipe-env">Target Environment</label>
              <select
                id="pipe-env"
                value={pipelineEnv}
                onChange={(e) => setPipelineEnv(e.target.value as 'development' | 'staging' | 'production')}
                className="w-full rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
              >
                <option value="development">development</option>
                <option value="staging">staging</option>
                <option value="production">production (Strict Release Gates)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold uppercase tracking-tight">
              Pipeline Stages ({stages.filter((s) => s.enabled).length} active / {stages.length} total)
            </h2>
            <div className="space-y-2">
              {stages.map((stage, idx) => (
                <div
                  key={stage.id}
                  className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                    stage.enabled
                      ? 'border-[#354D36]/30 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A]'
                      : 'border-dashed border-[#354D36]/20 opacity-50 bg-[#E5E8CE]/20 dark:bg-[#111612]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={stage.enabled}
                      onChange={() => handleToggleStage(stage.id)}
                      className="h-4 w-4 rounded border-[#354D36]/30 text-[#354D36]"
                    />
                    <div>
                      <span className="font-display text-sm font-bold uppercase tracking-tight">
                        {stage.label}
                      </span>
                      <div className="flex items-center gap-3 text-[11px] font-mono opacity-70 mt-0.5">
                        <span>Timeout: {stage.timeoutSeconds}s</span>
                        <span>{stage.critical ? 'Critical Gate' : 'Non-blocking'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveStage(idx, 'up')}
                      className="rounded border border-[#354D36]/20 px-2.5 py-1 text-xs disabled:opacity-30 hover:bg-[#E5E8CE]"
                    >
                      ↑ Up
                    </button>
                    <button
                      type="button"
                      disabled={idx === stages.length - 1}
                      onClick={() => handleMoveStage(idx, 'down')}
                      className="rounded border border-[#354D36]/20 px-2.5 py-1 text-xs disabled:opacity-30 hover:bg-[#E5E8CE]"
                    >
                      ↓ Down
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'yaml' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold uppercase tracking-tight">
              Generated GitHub Actions Workflow YAML
            </h2>
            <button
              type="button"
              disabled={invalidOrder} onClick={handleDownloadYaml}
              className="rounded-md bg-[#354D36] px-3.5 py-1.5 text-xs text-[#F5F6EC]"
            >
              Download File (.yml)
            </button>
          </div>
          <pre className="rounded-lg border border-[#354D36]/20 bg-[#151A16] text-[#E5E8CE] p-5 text-xs font-mono overflow-x-auto leading-relaxed">
            {generateYaml()}
          </pre>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold uppercase tracking-tight">
            Saved Pipelines & Templates
          </h2>
          <div className="space-y-3">
            {savedPipelines.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold">{p.name}</span>
                    <span className="rounded bg-[#354D36]/10 px-2 py-0.5 text-[10px] font-mono uppercase">
                      {p.environment}
                    </span>
                  </div>
                  <p className="text-xs text-[#151A16]/70 dark:text-[#EDF0E0]/70">{p.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPipelineName(p.name);
                    setPipelineEnv(p.environment);
                    setStages(p.stages);
                    setActiveTab('builder');
                  }}
                  className="rounded border border-[#354D36]/30 px-3 py-1.5 text-xs font-medium hover:bg-[#354D36] hover:text-[#F5F6EC]"
                >
                  Load Pipeline
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
