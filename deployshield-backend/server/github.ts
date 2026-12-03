import crypto from 'node:crypto';
import type {
  GitHubBranchSummary,
  GitHubCommitSummary,
  GitHubConnectionStatus,
  GitHubReleaseSummary,
  GitHubRepoSummary,
  GitHubWebhookDeliveryRecord,
  GitHubWorkflowRunSummary,
} from '../src/types.ts';
import { logStructured } from './logger.ts';

interface WorkspaceGitHubSession {
  token: string;
  authMethod: 'oauth' | 'pat' | 'env_token';
  login: string;
  name: string | null;
  avatarUrl: string | null;
  scopes: string[];
  connectedAt: string;
  lastVerifiedAt: string;
  webhookSecret?: string;
}

interface PendingOAuthState {
  workspaceId: string;
  redirectUri: string;
  createdAt: number;
}

const workspaceGitHubSessions = new Map<string, WorkspaceGitHubSession>();
const workspaceWebhooks = new Map<string, GitHubWebhookDeliveryRecord[]>();
const pendingOAuthStates = new Map<string, PendingOAuthState>();

const GITHUB_API_BASE = 'https://api.github.com';
const SAFE_REPO_PART_REGEX = /^[a-zA-Z0-9._-]{1,100}$/;

function assertValidRepoOwnerAndName(owner: string, repo: string): void {
  if (!SAFE_REPO_PART_REGEX.test(owner) || !SAFE_REPO_PART_REGEX.test(repo)) {
    throw new Error('Invalid GitHub repository owner or name.');
  }
}

export function isGitHubOAuthClientConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()
  );
}

export function getEffectiveWebhookSecret(workspaceId?: string): string | null {
  if (workspaceId) {
    const session = workspaceGitHubSessions.get(workspaceId);
    if (session?.webhookSecret && session.webhookSecret.trim().length >= 8) {
      return session.webhookSecret.trim();
    }
  }
  if (workspaceId && workspaceId !== (process.env.GITHUB_WORKSPACE_ID?.trim() || 'default')) return null;
  const envSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
  return envSecret && envSecret.length >= 8 ? envSecret : null;
}

function getWorkspaceToken(workspaceId: string): {
  token: string | null;
  authMethod: 'oauth' | 'pat' | 'env_token' | 'none';
} {
  const session = workspaceGitHubSessions.get(workspaceId);
  if (session?.token) {
    return { token: session.token, authMethod: session.authMethod };
  }
  const envToken = workspaceId === process.env.GITHUB_WORKSPACE_ID?.trim() ? process.env.GITHUB_TOKEN?.trim() : undefined;
  if (envToken && envToken.length > 10) {
    return { token: envToken, authMethod: 'env_token' };
  }
  return { token: null, authMethod: 'none' };
}

async function githubFetch(
  path: string,
  token: string | null
): Promise<{ status: number; headers: Headers; data: unknown }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DeployShield-AI-DevOps/1.2',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${GITHUB_API_BASE}${path}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text.slice(0, 240) };
    }
    return { status: response.status, headers: response.headers, data };
  } finally {
    clearTimeout(timer);
  }
}

export function buildGitHubOAuthAuthorizeUrl(params: {
  workspaceId: string;
  redirectUri: string;
}): { url: string; state: string } {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  if (!clientId || !process.env.GITHUB_CLIENT_SECRET?.trim()) {
    throw new Error(
      'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are not configured in server environment variables. Configure them or connect using a server-stored GitHub Personal Access Token.'
    );
  }

  // Prune expired state tokens (>10 minutes)
  const now = Date.now();
  for (const [key, val] of pendingOAuthStates.entries()) {
    if (now - val.createdAt > 10 * 60 * 1000) {
      pendingOAuthStates.delete(key);
    }
  }

  const state = crypto.randomBytes(20).toString('hex');
  pendingOAuthStates.set(state, {
    workspaceId: params.workspaceId,
    redirectUri: params.redirectUri,
    createdAt: now,
  });

  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: params.redirectUri,
    scope: 'read:user public_repo',
    state,
  });

  return {
    url: `https://github.com/login/oauth/authorize?${query.toString()}`,
    state,
  };
}

