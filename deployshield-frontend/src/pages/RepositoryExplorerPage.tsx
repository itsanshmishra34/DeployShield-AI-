import {apiUrl} from '../lib/api';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitCommit,
  Github,
  KeyRound,
  Link2Off,
  Play,
  RefreshCw,
  Search,
  Tag,
  Webhook,
  Workflow,
} from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { formatFullDateTime } from '../lib/format';
import { updateProject } from '../lib/firestoreService';
import type {
  GitHubBranchItem,
  GitHubCommitItem,
  GitHubConnectionStatus,
  GitHubReleaseItem,
  GitHubRepoSummary,
  GitHubWorkflowRunItem,
  SystemState,
} from '../types';

interface RepositoryExplorerPageProps {
  state: SystemState | null;
  onStateChange: (next: SystemState) => void;
}

export function RepositoryExplorerPage({
  state,
  onStateChange,
}: RepositoryExplorerPageProps) {
  const {
    activeWorkspaceId,
    activeProjectId,
    activeProject,
    canEditReleases,
    pushToast,
  } = useAuthWorkspace();

  const [status, setStatus] = useState<GitHubConnectionStatus | null>(null);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFullName, setSelectedFullName] = useState<string>(
    activeProject?.githubRepoFullName || 'facebook/react'
  );
  const [selectedBranch, setSelectedBranch] = useState<string>(
    activeProject?.githubBranch || 'main'
  );

  const [branches, setBranches] = useState<GitHubBranchItem[]>([]);
  const [commits, setCommits] = useState<GitHubCommitItem[]>([]);
  const [releases, setReleases] = useState<GitHubReleaseItem[]>([]);
  const [workflowRuns, setWorkflowRuns] = useState<GitHubWorkflowRunItem[]>([]);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const loadConnectionAndRepos = useCallback(
    async (query?: string) => {
      if (!activeWorkspaceId) return;
      setBusy('repos');
      try {
        const res = await api.getGitHubRepos(query);
        setStatus(res.status);
        setRepos(res.repos ?? []);
      } catch (err) {
        pushToast({
          title: 'GitHub query failed',
          description: err instanceof Error ? err.message : 'Unable to fetch repositories.',
          variant: 'error',
        });
      } finally {
        setBusy(null);
      }
    },
    [activeWorkspaceId, pushToast]
  );

  const loadRepoDetails = useCallback(
    async (fullName: string, branch?: string) => {
      const parts = fullName.trim().split('/');
      if (parts.length !== 2 || !parts[0] || !parts[1]) return;
      setBusy('details');
      setDetailError(null);
      try {
        const res = await api.getGitHubRepoDetails(parts[0], parts[1], branch);
        setStatus(res.status);
        setBranches(res.branches);
        setCommits(res.commits);
        setReleases(res.releases);
        setWorkflowRuns(res.workflowRuns);
        if (res.detailError) {
          setDetailError(res.detailError);
        }
      } catch (err) {
        setDetailError(
          err instanceof Error ? err.message : 'Unable to load repository telemetry.'
        );
      } finally {
        setBusy(null);
      }
    },
    []
  );

  useEffect(() => {
    void loadConnectionAndRepos();
  }, [loadConnectionAndRepos]);

  useEffect(() => {
    if (selectedFullName.includes('/')) {
      void loadRepoDetails(selectedFullName, selectedBranch);
    }
  }, [selectedFullName, selectedBranch, loadRepoDetails]);

  // Listen for OAuth popup completion postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== new URL(apiUrl('/api/github/oauth/callback'),location.origin).origin ||
          event.data?.type !== 'DEPLOYSHIELD_GITHUB_OAUTH_COMPLETE') return;
      if (event.data.ok) {
        pushToast({
          title: 'GitHub OAuth Connected',
          description: `Connected as @${event.data?.login ?? 'authorized user'}.`,
          variant: 'success',
        });
        void loadConnectionAndRepos();
      } else {
        pushToast({
          title: 'GitHub OAuth Error',
          description: String(event.data?.error ?? 'OAuth flow did not complete.'),
          variant: 'error',
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [loadConnectionAndRepos, pushToast]);

  const handleStartOAuthPopup = async () => {
    setBusy('oauth');
    try {
      const res = await api.getGitHubOAuthUrl();
      const popup = window.open(
        res.url,
        'deployshield_github_oauth',
        'width=640,height=720'
      );
      if (!popup) {
        pushToast({
          title: 'Popup blocked',
          description: 'Please allow popups or use Server-Stored Token authorization.',
          variant: 'warning',
        });
      }
    } catch (err) {
      pushToast({
        title: 'GitHub OAuth not configured',
        description:
          err instanceof Error
            ? err.message
            : 'Configure GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET or connect via token.',
        variant: 'warning',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleConnectToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy('token');
    try {
      const res = await api.connectGitHubToken(tokenInput.trim());
      setStatus(res);
      setTokenInput('');
      pushToast({
        title: 'GitHub authorized on server',
        description: `Verified @${res.login ?? 'user'} via GitHub REST API.`,
        variant: 'success',
      });
      await loadConnectionAndRepos();
    } catch (err) {
      pushToast({
        title: 'GitHub authorization failed',
        description: err instanceof Error ? err.message : 'Token verification failed.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    setBusy('disconnect');
    try {
      const res = await api.disconnectGitHub();
      setStatus(res);
      pushToast({
        title: 'GitHub disconnected',
        description: 'Server-stored authorization token removed for this workspace.',
        variant: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Disconnect failed',
        description: err instanceof Error ? err.message : 'Error disconnecting GitHub.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLinkToActiveProject = async (commitSha?: string) => {
    if (!activeWorkspaceId || !activeProjectId) return;
    setBusy('link');
    try {
      await updateProject(activeWorkspaceId, activeProjectId, {
        githubRepoFullName: selectedFullName,
        githubBranch: selectedBranch,
        githubLastCommitSha: commitSha || commits[0]?.sha?.slice(0, 7) || '',
      });
      pushToast({
        title: 'Repository linked to project',
        description: `${selectedFullName}@${selectedBranch}`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to link repository',
        description: err instanceof Error ? err.message : 'Update failed.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTriggerWebhookDeploy = async (commitSha?: string) => {
    setBusy('webhook');
    try {
      const res = await api.deployCandidate();
      onStateChange(res.state);
      pushToast({
        title: 'Deployment initiated from commit',
        description: `Started ${res.state.traffic.candidatePercent}% canary for ${selectedFullName} (${commitSha?.slice(0, 7) ?? 'HEAD'}).`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Canary trigger failed',
        description: err instanceof Error ? err.message : 'Unable to start canary.',
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const originCallbackUrl = `${window.location.origin}/auth/github/callback`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            GitHub REST API v3 · Server-Held Token Vault · HMAC-SHA256 Webhooks
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            GitHub Repository & CI/CD Explorer
          </h1>
          <p className="text-xs sm:text-sm opacity-75 mt-1 max-w-2xl">
            Discover authorized repositories, inspect live branches, commit SHAs, releases, and GitHub Actions workflow status, and link commits directly to canary rollouts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {status?.connected ? (
            <div className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/30 bg-[#E5E8CE]/75 dark:bg-[#232D24] px-3 py-2 text-xs font-mono">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#354D36] dark:text-[#A9C7A5]" />
              <span>
                Connected: @{status.login ?? 'user'} ({status.authMethod})
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/20 px-3 py-2 text-xs font-mono opacity-80">
              <span>Unauthenticated Public API Mode (60 req/hr)</span>
            </div>
          )}

          {status?.connected && canEditReleases && status.authMethod !== 'env_token' && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleDisconnect()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#B94B49]/40 px-3 py-2 text-xs font-medium text-[#B94B49] hover:bg-[#B94B49]/10"
            >
              <Link2Off className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>
      </div>

      {/* GitHub Authorization & Webhook Verification Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase">
                Secure Server-Side GitHub Authorization
              </h2>
              <p className="text-xs opacity-75">
                Connect via GitHub OAuth popup or a server-stored Personal Access Token. Tokens are held exclusively in server memory and never exposed to client storage.
              </p>
            </div>
            <Github className="h-5 w-5 text-[#354D36] dark:text-[#A9C7A5] shrink-0" />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy !== null || !canEditReleases}
              onClick={() => void handleStartOAuthPopup()}
              className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
            >
              <Github className="h-3.5 w-3.5" />
              <span>Authorize with GitHub OAuth Popup</span>
            </button>
            <span className="text-xs font-mono opacity-65">
              Callback URL: {originCallbackUrl}
            </span>
          </div>

          <form
            onSubmit={handleConnectToken}
            className="pt-3 border-t border-[#354D36]/12 dark:border-[#789575]/20 flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <KeyRound className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Or paste GitHub Fine-Grained / PAT (ghp_... or github_pat_...)"
                aria-label="GitHub Personal Access Token"
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] pl-8 pr-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy !== null || !tokenInput.trim() || !canEditReleases}
              className="rounded-md border border-[#354D36]/30 bg-[#E5E8CE]/80 dark:bg-[#232D24] px-4 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              {busy === 'token' ? 'Verifying...' : 'Verify & Store on Server'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase">
                Verified Deployment Webhooks
              </h2>
              <p className="text-xs opacity-75">
                HMAC-SHA256 verified webhook endpoint for automated canary deployment triggers.
              </p>
            </div>
            <Webhook className="h-5 w-5 text-[#354D36] dark:text-[#A9C7A5] shrink-0" />
          </div>

          <div className="space-y-1.5 text-xs font-mono">
            <div>
              <span className="opacity-60 block">Webhook Endpoint</span>
              <code className="block rounded border border-[#354D36]/20 bg-white/70 dark:bg-[#111612] px-2.5 py-1.5 break-all">
                {window.location.origin}/api/v1/webhooks/github
              </code>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="opacity-65">HMAC Signature Secret:</span>
              <span
                className={
                  status?.webhookSecretConfigured
                    ? 'text-[#354D36] dark:text-[#A9C7A5] font-semibold'
                    : 'text-amber-700 dark:text-amber-300'
                }
              >
                {status?.webhookSecretConfigured
                  ? 'GITHUB_WEBHOOK_SECRET Active'
                  : 'Set GITHUB_WEBHOOK_SECRET in env'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Repository Discovery & Search */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold uppercase">
              Repository Discovery & Selection
            </h2>
            <p className="text-xs opacity-75">
              Select an authorized repository or inspect any public GitHub repository (`owner/repo`).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void loadConnectionAndRepos(searchQuery);
                  }
                }}
                placeholder="Search repos..."
                className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadConnectionAndRepos(searchQuery)}
              className="inline-flex items-center gap-1 rounded-md border border-[#354D36]/25 px-3 py-1.5 text-xs font-medium"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy === 'repos' ? 'animate-spin' : ''}`} />
              <span>Discover</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium">
              Direct Repository (`owner/repo`)
            </label>
            <input
              type="text"
              value={selectedFullName}
              onChange={(e) => setSelectedFullName(e.target.value)}
              placeholder="owner/repository"
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium">
              Branch ({branches.length} discovered)
            </label>
            {branches.length > 0 ? (
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
              >
                {branches.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} ({b.commitSha.slice(0, 7)})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-xs font-mono"
              />
            )}
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => void loadRepoDetails(selectedFullName, selectedBranch)}
              disabled={busy !== null}
              className="rounded-md border border-[#354D36]/30 bg-[#E5E8CE]/80 dark:bg-[#232D24] px-3.5 py-2 text-xs font-medium"
            >
              {busy === 'details' ? 'Loading...' : 'Fetch Commits & Workflows'}
            </button>
            {canEditReleases && activeProject && (
              <button
                type="button"
                onClick={() => void handleLinkToActiveProject()}
                disabled={busy !== null}
                className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
              >
                Link to {activeProject.name}
              </button>
            )}
          </div>
        </div>

        {repos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
            {repos.slice(0, 9).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedFullName(r.fullName);
                  setSelectedBranch(r.defaultBranch);
                }}
                className={`rounded-md border p-3 text-left transition-colors ${
                  selectedFullName === r.fullName
                    ? 'border-[#354D36] bg-[#E5E8CE]/80 dark:bg-[#232D24]'
                    : 'border-[#354D36]/15 dark:border-[#789575]/25 bg-white/50 dark:bg-[#111612]'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="font-semibold truncate">{r.fullName}</span>
                  <span className="text-[10px] opacity-65">
                    {r.private ? 'Private' : 'Public'}
                  </span>
                </div>
                {r.description && (
                  <p className="text-[11px] opacity-75 mt-1 line-clamp-1">{r.description}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      {detailError && (
        <div className="rounded-md border border-[#B94B49]/40 bg-[#B94B49]/10 px-4 py-3 text-xs text-[#B94B49] dark:text-[#F09A98]">
          {detailError}
        </div>
      )}

      {/* Commit History, Releases, and GitHub Actions Workflows */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Commit History */}
        <section className="lg:col-span-7 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitCommit className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" />
              <h3 className="font-display text-lg font-bold uppercase">
                Commit History ({selectedFullName}@{selectedBranch})
              </h3>
            </div>
            <span className="font-mono text-xs opacity-65">{commits.length} commits</span>
          </div>

          {commits.length === 0 ? (
            <p className="text-xs opacity-70 py-4">
              No commits returned yet. Verify repository name or connect a GitHub token for private repositories.
            </p>
          ) : (
            <div className="divide-y divide-[#354D36]/10 dark:divide-[#789575]/15">
              {commits.map((c) => (
                <div
                  key={c.sha}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-medium truncate">{c.message}</div>
                    <div className="font-mono text-[11px] opacity-70">
                      <span className="text-[#354D36] dark:text-[#A9C7A5] font-semibold">
                        {c.sha.slice(0, 7)}
                      </span>{' '}
                      · {c.authorName}
                      {c.authorLogin ? ` (@${c.authorLogin})` : ''} ·{' '}
                      {formatFullDateTime(c.committedAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEditReleases && (
                      <button
                        type="button"
                        onClick={() => void handleTriggerWebhookDeploy(c.sha)}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1 rounded bg-[#354D36] px-2.5 py-1 text-[11px] font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                      >
                        <Play className="h-3 w-3" />
                        <span>Deploy Canary</span>
                      </button>
                    )}
                    {c.htmlUrl && (
                      <a
                        href={c.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-[#354D36]/25 px-2 py-1 text-[11px] font-mono"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Workflow Runs & Releases */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Workflow className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" />
                <h3 className="font-display text-lg font-bold uppercase">
                  GitHub Actions Workflow Status
                </h3>
              </div>
              <span className="font-mono text-xs opacity-65">
                {workflowRuns.length} runs
              </span>
            </div>

            {workflowRuns.length === 0 ? (
              <p className="text-xs opacity-70 py-2">
                No GitHub Actions runs found for this repository.
              </p>
            ) : (
              <div className="space-y-2">
                {workflowRuns.slice(0, 6).map((run) => (
                  <div
                    key={run.id}
                    className="rounded border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-2.5 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{run.name}</div>
                      <div className="font-mono text-[11px] opacity-70">
                        <GitBranch className="h-3 w-3 inline mr-1" />
                        {run.headBranch} · {run.headSha.slice(0, 7)}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold uppercase shrink-0 ${
                        run.conclusion === 'success'
                          ? 'text-[#354D36] dark:text-[#A9C7A5]'
                          : run.conclusion === 'failure'
                            ? 'text-[#B94B49]'
                            : 'opacity-75'
                      }`}
                    >
                      {run.conclusion || run.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" />
                <h3 className="font-display text-lg font-bold uppercase">
                  Release History ({releases.length})
                </h3>
              </div>
            </div>

            {releases.length === 0 ? (
              <p className="text-xs opacity-70 py-2">
                No tagged GitHub releases published for this repository.
              </p>
            ) : (
              <div className="space-y-2">
                {releases.slice(0, 5).map((rel) => (
                  <div
                    key={rel.id}
                    className="rounded border border-[#354D36]/15 dark:border-[#789575]/25 bg-white/60 dark:bg-[#111612] p-2.5 text-xs flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-mono font-semibold">{rel.tagName}</div>
                      <div className="text-[11px] opacity-75">{rel.name}</div>
                    </div>
                    <span className="font-mono text-[11px] opacity-65">
                      {rel.publishedAt ? formatFullDateTime(rel.publishedAt) : 'Draft'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {state && (
        <div className="text-xs font-mono opacity-70">
          Active Engine Phase: {state.phase} · Stable V1 {state.traffic.stablePercent}% / Candidate V2 {state.traffic.candidatePercent}%
        </div>
      )}
    </div>
  );
}
