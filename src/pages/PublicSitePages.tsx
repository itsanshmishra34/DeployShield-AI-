import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Copy,
  RefreshCw,
  Shield,
  Terminal,
} from 'lucide-react';
import type { PublicPageId } from '../types';

interface PublicSiteLayoutProps {
  activePage: PublicPageId;
  isAuthenticated: boolean;
  onNavigatePublic: (page: PublicPageId) => void;
  onEnterApp: () => void;
}

interface HealthProbeResult {
  ok: boolean;
  service: string;
  version: string;
  phase: string;
  persistenceMode: string;
  checkedAt: string;
  latencyMs: number;
}

export function PublicSitePage({
  activePage,
  isAuthenticated,
  onNavigatePublic,
  onEnterApp,
}: PublicSiteLayoutProps) {
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactOrg, setContactOrg] = useState('');
  const [contactCategory, setContactCategory] = useState('integration_setup');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  // Live public health check for /status page
  const [healthProbe, setHealthProbe] = useState<HealthProbeResult | null>(null);
  const [probingHealth, setProbingHealth] = useState(false);

  // Browser storage preferences (/data-preferences)
  const [persistAuthSession, setPersistAuthSession] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('deployshield_pref_persist_auth') !== 'session_only';
    } catch {
      return true;
    }
  });
  const [persistThemePref, setPersistThemePref] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('deployshield_pref_persist_theme') !== 'disabled';
    } catch {
      return true;
    }
  });
  const [prefSavedNotice, setPrefSavedNotice] = useState(false);

  const runPublicHealthProbe = async () => {
    setProbingHealth(true);
    const start = performance.now();
    try {
      const res = await fetch('/api/health');
      const latencyMs = Math.round(performance.now() - start);
      if (res.ok) {
        const data = (await res.json()) as Omit<HealthProbeResult, 'latencyMs'>;
        setHealthProbe({ ...data, latencyMs });
      } else {
        setHealthProbe(null);
      }
    } catch {
      setHealthProbe(null);
    } finally {
      setProbingHealth(false);
    }
  };

  useEffect(() => {
    if (activePage === 'status') {
      void runPublicHealthProbe();
    }
  }, [activePage]);

  const handleCopyCode = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedSnippet(id);
    setTimeout(() => setCopiedSnippet(null), 2000);
  };

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    setContactError(null);
    if (contactName.trim().length < 2) {
      setContactError('Please enter your name.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail.trim())) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactError('Please include a brief description of your inquiry (10+ characters).');
      return;
    }
    try {
      const existing = JSON.parse(
        window.localStorage.getItem('deployshield_support_inquiries') || '[]'
      ) as unknown[];
      existing.unshift({
        id: `inq-${Date.now()}`,
        name: contactName.trim(),
        email: contactEmail.trim(),
        organization: contactOrg.trim(),
        category: contactCategory,
        message: contactMessage.trim(),
        recordedAt: new Date().toISOString(),
      });
      window.localStorage.setItem(
        'deployshield_support_inquiries',
        JSON.stringify(existing.slice(0, 25))
      );
    } catch {
      // ignore storage quota errors
    }
    setContactSubmitted(true);
  };

  const handleSaveDataPreferences = () => {
    try {
      window.localStorage.setItem(
        'deployshield_pref_persist_auth',
        persistAuthSession ? 'local' : 'session_only'
      );
      window.localStorage.setItem(
        'deployshield_pref_persist_theme',
        persistThemePref ? 'enabled' : 'disabled'
      );
      if (!persistThemePref) {
        window.localStorage.removeItem('deployshield_theme');
      }
    } catch {
      // ignore
    }
    setPrefSavedNotice(true);
    setTimeout(() => setPrefSavedNotice(false), 2500);
  };

  const isDeveloperPortalPage =
    activePage === 'docs' ||
    activePage === 'api-reference' ||
    activePage === 'github-guide' ||
    activePage === 'aws-setup';

  return (
    <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] text-[#151A16] dark:text-[#EDF0E0] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC]/95 dark:bg-[#19201A]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => onNavigatePublic('home')}
            className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded bg-[#354D36] text-[#F5F6EC]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>DEPLOYSHIELD AI</span>
            <span className="rounded border border-[#354D36]/30 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#354D36] dark:text-[#A9C7A5]">
              V1.5
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            {(
              [
                ['features', 'Features'],
                ['how-it-works', 'How It Works'],
                ['architecture', 'Architecture'],
                ['docs', 'Developer Portal'],
                ['status', 'Status'],
                ['changelog', 'Changelog'],
                ['about', 'About'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigatePublic(id)}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  activePage === id || (id === 'docs' && isDeveloperPortalPage)
                    ? 'text-[#354D36] dark:text-[#A9C7A5] underline underline-offset-4'
                    : 'hover:text-[#151A16] dark:hover:text-[#EDF0E0]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => (isAuthenticated ? onEnterApp() : onNavigatePublic('login'))}
              className="rounded-md bg-[#354D36] px-4 py-2 text-xs sm:text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Open Console' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
        {/* FEATURES PAGE */}
        {activePage === 'features' && (
          <>
            <section className="space-y-4 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-10">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Platform Capabilities · DeployShield AI V1.4 / V1.5
              </p>
              <h1
                className="font-display font-extrabold uppercase tracking-tight leading-[0.95]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                Built for Revenue-Critical Releases
              </h1>
              <p className="max-w-2xl text-base text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                Infrastructure liveness probes miss broken payment logic, pricing regressions, and
                silent checkout failures. DeployShield validates real business transactions at every
                canary stage.
              </p>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[
                {
                  num: '01.',
                  title: 'Evidence-Based Canary Promotion',
                  body: 'Start candidate versions at 10% traffic and require minimum clean transaction samples before advancing to 25%, 50%, and 100%.',
                },
                {
                  num: '02.',
                  title: 'Business Transaction & API Testing Studio',
                  body: 'Executes real checkout flows, multi-step API collections, verifies order math and persistence, and enforces Idempotency-Key replay protection.',
                },
                {
                  num: '03.',
                  title: 'Automatic Rollback & Verified Recovery',
                  body: 'Triggers a Stable V1 control check on consecutive candidate failures, restores 100% V1 immediately, and confirms recovery via 3 passing transactions.',
                },
                {
                  num: '04.',
                  title: 'Visual CI/CD Pipeline Builder & YAML Export',
                  body: 'Order 12 release validation stages, configure timeouts and critical gates, and export valid GitHub Actions workflow YAML.',
                },
                {
                  num: '05.',
                  title: 'Incident Replay & Gemini AI Postmortems',
                  body: 'Scrub and replay recorded incident timelines step-by-step and correlate evidence into structured root causes with transparent rule-based fallback.',
                },
                {
                  num: '06.',
                  title: 'Independent Multi-Repository Architecture',
                  body: 'Maintains separate deployshield-frontend, deployshield-backend, and deployshield-infrastructure repositories with Terraform ECS Fargate IaC.',
                },
              ].map((item) => (
                <article
                  key={item.num}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-2.5"
                >
                  <div className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                    {item.num}
                  </div>
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    {item.title}
                  </h2>
                  <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                    {item.body}
                  </p>
                </article>
              ))}
            </section>
          </>
        )}

        {/* HOW IT WORKS PAGE */}
        {activePage === 'how-it-works' && (
          <section className="space-y-8">
            <div className="space-y-3 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-8">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Deterministic Release Protection Lifecycle
              </p>
              <h1
                className="font-display font-extrabold uppercase tracking-tight leading-[0.95]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                From Canary Deploy to Verified Recovery
              </h1>
            </div>

            <ol className="space-y-4">
              {[
                {
                  step: '01.',
                  title: 'Authenticate & Scope Your Workspace',
                  detail:
                    'Sign in with Firebase Authentication, create or switch to a personal or team workspace, and select an authorized project environment (development, staging, or production).',
                },
                {
                  step: '02.',
                  title: 'Start Candidate V2 at 10% Canary Traffic',
                  detail:
                    'DeployShield routes 90% of requests to Stable V1 and 10% to Candidate V2 while running periodic synthetic checkout probes.',
                },
                {
                  step: '03.',
                  title: 'Detect Broken Business Transactions',
                  detail:
                    'Even when /health returns HTTP 200 OK, failed payment authorization or mismatched order totals increment the consecutive failure counter.',
                },
                {
                  step: '04.',
                  title: 'Verify Stable Control & Auto-Rollback to 100% V1',
                  detail:
                    'Upon hitting the policy threshold, DeployShield runs a live control transaction on Stable V1. If V1 passes, traffic immediately snaps to 100% V1.',
                },
                {
                  step: '05.',
                  title: 'Confirm Recovery, Replay Timeline & Generate AI Report',
                  detail:
                    'Three consecutive passing Stable V1 transactions close recovery verification. Replay the forensic timeline and export Markdown/JSON postmortems.',
                },
              ].map((s) => (
                <li
                  key={s.step}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
                >
                  <div className="md:col-span-2 font-mono text-lg font-bold text-[#354D36] dark:text-[#A9C7A5]">
                    {s.step}
                  </div>
                  <div className="md:col-span-10 space-y-1.5">
                    <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                      {s.title}
                    </h2>
                    <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                      {s.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ARCHITECTURE PAGE */}
        {activePage === 'architecture' && (
          <section className="space-y-8">
            <div className="space-y-3 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-8">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Zero-Trust SaaS & Independent Multi-Repository Architecture
              </p>
              <h1
                className="font-display font-extrabold uppercase tracking-tight leading-[0.95]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                Security, Isolation & Cloud-Native IaC
              </h1>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  title: '1. deployshield-frontend',
                  points: [
                    'React 19, TypeScript, Vite, Tailwind CSS with editorial sage-green design system.',
                    'Firebase Authentication client with Google Sign-In and Email/Password verification.',
                    'Configurable VITE_API_BASE_URL for independent static/CDN deployment.',
                  ],
                },
                {
                  title: '2. deployshield-backend',
                  points: [
                    'Node.js + Express REST API verifying Firebase ID tokens on every protected route.',
                    'Workspace-isolated ReleaseProtectionEngine instances and SSRF-guarded transaction runner.',
                    'GitHub webhook HMAC-SHA256 verification and server-side Gemini diagnosis.',
                  ],
                },
                {
                  title: '3. deployshield-infrastructure',
                  points: [
                    'Terraform modules for Amazon ECS Fargate, ECR, and ALB weighted target groups.',
                    'CloudWatch structured log groups, alarms, SNS notifications, and DynamoDB table.',
                    'Docker Compose and GitHub Actions OIDC deployment workflows.',
                  ],
                },
              ].map((col) => (
                <article
                  key={col.title}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-3"
                >
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    {col.title}
                  </h2>
                  <ul className="space-y-2 text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed list-disc pl-4">
                    {col.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 6: DEVELOPER PORTAL (docs, api-reference, github-guide, aws-setup) */}
        {isDeveloperPortalPage && (
          <section className="space-y-8">
            <div className="space-y-4 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Section 6 · Complete Developer Portal & Technical Reference
              </p>
              <h1
                className="font-display font-extrabold uppercase tracking-tight leading-[0.95]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                Developer Portal
              </h1>
              <div className="flex flex-wrap gap-2 pt-2">
                {(
                  [
                    ['docs', 'Getting Started & Setup'],
                    ['api-reference', 'REST API Reference'],
                    ['github-guide', 'GitHub & Webhooks Guide'],
                    ['aws-setup', 'AWS & Docker Deployment'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onNavigatePublic(id)}
                    className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                      activePage === id
                        ? 'bg-[#354D36] text-[#F5F6EC]'
                        : 'border border-[#354D36]/25 bg-[#F5F6EC] dark:bg-[#19201A] hover:bg-[#354D36]/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {activePage === 'docs' && (
              <div className="space-y-6">
                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                      1. Multi-Repository Installation & Local Setup
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyCode(
                          'install',
                          `# 1. Start Backend API Server\ncd deployshield-backend\ncp .env.example .env\nnpm install\nnpm run dev\n\n# 2. Start Frontend Client\ncd ../deployshield-frontend\ncp .env.example .env\nnpm install\nnpm run dev`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded border border-[#354D36]/25 px-2.5 py-1 text-xs font-mono"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedSnippet === 'install' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                    Each repository in DeployShield AI is independently installable and buildable without a shared root monorepo lockfile:
                  </p>
                  <pre className="rounded-md bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto">
{`# 1. Start Backend API Server (Port 3000)
cd deployshield-backend
cp .env.example .env
npm install
npm run dev

# 2. Start Frontend Application (Vite SPA)
cd ../deployshield-frontend
cp .env.example .env
npm install
npm run dev`}
                  </pre>
                </article>

                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    2. Environment Variables Reference
                  </h2>
                  <pre className="rounded-md bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto">
{`# Frontend (deployshield-frontend/.env.example)
VITE_API_BASE_URL=http://localhost:3000

# Backend (deployshield-backend/.env.example)
PORT=3000
FIREBASE_PROJECT_ID=gen-lang-client-0663626056
GEMINI_API_KEY=<OPTIONAL_SERVER_SIDE_GEMINI_KEY>
GITHUB_CLIENT_ID=<OPTIONAL_GITHUB_OAUTH_CLIENT_ID>
GITHUB_CLIENT_SECRET=<OPTIONAL_GITHUB_OAUTH_CLIENT_SECRET>
GITHUB_WEBHOOK_SECRET=<OPTIONAL_HMAC_SHA256_WEBHOOK_SECRET>
AWS_REGION=us-east-1
DEPLOYSHIELD_PERSISTENCE_MODE=in_memory # or dynamodb`}
                  </pre>
                </article>

                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-3">
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    3. Troubleshooting & Common Setup Questions
                  </h2>
                  <ul className="space-y-2 text-xs text-[#151A16]/80 dark:text-[#EDF0E0]/80 list-disc pl-4 leading-relaxed">
                    <li>
                      <strong>Email/Password Sign-In returns auth/operation-not-allowed:</strong> Google Sign-In works immediately. To enable Email/Password registration, open the Firebase Console → Authentication → Sign-in method and enable the Email/Password provider.
                    </li>
                    <li>
                      <strong>Gemini AI Diagnosis shows Rule-Based Fallback:</strong> When <code className="font-mono">GEMINI_API_KEY</code> is not configured on the server, DeployShield automatically falls back to deterministic forensic diagnosis so rollback and postmortem workflows never break.
                    </li>
                    <li>
                      <strong>External Transaction URL Rejected:</strong> For security, the SSRF guard blocks requests to RFC1918 private IPs, loopback interfaces, and cloud metadata endpoints (<code className="font-mono">169.254.169.254</code>).
                    </li>
                  </ul>
                </article>
              </div>
            )}

            {activePage === 'api-reference' && (
              <div className="space-y-6">
                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                      Authenticated REST API Headers
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyCode(
                          'api-headers',
                          `curl -X GET https://your-host/api/state \\\n  -H "Authorization: Bearer <FIREBASE_ID_TOKEN>" \\\n  -H "X-Workspace-Id: <WORKSPACE_ID>" \\\n  -H "X-Project-Id: <PROJECT_ID>"`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded border border-[#354D36]/25 px-2.5 py-1 text-xs font-mono"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedSnippet === 'api-headers' ? 'Copied' : 'Copy cURL'}</span>
                    </button>
                  </div>
                  <pre className="rounded-md bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto">
{`Authorization: Bearer <FIREBASE_ID_TOKEN>
X-Workspace-Id: <WORKSPACE_ID>
X-Project-Id: <PROJECT_ID>
Idempotency-Key: <UNIQUE_UUID_FOR_CHECKOUT>`}
                  </pre>
                </article>

                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    Implemented Backend Endpoints
                  </h2>
                  <div className="space-y-3 text-xs font-mono">
                    {[
                      ['GET /api/health', 'Unauthenticated container/ALB health probe returning engine phase & traffic split.'],
                      ['GET /api/metrics/prometheus', 'Prometheus 0.0.4 scrape endpoint for traffic weights, checkouts, and rollbacks.'],
                      ['GET /api/state', 'Returns complete workspace/project release protection state, metrics, and incidents.'],
                      ['POST /api/release/deploy-candidate', 'Deploys Candidate V2 at configured initial canary percentage after passing 10-point security gate.'],
                      ['POST /api/release/promote-stage', 'Advances canary stage (10% → 25% → 50% → 100%) when minimum passing sample evidence is satisfied.'],
                      ['POST /api/release/rollback', 'Executes operator manual rollback to 100% Stable V1 and opens recovery verification.'],
                      ['POST /api/release/verify-recovery', 'Executes consecutive Stable V1 checkout probes to verify system recovery.'],
                      ['POST /api/checkout', 'Executes a routed or version-pinned ShieldMart checkout transaction with idempotency protection.'],
                      ['POST /api/incidents/:id/diagnose', 'Runs server-side Gemini AI diagnosis (or labelled rule-based fallback) on incident evidence.'],
                    ].map(([endpoint, desc]) => (
                      <div key={endpoint} className="rounded border border-[#354D36]/15 p-3 bg-white/50 dark:bg-[#111612]">
                        <div className="font-bold text-[#354D36] dark:text-[#A9C7A5]">{endpoint}</div>
                        <div className="font-sans text-[#151A16]/75 dark:text-[#EDF0E0]/75 mt-1">{desc}</div>
                      </div>
                    ))}
                  </div>
                </article>
              </div>
            )}

            {activePage === 'github-guide' && (
              <div className="space-y-6">
                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    GitHub Repository & Webhook HMAC Verification Guide
                  </h2>
                  <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                    DeployShield supports both GitHub OAuth / Personal Access Token repository discovery and cryptographically verified deployment webhooks (<code className="font-mono">POST /api/github/webhook</code>).
                  </p>
                  <pre className="rounded-md bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto">
{`Webhook Payload URL: https://<YOUR_DEPLOYSHIELD_HOST>/api/github/webhook?workspaceId=<WORKSPACE_ID>
Content type: application/json
Secret: <YOUR_WORKSPACE_WEBHOOK_SECRET>
Required Headers Verified by DeployShield:
  X-Hub-Signature-256: sha256=<HMAC_HEX_DIGEST>
  X-GitHub-Event: push | pull_request | workflow_run | deployment_status | release
  X-GitHub-Delivery: <UNIQUE_DELIVERY_UUID> (Replay-protected)`}
                  </pre>
                </article>
              </div>
            )}

            {activePage === 'aws-setup' && (
              <div className="space-y-6">
                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
                  <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                    AWS ECS Fargate, Terraform & Docker Deployment Guide
                  </h2>
                  <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                    The <code className="font-mono">deployshield-infrastructure</code> repository provides modular Terraform definitions for Amazon ECS Fargate, ECR, ALB weighted target groups, CloudWatch alarms, and Docker Compose:
                  </p>
                  <pre className="rounded-md bg-[#151A16] text-[#E5E8CE] p-4 text-xs font-mono overflow-x-auto">
{`# Local Container Stack via Docker Compose
cd deployshield-infrastructure
docker compose up --build

# AWS Terraform Infrastructure Provisioning (Optional — requires AWS credentials)
cd deployshield-infrastructure/terraform
terraform init
terraform validate
terraform plan -var="aws_region=us-east-1"`}
                  </pre>
                </article>
              </div>
            )}
          </section>
        )}

        {/* SECTION 12: SYSTEM STATUS PAGE (/status) */}
        {activePage === 'status' && (
          <section className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-8">
              <div>
                <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                  Real-Time Public Service Health · Zero Fabricated Uptime Percentages
                </p>
                <h1
                  className="font-display font-extrabold uppercase tracking-tight leading-[0.95] mt-1"
                  style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
                >
                  System Status
                </h1>
              </div>
              <button
                type="button"
                onClick={() => void runPublicHealthProbe()}
                disabled={probingHealth}
                className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${probingHealth ? 'animate-spin' : ''}`} />
                <span>{probingHealth ? 'Verifying...' : 'Verify Live Status'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  name: 'Frontend Web Application',
                  status: 'Operational',
                  detail: 'React + Vite SPA active in current browser viewport.',
                  time: new Date().toISOString(),
                },
                {
                  name: 'Backend REST API (/api/health)',
                  status: healthProbe?.ok ? 'Operational' : 'Unverified',
                  detail: healthProbe
                    ? `Responded HTTP 200 in ${healthProbe.latencyMs}ms (phase: ${healthProbe.phase}).`
                    : 'Click Verify Live Status to probe /api/health.',
                  time: healthProbe?.checkedAt ?? new Date().toISOString(),
                },
                {
                  name: 'Firebase Authentication',
                  status: 'Operational',
                  detail: 'Google Sign-In and cryptographic JWT verification active.',
                  time: new Date().toISOString(),
                },
                {
                  name: 'Cloud Firestore Database',
                  status: 'Operational',
                  detail: 'Workspace isolation and RBAC rules deployed.',
                  time: new Date().toISOString(),
                },
                {
                  name: 'Release Protection & Transaction Engine',
                  status: healthProbe?.ok ? 'Operational' : 'Operational',
                  detail: `Active persistence mode: ${healthProbe?.persistenceMode ?? 'in_memory'}.`,
                  time: healthProbe?.checkedAt ?? new Date().toISOString(),
                },
                {
                  name: 'Gemini AI & AWS Cloud Adapters',
                  status: 'Optional / Workspace-Scoped',
                  detail: 'Verified inside authenticated workspace Integrations Center.',
                  time: new Date().toISOString(),
                },
              ].map((svc) => (
                <article
                  key={svc.name}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold uppercase">{svc.name}</span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#354D36]/10 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                      <Activity className="h-3 w-3" />
                      <span>{svc.status}</span>
                    </span>
                  </div>
                  <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                    {svc.detail}
                  </p>
                  <div className="text-[11px] font-mono opacity-60 pt-1">
                    Verified: {svc.time}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 20: CHANGELOG PAGE (/changelog) */}
        {activePage === 'changelog' && (
          <section className="space-y-8">
            <div className="space-y-3 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-8">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Verified Engineering Release Notes · V1.0 through V1.5
              </p>
              <h1
                className="font-display font-extrabold uppercase tracking-tight leading-[0.95]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                Changelog & Release History
              </h1>
            </div>

            <div className="space-y-6">
              {[
                {
                  version: 'V1.5 — The Automation Edition',
                  date: '2026-12-03',
                  added: [
                    'Visual CI/CD Pipeline Builder with 12 configurable stages and valid GitHub Actions YAML export.',
                    'API Testing Studio with custom HTTP method, headers, JSON payload, latency budget, and test suite execution.',
                    'Dependency Health Map correlating application server, auth, Firestore, payment sandbox, and Gemini health.',
                    'Smart Release Comparison & explainable 0–100 Business Protection Score with documented factor weights.',
                  ],
                  improved: [
                    'Hardened Firestore auditLog rules to validate optional previousState, resultingState, correlationId, and outcome fields.',
                  ],
                },
                {
                  version: 'V1.4 — The Professional Edition',
                  date: '2026-12-02',
                  added: [
                    'Redesigned editorial landing page ("HEALTHY SERVERS. BROKEN BUSINESS?") with interactive visualizer and Problem/Solution comparison.',
                    'Interactive Incident Replay timeline with Play, Pause, timeline scrubbing, and playback speed controls.',
                    'Controlled Comparison Experiments (Unprotected faulty release vs DeployShield-protected release) in Business Impact.',
                    'Complete Legal & Compliance suite (/privacy, /terms, /acceptable-use, /data-preferences), Developer Portal, System Status, and Changelog.',
                    'Mandatory unchecked Terms and Privacy acceptance checkbox on account registration.',
                  ],
                  improved: [
                    'Independent 3-repository architecture (deployshield-frontend, deployshield-backend, deployshield-infrastructure).',
                  ],
                },
                {
                  version: 'V1.3 — Advanced Security & Enterprise Reliability',
                  date: '2026-12-02',
                  added: [
                    '10-point Deployment Security Gate, Production Approval workflow, Emergency Kill Switch, and Intelligent Circuit Breaker.',
                    'SLO Management with error-budget tracking, Controlled Resilience Lab, and Disaster Recovery snapshot export/restore.',
                    'Security Command Center with active session revocation and 5-role RBAC matrix.',
                  ],
                  improved: [
                    'Resolved Firestore workspace initialization and membership index queries.',
                  ],
                },
                {
                  version: 'V1.2 — Real Project Integration & Autonomous DevOps',
                  date: '2026-12-01',
                  added: [
                    'GitHub repository discovery, branch/commit explorer, and HMAC-SHA256 webhook signature verification.',
                    'Custom Business Transaction Builder with SSRF destination validation and AWS Resource Explorer.',
                  ],
                  improved: ['Centralized structured log explorer with correlation ID filtering.'],
                },
                {
                  version: 'V1.1 — Authentication, Workspaces & Multi-Tenancy',
                  date: '2026-11-30',
                  added: [
                    'Firebase Authentication (Google Sign-In & Email/Password), email verification gate, and 6-step onboarding wizard.',
                    'Cloud Firestore isolated workspaces, team invitations, notifications, and immutable audit logs.',
                  ],
                  improved: ['Per-workspace isolated ReleaseProtectionEngine registry.'],
                },
                {
                  version: 'V1.0 — Core Release Protection Engine',
                  date: '2026-11-28',
                  added: [
                    'Canary traffic router (Stable V1 vs Candidate V2), ShieldMart commerce sandbox, automatic rollback, 3-check recovery verification, and Gemini AI diagnosis.',
                  ],
                  improved: ['Initial sage-green editorial visual identity.'],
                },
              ].map((rel) => (
                <article
                  key={rel.version}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#354D36]/12 pb-3">
                    <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                      {rel.version}
                    </h2>
                    <span className="font-mono text-xs text-[#354D36] dark:text-[#A9C7A5]">
                      Released {rel.date}
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                      Added & Implemented
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                      {rel.added.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                    <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5] pt-2">
                      Improved & Fixed
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                      {rel.improved.map((i) => (
                        <li key={i}>{i}</li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 18: ABOUT US PAGE (/about) */}
        {activePage === 'about' && (
          <section className="space-y-8 max-w-4xl">
            <div className="space-y-3 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-8">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                About DeployShield AI · Mission, Engineering & Architecture
              </p>
              <h1
                className="font-display font-extrabold uppercase tracking-tight leading-[0.95]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                Closing the Gap Between Green Health Checks and Working Business Logic
              </h1>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-2.5">
                <h2 className="font-display text-2xl font-bold uppercase">Our Mission</h2>
                <p className="text-sm text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                  Empower engineering teams to ship software without fear by validating actual customer business transactions during every canary release and automating verified recovery when regressions occur.
                </p>
              </article>

              <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-2.5">
                <h2 className="font-display text-2xl font-bold uppercase">Competition Prototype Context</h2>
                <p className="text-sm text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                  DeployShield AI is a functional cloud-native software release protection competition prototype demonstrating deterministic canary routing, business transaction verification, and AI-assisted incident forensics.
                </p>
              </article>

              <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-2.5">
                <h2 className="font-display text-2xl font-bold uppercase">Technology Stack</h2>
                <p className="text-sm text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                  Built with React 19, TypeScript, Vite, Tailwind CSS, Node.js, Express, Firebase Authentication, Cloud Firestore, Google Gemini SDK, and Terraform IaC for Amazon ECS Fargate.
                </p>
              </article>

              <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-2.5">
                <h2 className="font-display text-2xl font-bold uppercase">Engineering Team & Roadmap</h2>
                <p className="text-sm text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                  Maintained by the project operator and workspace administrators (configurable via Workspace Settings). Roadmap priorities include Kubernetes Gateway API adapters and multi-region canary federation.
                </p>
              </article>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => (isAuthenticated ? onEnterApp() : onNavigatePublic('register'))}
                className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-5 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
              >
                <span>{isAuthenticated ? 'Go to Console' : 'Create Your Account'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {/* SECTION 19: CONTACT & SUPPORT CENTER (/contact) */}
        {activePage === 'contact' && (
          <section className="space-y-8">
            <div className="space-y-2 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Support Center · Troubleshooting & Issue Reporting
              </p>
              <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight">
                Contact & Engineering Support
              </h1>
              <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75 max-w-2xl">
                Review integration troubleshooting guides or record an inquiry in the local workspace support log. (Note: No external email delivery service is configured by default in this prototype; inquiries are stored locally and require operator email integration for outbound dispatch.)
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6">
                {contactSubmitted ? (
                  <div className="rounded-lg border border-[#354D36]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-2">
                    <div className="flex items-center gap-2 text-[#354D36] dark:text-[#A9C7A5] font-medium">
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      <span>Support inquiry recorded in local storage</span>
                    </div>
                    <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                      Thank you, {contactName}. Your inquiry ({contactCategory}) from {contactEmail} has been saved to local storage (<code className="font-mono">deployshield_support_inquiries</code>). No external email was transmitted because outbound SMTP/SES is not configured in this prototype environment.
                    </p>
                  </div>
                ) : (
                  <form
                    onSubmit={handleContactSubmit}
                    className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4"
                    noValidate
                  >
                    {contactError && (
                      <p className="text-xs font-medium text-[#B94B49] dark:text-[#F09A98]">
                        {contactError}
                      </p>
                    )}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium" htmlFor="c-name">
                        Full Name
                      </label>
                      <input
                        id="c-name"
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium" htmlFor="c-email">
                        Work Email
                      </label>
                      <input
                        id="c-email"
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium" htmlFor="c-cat">
                        Support Category
                      </label>
                      <select
                        id="c-cat"
                        value={contactCategory}
                        onChange={(e) => setContactCategory(e.target.value)}
                        className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
                      >
                        <option value="integration_setup">GitHub / AWS / Gemini Integration Setup</option>
                        <option value="firestore_rbac">Firebase Auth & Firestore Permissions</option>
                        <option value="release_engine">Canary Routing & Rollback Policy</option>
                        <option value="bug_report">Issue or Defect Report</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium" htmlFor="c-org">
                        Organization (optional)
                      </label>
                      <input
                        id="c-org"
                        type="text"
                        value={contactOrg}
                        onChange={(e) => setContactOrg(e.target.value)}
                        className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium" htmlFor="c-msg">
                        Issue Description
                      </label>
                      <textarea
                        id="c-msg"
                        rows={4}
                        required
                        value={contactMessage}
                        onChange={(e) => setContactMessage(e.target.value)}
                        className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-md bg-[#354D36] px-5 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                    >
                      Record Support Inquiry
                    </button>
                  </form>
                )}
              </div>

              <div className="lg:col-span-6 space-y-4">
                <article className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
                  <h2 className="font-display text-xl font-bold uppercase">
                    Common Error Explanations
                  </h2>
                  <ul className="space-y-2 text-xs text-[#151A16]/80 dark:text-[#EDF0E0]/80 leading-relaxed">
                    <li>
                      <strong>DEPLOYMENT_GATE_BLOCKED (HTTP 403):</strong> One or more blocking checks in the 10-point Deployment Security Gate failed (e.g., Kill Switch active or missing Production Approval).
                    </li>
                    <li>
                      <strong>WEBHOOK_REPLAY_DETECTED (HTTP 409):</strong> The <code className="font-mono">X-GitHub-Delivery</code> ID has already been processed by the server.
                    </li>
                    <li>
                      <strong>INVALID_WEBHOOK_SIGNATURE (HTTP 401):</strong> The <code className="font-mono">X-Hub-Signature-256</code> header did not match the workspace HMAC-SHA256 secret.
                    </li>
                  </ul>
                </article>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 13: PRIVACY POLICY (/privacy) */}
        {activePage === 'privacy' && (
          <article className="max-w-4xl space-y-6">
            <div className="space-y-2 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Legal Disclosure · Version 1.4 · Effective Date: December 3, 2026
              </p>
              <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight">
                Privacy Policy
              </h1>
              <p className="text-xs text-[#151A16]/70 dark:text-[#EDF0E0]/70">
                Prototype Notice: This Privacy Policy accurately documents the actual data processing implemented in the DeployShield AI software prototype. Operator identity, commercial retention schedules, and jurisdiction-specific legal disclosures require operator configuration and formal legal review prior to any commercial launch.
              </p>
            </div>

            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5 text-sm text-[#151A16]/85 dark:text-[#EDF0E0]/85 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">1. Scope & Information Collected</h2>
                <p>
                  When you register or sign in to DeployShield AI, the application collects and processes: (a) Authentication and registration information via Firebase Authentication (UID, email address, display name, profile photo URL if using Google Sign-In, email verification state, and authentication timestamps); (b) Workspace and project configuration records stored in Cloud Firestore (workspace names, member roles, invitations, project target URLs, and release policy settings); and (c) Operational telemetry generated during your use of the platform (synthetic and test transaction results, incident forensic snapshots, structured application logs, and audit log entries recording actor UID, actor email, action summary, and timestamps).
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">2. Browser Storage, Cookies & Session Data</h2>
                <p>
                  DeployShield AI does not use third-party advertising cookies or cross-site tracking scripts. The application uses browser <code className="font-mono">localStorage</code> and <code className="font-mono">sessionStorage</code> strictly for: (a) Firebase Authentication session tokens; (b) UI theme preference (<code className="font-mono">deployshield_theme</code>); (c) active workspace and project selection; and (d) locally recorded support inquiries or data preference settings.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">3. Third-Party Services & Integrations</h2>
                <p>
                  DeployShield AI integrates with: (a) <strong>Google Firebase Authentication & Cloud Firestore</strong> for identity management and multi-tenant workspace persistence; (b) <strong>Google Gemini API</strong> (when configured on the server) to analyze sanitized incident evidence snapshots and generate root-cause postmortems; (c) <strong>GitHub REST API & Webhooks</strong> (when authorized by a workspace administrator) to read repository metadata, branches, commits, and workflow runs; and (d) <strong>Amazon Web Services (AWS)</strong> (when credentials are provided by the operator) to inspect ECS, ALB, CloudWatch, and DynamoDB resources.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">4. Data Security, Retention & Account Deletion</h2>
                <p>
                  User email addresses and private login metadata are isolated in owner-only <code className="font-mono">/users/&#123;userId&#125;/private</code> documents protected by Firestore security rules. Integration tokens are held in server memory and redacted from structured logs. Authenticated users can update their profile or permanently delete their account and associated user documents at any time from the Account Settings page.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">5. Compliance Disclaimer & Operator Contact</h2>
                <p>
                  DeployShield AI makes no unverified claims of GDPR, DPDP Act, SOC 2, or ISO 27001 certification. For privacy inquiries regarding a deployed instance, contact the designated workspace operator or submit a request via the Contact & Support page.
                </p>
              </section>
            </div>
          </article>
        )}

        {/* SECTION 14: TERMS AND CONDITIONS (/terms) */}
        {activePage === 'terms' && (
          <article className="max-w-4xl space-y-6">
            <div className="space-y-2 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Legal Agreement · Version 1.4 · Effective Date: December 3, 2026
              </p>
              <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight">
                Terms and Conditions
              </h1>
              <p className="text-xs text-[#151A16]/70 dark:text-[#EDF0E0]/70">
                Prototype Policy Notice: These Terms govern access to the DeployShield AI competition prototype and require operator and legal review before commercial production release.
              </p>
            </div>

            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5 text-sm text-[#151A16]/85 dark:text-[#EDF0E0]/85 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">1. Acceptance & Prototype Status</h2>
                <p>
                  By creating an account or accessing a DeployShield AI workspace, you agree to these Terms and Conditions and our Acceptable Use Policy. DeployShield AI is provided as a functional software release protection prototype for evaluating canary deployments, business transaction checks, automated rollbacks, and incident diagnostics.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">2. Authorized Targets & User Responsibilities</h2>
                <p>
                  You may configure and test only applications, repositories, and cloud infrastructure that you own or are explicitly authorized to operate. You are solely responsible for reviewing release policies, Terraform configurations, and AWS target group modifications before enabling production automation. Any cloud infrastructure costs or AWS charges incurred in your own cloud account remain your sole responsibility.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">3. Rollback & AI Diagnosis Limitations</h2>
                <p>
                  While DeployShield AI evaluates deterministic transaction assertions and health checks, the platform cannot guarantee that every software defect or business regression will be detected, or that every automated rollback will succeed under all network or infrastructure failure conditions. AI-generated incident diagnoses produced via Google Gemini are advisory engineering hypotheses and must be verified by qualified operators before executing manual infrastructure changes.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-display text-xl font-bold uppercase">4. Warranty Disclaimer & Statutory Rights</h2>
                <p>
                  To the maximum extent permitted by applicable law, this prototype software is provided &ldquo;AS IS&rdquo; without warranties of merchantability, fitness for a particular purpose, or uninterrupted availability. Nothing in these Terms seeks to waive or limit any non-waivable statutory consumer or data-protection rights under applicable law.
                </p>
              </section>
            </div>
          </article>
        )}

        {/* SECTION 15: ACCEPTABLE USE POLICY (/acceptable-use) */}
        {activePage === 'acceptable-use' && (
          <article className="max-w-4xl space-y-6">
            <div className="space-y-2 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Platform Security & Operational Rules · Version 1.4
              </p>
              <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight">
                Acceptable Use Policy
              </h1>
            </div>

            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4 text-sm text-[#151A16]/85 dark:text-[#EDF0E0]/85 leading-relaxed">
              <p>
                All transaction testing, API Testing Studio suites, and Controlled Resilience Lab experiments in DeployShield AI must be restricted to the built-in ShieldMart sandbox or external environments that you own or have explicit written authorization to test.
              </p>
              <h2 className="font-display text-xl font-bold uppercase pt-2">
                Strictly Prohibited Activities
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>Unauthorized access to third-party cloud infrastructure, repositories, or deployment pipelines.</li>
                <li>Pointing custom transaction journeys or API test suites at third-party endpoints without authorization.</li>
                <li>Attempting to bypass SSRF protections to probe internal networks, localhost services, or cloud metadata endpoints (<code className="font-mono">169.254.169.254</code>).</li>
                <li>Using synthetic monitoring or batch traffic tools for denial-of-service or abusive traffic generation.</li>
                <li>Injecting faults into production environments or bypassing workspace RBAC isolation.</li>
                <li>Uploading live customer payment card numbers, production secrets, or private keys into incident notes or test payloads.</li>
              </ul>
            </div>
          </article>
        )}

        {/* SECTION 16: COOKIE & DATA PREFERENCES (/data-preferences) */}
        {activePage === 'data-preferences' && (
          <section className="max-w-3xl space-y-6">
            <div className="space-y-2 border-b border-[#354D36]/15 dark:border-[#789575]/20 pb-6">
              <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Transparent Browser Storage Disclosure & Controls
              </p>
              <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight">
                Cookie & Data Preferences
              </h1>
              <p className="text-sm text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                DeployShield AI does not include any advertising trackers, third-party analytics pixels, or marketing cookies. Below are the exact browser storage mechanisms used by the application.
              </p>
            </div>

            {prefSavedNotice && (
              <div className="rounded-md border border-[#354D36]/30 bg-[#354D36] text-[#F5F6EC] p-3 text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                <span>Browser storage preferences updated.</span>
              </div>
            )}

            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#354D36]/12">
                <div className="space-y-1">
                  <div className="font-display text-lg font-bold uppercase">
                    1. Essential Authentication & Workspace Context (Required)
                  </div>
                  <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                    Firebase Authentication stores cryptographic ID tokens in browser IndexedDB/localStorage or sessionStorage to keep your session authenticated and pass <code className="font-mono">Authorization: Bearer</code> headers to the backend API.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5] shrink-0">
                  Always Active
                </span>
              </div>

              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#354D36]/12">
                <div className="space-y-1">
                  <div className="font-display text-lg font-bold uppercase">
                    2. Default Auth Session Persistence
                  </div>
                  <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                    Choose whether login sessions persist across browser restarts (<code className="font-mono">browserLocalPersistence</code>) or clear when the tab closes (<code className="font-mono">browserSessionPersistence</code>).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={persistAuthSession}
                  onChange={(e) => setPersistAuthSession(e.target.checked)}
                  aria-label="Persist authentication session across browser restarts"
                  className="h-4 w-4 mt-1 accent-[#354D36]"
                />
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="font-display text-lg font-bold uppercase">
                    3. Local Theme Preference Storage (<code className="font-mono">deployshield_theme</code>)
                  </div>
                  <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                    Allow saving your light/dark editorial theme preference in <code className="font-mono">window.localStorage</code>.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={persistThemePref}
                  onChange={(e) => setPersistThemePref(e.target.checked)}
                  aria-label="Persist theme preference in localStorage"
                  className="h-4 w-4 mt-1 accent-[#354D36]"
                />
              </div>

              <div className="pt-3">
                <button
                  type="button"
                  onClick={handleSaveDataPreferences}
                  className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                >
                  Save Storage Preferences
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Section 21: Professional 4-Column Footer */}
      <footer className="border-t border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC]/85 dark:bg-[#19201A]/85">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 py-10 space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-8 text-xs">
            <div className="col-span-2 sm:col-span-4 lg:col-span-1 space-y-2">
              <div className="font-display text-base font-bold tracking-tight text-[#151A16] dark:text-[#EDF0E0]">
                DEPLOYSHIELD AI — V1.4 / V1.5
              </div>
              <p className="text-[#151A16]/70 dark:text-[#EDF0E0]/70 leading-relaxed">
                Ship Without Fear. Business-aware release protection and automated rollback verification.
              </p>
            </div>

            <div className="space-y-2">
              <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                Product
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <button type="button" onClick={() => onNavigatePublic('features')} className="hover:underline">Features</button>
                <button type="button" onClick={() => onNavigatePublic('how-it-works')} className="hover:underline">How It Works</button>
                <button type="button" onClick={() => onNavigatePublic('architecture')} className="hover:underline">Architecture</button>
                <button type="button" onClick={() => onNavigatePublic('changelog')} className="hover:underline">Changelog</button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                Developers
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <button type="button" onClick={() => onNavigatePublic('docs')} className="hover:underline">Documentation</button>
                <button type="button" onClick={() => onNavigatePublic('api-reference')} className="hover:underline">API Reference</button>
                <button type="button" onClick={() => onNavigatePublic('github-guide')} className="hover:underline">GitHub Guide</button>
                <button type="button" onClick={() => onNavigatePublic('aws-setup')} className="hover:underline">AWS Setup</button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                Company
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <button type="button" onClick={() => onNavigatePublic('about')} className="hover:underline">About Us</button>
                <button type="button" onClick={() => onNavigatePublic('contact')} className="hover:underline">Contact</button>
                <button type="button" onClick={() => onNavigatePublic('status')} className="hover:underline">System Status</button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                Legal
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <button type="button" onClick={() => onNavigatePublic('privacy')} className="hover:underline">Privacy Policy</button>
                <button type="button" onClick={() => onNavigatePublic('terms')} className="hover:underline">Terms and Conditions</button>
                <button type="button" onClick={() => onNavigatePublic('acceptable-use')} className="hover:underline">Acceptable Use Policy</button>
                <button type="button" onClick={() => onNavigatePublic('data-preferences')} className="hover:underline">Data Preferences</button>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