export async function handleGitHubOAuthCallback(params: {
  code: string;
  state: string;
}): Promise<{ ok: boolean; workspaceId?: string; login?: string; error?: string }> {
  const pending = pendingOAuthStates.get(params.state);
  if (!pending || Date.now()-pending.createdAt > 600_000) {
    pendingOAuthStates.delete(params.state);
    return { ok: false, error: 'Invalid or expired GitHub OAuth state parameter.' };
  }
  pendingOAuthStates.delete(params.state);

  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return { ok: false, error: 'GitHub OAuth client credentials missing on server.' };
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'DeployShield-AI-DevOps/1.2',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code: params.code,
        redirect_uri: pending.redirectUri,
      }),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenJson.access_token) {
      return {
        ok: false,
        error: tokenJson.error_description || tokenJson.error || 'Failed to exchange GitHub code.',
      };
    }

    const connected = await connectWorkspaceGitHubToken({
      workspaceId: pending.workspaceId,
      token: tokenJson.access_token,
      authMethod: 'oauth',
    });

    return {
      ok: true,
      workspaceId: pending.workspaceId,
      login: connected.login ?? undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'GitHub OAuth exchange failed.',
    };
  }
}

export async function connectWorkspaceGitHubToken(params: {
  workspaceId: string;
  token: string;
  authMethod: 'oauth' | 'pat';
  webhookSecret?: string;
}): Promise<GitHubConnectionStatus> {
  const cleanToken = params.token.trim();
  if (cleanToken.length < 10) {
    throw new Error('Please provide a valid GitHub access token.');
  }

  const userRes = await githubFetch('/user', cleanToken);
  if (userRes.status !== 200 || !userRes.data || typeof userRes.data !== 'object') {
    const errMsg =
      (userRes.data as { message?: string } | null)?.message ??
      `GitHub API returned HTTP ${userRes.status}`;
    throw new Error(`GitHub token verification failed: ${errMsg}`);
  }

  const userObj = userRes.data as {
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
  };
  if (!userObj.login) {
    throw new Error('GitHub user response did not include an account login.');
  }

  const rawScopes = userRes.headers.get('x-oauth-scopes') ?? '';
  const scopes = rawScopes
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const now = new Date().toISOString();
  const existing = workspaceGitHubSessions.get(params.workspaceId);

  workspaceGitHubSessions.set(params.workspaceId, {
    token: cleanToken,
    authMethod: params.authMethod,
    login: userObj.login,
    name: userObj.name ?? null,
    avatarUrl: userObj.avatar_url ?? null,
    scopes: scopes.length > 0 ? scopes : ['fine-grained-token'],
    connectedAt: existing?.connectedAt ?? now,
    lastVerifiedAt: now,
    webhookSecret:
      params.webhookSecret && params.webhookSecret.trim().length >= 8
        ? params.webhookSecret.trim()
        : existing?.webhookSecret,
  });

  logStructured(
    'info',
    'github_connected',
    `Verified GitHub connection for account @${userObj.login} in workspace ${params.workspaceId}.`,
    {
      workspaceId: params.workspaceId,
      githubLogin: userObj.login,
      authMethod: params.authMethod,
    }
  );

  return getGitHubConnectionStatus(params.workspaceId);
}

export function configureWorkspaceWebhookSecret(
  workspaceId: string,
  webhookSecret: string
): void {
  const clean = webhookSecret.trim();
  if (clean.length < 8) {
    throw new Error('Webhook secret must be at least 8 characters.');
  }
  const existing = workspaceGitHubSessions.get(workspaceId);
  if (existing) {
    existing.webhookSecret = clean;
  } else {
    workspaceGitHubSessions.set(workspaceId, {
      token: '',
      authMethod: 'pat',
      login: '',
      name: null,
      avatarUrl: null,
      scopes: [],
      connectedAt: '',
      lastVerifiedAt: '',
      webhookSecret: clean,
    });
  }
}

export async function disconnectWorkspaceGitHub(workspaceId: string): Promise<GitHubConnectionStatus> {
  workspaceGitHubSessions.delete(workspaceId);
  logStructured(
    'info',
    'github_disconnected',
    `Disconnected GitHub authorization for workspace ${workspaceId}.`,
    { workspaceId }
  );
  return await getGitHubConnectionStatus(workspaceId);
}

export async function getGitHubConnectionStatus(
  workspaceId: string
): Promise<GitHubConnectionStatus> {
  const session = workspaceGitHubSessions.get(workspaceId);
  const webhooks = workspaceWebhooks.get(workspaceId) ?? [];
  const webhookSecretConfigured = Boolean(getEffectiveWebhookSecret(workspaceId));
  const oauthClientConfigured = isGitHubOAuthClientConfigured();

  if (session && session.token && session.login) {
    return {
      connected: true,
      authMethod: session.authMethod,
      oauthClientConfigured,
      webhookSecretConfigured,
      login: session.login,
      name: session.name,
      avatarUrl: session.avatarUrl,
      scopes: session.scopes,
      connectedAt: session.connectedAt,
      lastVerifiedAt: session.lastVerifiedAt,
      error: null,
      recentWebhooks: webhooks,
    };
  }

  // If GITHUB_TOKEN is provided in server env, verify it once for this workspace
  const envToken = workspaceId === process.env.GITHUB_WORKSPACE_ID?.trim() ? process.env.GITHUB_TOKEN?.trim() : undefined;
  if (envToken && envToken.length > 10) {
    try {
      const userRes = await githubFetch('/user', envToken);
      if (userRes.status === 200 && userRes.data && typeof userRes.data === 'object') {
        const u = userRes.data as {
          login?: string;
          name?: string | null;
          avatar_url?: string | null;
        };
        if (u.login) {
          const now = new Date().toISOString();
          workspaceGitHubSessions.set(workspaceId, {
            token: envToken,
            authMethod: 'env_token',
            login: u.login,
            name: u.name ?? null,
            avatarUrl: u.avatar_url ?? null,
            scopes: (userRes.headers.get('x-oauth-scopes') ?? '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            connectedAt: now,
            lastVerifiedAt: now,
          });
          return getGitHubConnectionStatus(workspaceId);
        }
      }
    } catch {
      // fall through to not connected
    }
  }

  return {
    connected: false,
    authMethod: 'none',
    oauthClientConfigured,
    webhookSecretConfigured,
    login: null,
    name: null,
    avatarUrl: null,
    scopes: [],
    connectedAt: null,
    lastVerifiedAt: null,
    error: null,
    recentWebhooks: webhooks,
  };
}

export async function listAuthorizedGitHubRepos(
  workspaceId: string,
  searchQuery?: string
): Promise<GitHubRepoSummary[]> {
  const { token } = getWorkspaceToken(workspaceId);
  const q = searchQuery?.trim() ?? '';

  if (!token) {
    if (!q) {
      throw new Error(
        'GitHub account is not authorized yet. Connect GitHub via OAuth or server-stored Personal Access Token, or enter an owner/repository name to search public GitHub repositories.'
      );
    }
    // Genuine GitHub public search API when querying a specific repo term
    const searchRes = await githubFetch(
      `/search/repositories?q=${encodeURIComponent(q)}&sort=updated&per_page=20`,
      null
    );
    if (searchRes.status !== 200 || !searchRes.data || typeof searchRes.data !== 'object') {
      const msg =
        (searchRes.data as { message?: string } | null)?.message ??
        `GitHub API returned HTTP ${searchRes.status}`;
      throw new Error(`GitHub repository search failed: ${msg}`);
    }
    const items = Array.isArray((searchRes.data as { items?: unknown[] }).items)
      ? ((searchRes.data as { items: Record<string, unknown>[] }).items ?? [])
      : [];
    return items.map(mapGitHubRepo);
  }

  const res = await githubFetch('/user/repos?sort=updated&per_page=60&affiliation=owner,collaborator,organization_member', token);
  if (res.status !== 200 || !Array.isArray(res.data)) {
    const msg =
      (res.data as { message?: string } | null)?.message ??
      `GitHub API returned HTTP ${res.status}`;
    throw new Error(`Failed to list GitHub repositories: ${msg}`);
  }

  const mapped = (res.data as Record<string, unknown>[]).map(mapGitHubRepo);
  if (!q) return mapped;

  const qLower = q.toLowerCase();
  return mapped.filter(
    (r) =>
      r.fullName.toLowerCase().includes(qLower) ||
      (r.description ?? '').toLowerCase().includes(qLower)
  );
}

function mapGitHubRepo(r: Record<string, unknown>): GitHubRepoSummary {
  return {
    id: Number(r.id ?? 0),
    name: String(r.name ?? ''),
    fullName: String(r.full_name ?? ''),
    private: Boolean(r.private),
    defaultBranch: String(r.default_branch ?? 'main'),
    description: typeof r.description === 'string' ? r.description : null,
    htmlUrl: String(r.html_url ?? ''),
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
    language: typeof r.language === 'string' ? r.language : null,
  };
}

export async function fetchGitHubRepoDetails(
  workspaceId: string,
  owner: string,
  repo: string,
  branch?: string
): Promise<{
  repository: GitHubRepoSummary;
  branches: GitHubBranchSummary[];
  commits: GitHubCommitSummary[];
  releases: GitHubReleaseSummary[];
  workflowRuns: GitHubWorkflowRunSummary[];
}> {
  assertValidRepoOwnerAndName(owner, repo);
  const { token } = getWorkspaceToken(workspaceId);

  const repoRes = await githubFetch(`/repos/${owner}/${repo}`, token);
  if (repoRes.status !== 200 || !repoRes.data || typeof repoRes.data !== 'object') {
    const msg =
      (repoRes.data as { message?: string } | null)?.message ??
      `GitHub API returned HTTP ${repoRes.status}`;
    throw new Error(`Unable to fetch repository ${owner}/${repo}: ${msg}`);
  }

  const repository = mapGitHubRepo(repoRes.data as Record<string, unknown>);
  const selectedBranch = branch?.trim() || repository.defaultBranch || 'main';

  const [branchesRes, commitsRes, releasesRes, workflowsRes] = await Promise.all([
    githubFetch(`/repos/${owner}/${repo}/branches?per_page=30`, token),
    githubFetch(
      `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(selectedBranch)}&per_page=15`,
      token
    ),
    githubFetch(`/repos/${owner}/${repo}/releases?per_page=10`, token),
    githubFetch(`/repos/${owner}/${repo}/actions/runs?per_page=10`, token),
  ]);

  const branches: GitHubBranchSummary[] = Array.isArray(branchesRes.data)
    ? (branchesRes.data as Record<string, unknown>[]).map((b) => ({
        name: String(b.name ?? ''),
        commitSha: String((b.commit as { sha?: string } | undefined)?.sha ?? ''),
        protected: Boolean(b.protected),
      }))
    : [];

  const commits: GitHubCommitSummary[] = Array.isArray(commitsRes.data)
    ? (commitsRes.data as Record<string, unknown>[]).map((c) => {
        const sha = String(c.sha ?? '');
        const commitObj = (c.commit as Record<string, unknown> | undefined) ?? {};
        const authorObj = (commitObj.author as Record<string, unknown> | undefined) ?? {};
        const ghAuthor = (c.author as Record<string, unknown> | undefined) ?? {};
        return {
          sha,
          shortSha: sha.slice(0, 7),
          message: String(commitObj.message ?? '').split('\n')[0] ?? '',
          authorName: String(authorObj.name ?? ghAuthor.login ?? 'Unknown'),
          authorLogin: typeof ghAuthor.login === 'string' ? ghAuthor.login : null,
          committedAt: String(authorObj.date ?? new Date().toISOString()),
          htmlUrl: String(c.html_url ?? ''),
        };
      })
    : [];

  const releases: GitHubReleaseSummary[] = Array.isArray(releasesRes.data)
    ? (releasesRes.data as Record<string, unknown>[]).map((rel) => ({
        id: Number(rel.id ?? 0),
        tagName: String(rel.tag_name ?? ''),
        name: String(rel.name || rel.tag_name || ''),
        draft: Boolean(rel.draft),
        prerelease: Boolean(rel.prerelease),
        publishedAt: typeof rel.published_at === 'string' ? rel.published_at : null,
        authorLogin:
          typeof (rel.author as { login?: string } | undefined)?.login === 'string'
            ? (rel.author as { login: string }).login
            : null,
        htmlUrl: String(rel.html_url ?? ''),
      }))
    : [];

  const rawRuns =
    workflowsRes.status === 200 &&
    workflowsRes.data &&
    typeof workflowsRes.data === 'object' &&
    Array.isArray((workflowsRes.data as { workflow_runs?: unknown[] }).workflow_runs)
      ? ((workflowsRes.data as { workflow_runs: Record<string, unknown>[] }).workflow_runs ?? [])
      : [];

  const workflowRuns: GitHubWorkflowRunSummary[] = rawRuns.map((run) => ({
    id: Number(run.id ?? 0),
    name: String(run.name ?? 'CI Workflow'),
    headBranch: String(run.head_branch ?? ''),
    headSha: String(run.head_sha ?? '').slice(0, 7),
    status: String(run.status ?? ''),
    conclusion: typeof run.conclusion === 'string' ? run.conclusion : null,
    createdAt: String(run.created_at ?? ''),
    updatedAt: String(run.updated_at ?? ''),
    htmlUrl: String(run.html_url ?? ''),
  }));

  return {
    repository,
    branches,
    commits,
    releases,
    workflowRuns,
  };
}

/**
 * Verifies a GitHub webhook HMAC-SHA256 signature (`X-Hub-Signature-256: sha256=...`)
 * using constant-time comparison (`crypto.timingSafeEqual`).
 */
export function verifyGitHubWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=') || !secret) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');
  const expected = Buffer.from(`sha256=${expectedHex}`, 'utf8');
  const actual = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expected.length !== actual.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

export function recordVerifiedGitHubWebhook(params: {
  workspaceId: string;
  event: string;
  deliveryId: string;
  payload: Record<string, unknown>;
  signatureVerified: boolean;
}): GitHubWebhookDeliveryRecord {
  const repoObj = (params.payload.repository as Record<string, unknown> | undefined) ?? {};
  const senderObj = (params.payload.sender as Record<string, unknown> | undefined) ?? {};
  const repoFullName = String(repoObj.full_name ?? 'unknown/repository');
  const ref = typeof params.payload.ref === 'string' ? params.payload.ref : null;
  const afterSha =
    typeof params.payload.after === 'string'
      ? params.payload.after.slice(0, 7)
      : typeof (params.payload.deployment as { sha?: string } | undefined)?.sha === 'string'
        ? (params.payload.deployment as { sha: string }).sha.slice(0, 7)
        : null;

  const record: GitHubWebhookDeliveryRecord = {
    id: `WH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    event: params.event,
    deliveryId: params.deliveryId,
    repository: repoFullName,
    ref,
    commitSha: afterSha,
    sender: typeof senderObj.login === 'string' ? senderObj.login : null,
    signatureVerified: params.signatureVerified,
    receivedAt: new Date().toISOString(),
    summary: `Verified GitHub "${params.event}" webhook for ${repoFullName}${afterSha ? ` (@${afterSha})` : ''}.`,
  };

  const list = workspaceWebhooks.get(params.workspaceId) ?? [];
  list.unshift(record);
  if (list.length > 30) list.length = 30;
  workspaceWebhooks.set(params.workspaceId, list);

  logStructured('info', 'github_webhook_verified', record.summary, {
    workspaceId: params.workspaceId,
    deliveryId: params.deliveryId,
    event: params.event,
    repository: repoFullName,
  });

  return record;
}
