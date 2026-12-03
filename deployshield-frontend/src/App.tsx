import {ResetPassword} from './pages/ResetPassword';
import {appPage} from './lib/routes';
import {TermsAcceptance} from './pages/TermsAcceptance';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AccessDenied403View, NotFound404View } from './components/StatusPages';
import { AuthWorkspaceProvider, useAuthWorkspace } from './context/AuthWorkspaceContext';
import { identityConfigured } from './lib/identity';
import { api, ApiError, type SideBySideComparisonResponse } from './lib/api';
import { createWorkspaceNotification, recordAuditLog } from './lib/firestoreService';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AuthSplitScreen, EmailVerificationGate } from './pages/AuthPages';
import { AwsResourceExplorerPage } from './pages/AwsResourceExplorerPage';
import {
  AiDiagnosisPage,
  ArchitectureExplorerPage,
  LiveTrafficPage,
  PolicyManagementPage,
} from './pages/FocusedOpsPages';
import { IntegrationStatusPage } from './pages/IntegrationStatusPage';
import { LandingPage } from './pages/LandingPage';
import { NotificationsPage } from './pages/NotificationsPage';
import {
  BusinessImpactPage,
  LogExplorerPage,
} from './pages/ObservabilityAndImpactPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { OverviewPage } from './pages/OverviewPage';
import { ReleaseCenterPage } from './pages/ReleaseCenterPage';
import {
  DeploymentApprovalsPage,
  SecurityCenterPage,
} from './pages/SecurityAndApprovalsPages';
import { ShieldMartPage, type CartEntry } from './pages/ShieldMartPage';
import {
  ResilienceLabPage,
  SloManagementPage,
} from './pages/SloAndResiliencePages';
import { TeamManagementPage } from './pages/TeamManagementPage';
import { TransactionLabPage } from './pages/TransactionLabPage';
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage';
import { PipelineBuilderPage } from './pages/PipelineBuilderPage';
import { ApiTestingStudioPage } from './pages/ApiTestingStudioPage';
import { DependencyHealthMapPage } from './pages/DependencyHealthMapPage';
import { SmartReleaseComparisonPage } from './pages/SmartReleaseComparisonPage';
import type {
  AppPageId,
  CandidateFaultMode,
  CheckoutExecutionResponse,
  GuidedDrillResponse,
  PublicPageId,
  ReleasePolicy,
  SystemState,
} from './types';

const PublicSitePage = lazy(() => import('./pages/PublicSitePages').then(module => ({ default: module.PublicSitePage })));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage').then(module => ({ default: module.ProjectsPage })));
const IncidentCenterPage = lazy(() => import('./pages/IncidentCenterPage').then(module => ({ default: module.IncidentCenterPage })));
const TransactionBuilderPage = lazy(() => import('./pages/TransactionBuilderPage').then(module => ({ default: module.TransactionBuilderPage })));
const RepositoryExplorerPage = lazy(() => import('./pages/RepositoryExplorerPage').then(module => ({ default: module.RepositoryExplorerPage })));
const PresentationMode = lazy(() => import('./components/PresentationMode').then(module => ({ default: module.PresentationMode })));

const publicPaths: PublicPageId[] = ['evaluate', 'features', 'how-it-works', 'architecture', 'docs', 'api-reference', 'github-guide', 'aws-setup', 'about', 'contact', 'status', 'changelog', 'privacy', 'terms', 'acceptable-use', 'data-preferences', 'login', 'register', 'forgot-password'];
function currentPublicPage(): PublicPageId {
  const path = window.location.pathname.replace(/\/$/, '');
  if (!path || appPage(path)) return 'home';
  if (path === '/signup') return 'register';
  const page = path.slice(1) as PublicPageId;
  return publicPaths.includes(page) ? page : 'not-found';
}

function DeployShieldMain() {
  const {
    firebaseUser,
    authReady,
    profile,
    memberships,
    activeWorkspaceId,
    activeProjectId,
    myRole,
    canEditReleases,
    workspaceLoading,
    resolvedTheme,
    setThemePreference,
    reloadFirebaseUser,
    logout,
    toasts,
    pushToast,
    dismissToast,
  } = useAuthWorkspace();

  const [viewMode, setViewMode] = useState<'public' | 'app'>(() => appPage(location.pathname) ? 'app' : 'public');
  const [publicPage, updatePublicPage] = useState<PublicPageId>(currentPublicPage);
  const setPublicPage = (page: PublicPageId) => {
    const guides: Partial<Record<PublicPageId, string>> = { docs: '', 'api-reference': 'api_reference.html', 'aws-setup': 'aws_integration.html', 'github-guide': 'devops_pipeline.html' };
    if (page in guides) { window.location.assign('/docs/' + guides[page]); return; }
    const url = page === 'home' ? '/' : '/' + page;
    if (window.location.pathname !== url) window.history.pushState({}, '', url);
    updatePublicPage(page);
  };
  useEffect(() => {
    const restore = () => { const page = appPage(location.pathname); updatePublicPage(currentPublicPage()); changeActivePage(page ?? 'overview'); setViewMode(page ? 'app' : 'public'); };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const [activePage, changeActivePage] = useState<AppPageId>(() => appPage(location.pathname) ?? 'overview');
  const setActivePage = (page: AppPageId) => {
    if (location.pathname !== '/app/' + page) history.pushState({}, '', '/app/' + page);
    changeActivePage(page);
  };
  const enterAfterLogin = () => {
    const page = appPage(new URLSearchParams(location.search).get('next') ?? '') ?? 'overview';
    history.replaceState({}, '', '/app/' + page);
    changeActivePage(page); updatePublicPage('home'); setViewMode('app'); window.dispatchEvent(new PopStateEvent('popstate'));
  };
  useEffect(() => {
    if (authReady && !firebaseUser && appPage(location.pathname)) {
      history.replaceState({}, '', '/login?next=' + encodeURIComponent(location.pathname));
      updatePublicPage('login'); setViewMode('public');
    }
  }, [authReady, firebaseUser, viewMode, publicPage]);
  const [presentationOpen, setPresentationOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [forbiddenRoleRequired, setForbiddenRoleRequired] = useState<string | null>(null);

  const [state, setState] = useState<SystemState | null>(null);
  const [stateLoading, setStateLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [lastDrill, setLastDrill] = useState<GuidedDrillResponse | null>(null);
  const [lastLabResult, setLastLabResult] = useState<CheckoutExecutionResponse | null>(null);
  const [lastComparison, setLastComparison] =
    useState<SideBySideComparisonResponse | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  const [cart, setCart] = useState<CartEntry[]>([
    { productId: 'prod-kettle-01', quantity: 1 },
  ]);

  const isVerifiedAuthenticated = Boolean(firebaseUser && firebaseUser.emailVerified);
  const needsOnboarding =
    isVerifiedAuthenticated &&
    profile !== null &&
    (!profile.onboardingCompleted || memberships.length === 0);

  // Automatically enter workspace console once signed in & verified
  useEffect(() => {
    if (firebaseUser && (publicPage === 'login' || publicPage === 'register')) {
      enterAfterLogin();
    }
  }, [firebaseUser, publicPage]);

  // Global keyboard shortcuts (Cmd/Ctrl+K command palette, Shift+D theme switch)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (isVerifiedAuthenticated && !needsOnboarding) {
          e.preventDefault();
          setCommandPaletteOpen((prev) => !prev);
        }
      } else if (
        e.shiftKey &&
        e.key.toLowerCase() === 'd' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        void setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVerifiedAuthenticated, needsOnboarding, resolvedTheme, setThemePreference]);

  const loadState = useCallback(async () => {
    if (!isVerifiedAuthenticated || !activeWorkspaceId) {
      setState(null);
      return;
    }
    setStateLoading(true);
    try {
      const next = await api.getState();
      setState(next);
      setActionError(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to load workspace protection state.'
      );
    } finally {
      setStateLoading(false);
    }
  }, [isVerifiedAuthenticated, activeWorkspaceId]);

  useEffect(() => {
    if (isVerifiedAuthenticated && activeWorkspaceId) {
      void loadState();
    } else {
      setState(null);
    }
  }, [isVerifiedAuthenticated, activeWorkspaceId, activeProjectId, loadState]);

  // Poll live telemetry gently while server-side synthetic canary monitor is active
  useEffect(() => {
    if (!isVerifiedAuthenticated || !activeWorkspaceId || !state?.syntheticMonitor.active) return;
    const timer = window.setInterval(() => {
      void loadState();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [isVerifiedAuthenticated, activeWorkspaceId, state?.syntheticMonitor.active, loadState]);

  const emitWorkspaceTelemetry = useCallback(
    async (opts: {
      notif?: {
        type:
          | 'deployment_started'
          | 'deployment_promoted'
          | 'transaction_failed'
          | 'auto_rollback'
          | 'recovery_verified'
          | 'incident_escalated';
        severity: 'info' | 'success' | 'warning' | 'error';
        title: string;
        message: string;
      };
      audit?: {
        action:
          | 'policy_changed'
          | 'release_initiated'
          | 'stage_promoted'
          | 'manual_rollback'
          | 'auto_rollback'
          | 'recovery_verified';
        summary: string;
        resourceId?: string;
      };
    }) => {
      if (!activeWorkspaceId) return;
      if (opts.notif) {
        await createWorkspaceNotification({
          workspaceId: activeWorkspaceId,
          projectId: activeProjectId ?? undefined,
          ...opts.notif,
        }).catch(() => undefined);
      }
      if (opts.audit) {
        await recordAuditLog({
          workspaceId: activeWorkspaceId,
          projectId: activeProjectId ?? undefined,
          ...opts.audit,
        }).catch(() => undefined);
      }
    },
    [activeWorkspaceId, activeProjectId]
  );

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    setActionError(null);
    setForbiddenRoleRequired(null);
    try {
      await fn();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbiddenRoleRequired('developer');
      }
      const message = err instanceof Error ? err.message : 'Action failed.';
      setActionError(message);
      pushToast({ title: 'Operation blocked', description: message, variant: 'error' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleEnterWorkspace = (page?: AppPageId) => {
    if (!firebaseUser) {
      setPublicPage('login');
      setViewMode('public');
      return;
    }
    setActivePage(page ?? 'overview');
    setForbiddenRoleRequired(null);
    setViewMode('app');
  };

  const handleOpenPresentation = () => {
    if (!isVerifiedAuthenticated) {
      setPublicPage('login');
      setViewMode('public');
      pushToast({
        title: 'Sign in required',
        description: 'Only authenticated workspace members can launch live presentation mode.',
        variant: 'info',
      });
      return;
    }
    if (!canEditReleases) {
      pushToast({
        title: 'Developer role required',
        description: 'Presentation mode executes live canary & rollback drills.',
        variant: 'warning',
      });
      return;
    }
    setPresentationOpen(true);
  };

  const handleOpenIncidentFromPresentation = (incidentId: string) => {
    setSelectedIncidentId(incidentId);
    setPresentationOpen(false);
    setViewMode('app');
    setActivePage('incidents');
  };

  const handleDeployCandidate = (faultMode?: CandidateFaultMode) => {
    void runAction('deploy', async () => {
      const { state: next } = await api.deployCandidate(faultMode);
      setState(next);
      pushToast({
        title: 'Candidate V2 deployed',
        description: `Canary active at ${next.traffic.candidatePercent}% traffic.`,
        variant: 'info',
      });
      await emitWorkspaceTelemetry({
        notif: {
          type: 'deployment_started',
          severity: 'info',
          title: 'Canary Deployment Started',
          message: `Candidate V2 started at ${next.traffic.candidatePercent}% traffic (fault mode: ${next.candidateFaultMode}).`,
        },
        audit: {
          action: 'release_initiated',
          summary: `Deployed Candidate V2 at ${next.traffic.candidatePercent}% canary traffic.`,
        },
      });
    });
  };

  const handleUpdateTraffic = (candidatePercent: number) => {
    void runAction('traffic', async () => {
      const { state: next } = await api.updateTraffic(candidatePercent);
      setState(next);
    });
  };

  const handlePromoteStage = () => {
    void runAction('promote', async () => {
      const res = await api.promoteCandidateStage();
      setState(res.state);
      pushToast({
        title: `Promoted to ${res.promotedToPercent}%`,
        description: 'Evidence gate passed with zero candidate failures.',
        variant: 'success',
      });
      await emitWorkspaceTelemetry({
        notif: {
          type: 'deployment_promoted',
          severity: 'success',
          title: `Canary Promoted to ${res.promotedToPercent}%`,
          message: `Candidate V2 advanced to ${res.promotedToPercent}% traffic after passing stage sample verification.`,
        },
        audit: {
          action: 'stage_promoted',
          summary: `Promoted Candidate V2 stage to ${res.promotedToPercent}%.`,
        },
      });
    });
  };

  const handleRunSyntheticTick = () => {
    void runAction('synthetic-tick', async () => {
      const res = await api.runSyntheticTick();
      setState(res.state);
      if (res.result?.autoRollbackTriggered) {
        await emitWorkspaceTelemetry({
          notif: {
            type: 'auto_rollback',
            severity: 'error',
            title: 'Automatic Rollback Initiated',
            message: 'Synthetic canary probe triggered automatic rollback to 100% Stable V1.',
          },
          audit: {
            action: 'auto_rollback',
            resourceId: res.result.triggeredIncidentId ?? undefined,
            summary: 'Automatic rollback to 100% Stable V1 triggered by synthetic canary failure.',
          },
        });
      }
    });
  };

  const handleUpdatePolicy = (policy: Partial<ReleasePolicy>) => {
    void runAction('policy', async () => {
      const { state: next } = await api.updatePolicy(policy);
      setState(next);
      pushToast({ title: 'Release policy updated', variant: 'success' });
      await emitWorkspaceTelemetry({
        audit: {
          action: 'policy_changed',
          summary: `Updated release policy (canary ${next.policy.initialCanaryPercent}%, threshold ${next.policy.consecutiveFailureThreshold} failures).`,
        },
      });
    });
  };

  const handleSetFaultMode = (faultMode: CandidateFaultMode) => {
    void runAction('fault-mode', async () => {
      const { state: next } = await api.setFaultMode(faultMode);
      setState(next);
      pushToast({
        title: 'Candidate V2 mode updated',
        description: `Fault mode set to ${faultMode}.`,
        variant: 'info',
      });
    });
  };

  const handleManualRollback = () => {
    if (!window.confirm('Restore 100% stable ShieldMart traffic and verify recovery?')) return;
    void runAction('rollback', async () => {
      const { state: next } = await api.manualRollback();
      setState(next);
      pushToast({
        title: 'Manual rollback executed',
        description: 'Restored 100% traffic to Stable V1.',
        variant: 'warning',
      });
      await emitWorkspaceTelemetry({
        notif: {
          type: 'auto_rollback',
          severity: 'warning',
          title: 'Manual Rollback Executed',
          message: 'Restored 100% traffic to Stable V1 and opened recovery verification.',
        },
        audit: {
          action: 'manual_rollback',
          resourceId: next.activeIncidentId ?? undefined,
          summary: 'Executed manual rollback to 100% Stable V1.',
        },
      });
    });
  };

  const handleVerifyRecovery = () => {
    void runAction('verify-recovery', async () => {
      const res = await api.verifyRecovery();
      setState(res.state);
      if (res.recoveryCompleted) {
        pushToast({
          title: 'Recovery verified',
          description: 'Passing Stable V1 orders confirmed full recovery.',
          variant: 'success',
        });
        await emitWorkspaceTelemetry({
          notif: {
            type: 'recovery_verified',
            severity: 'success',
            title: 'Stable V1 Recovery Verified',
            message: `Completed ${res.state.recoveryRequiredCount} passing Stable V1 transactions.`,
          },
          audit: {
            action: 'recovery_verified',
            summary: 'Verified system recovery on Stable V1.',
          },
        });
      }
    });
  };

  const handleResetSession = () => {
    void runAction('reset', async () => {
      const { state: next } = await api.resetSession();
      setState(next);
      setLastDrill(null);
      setLastLabResult(null);
      setLastComparison(null);
      setSelectedIncidentId(null);
      pushToast({ title: 'Project engine reset to baseline', variant: 'info' });
    });
  };

  const handleRunHealthCheck = (version: 'v1' | 'v2' | 'both') => {
    void runAction('health', async () => {
      const res = await api.runHealthCheck(version);
      setState(res.state);
    });
  };

  const handleRunLabCheckout = (targetVersion: 'auto' | 'v1' | 'v2', productId: string) => {
    void runAction('lab-checkout', async () => {
      const res = await api.runLabCheckout({
        targetVersion,
        items: [{ productId, quantity: 1 }],
      });
      setLastLabResult(res);
      setState(res.state);
      if (!res.request.success) {
        await emitWorkspaceTelemetry({
          notif: {
            type: 'transaction_failed',
            severity: 'warning',
            title: `Checkout Failed on ${res.request.version.toUpperCase()}`,
            message: res.request.errorMessage ?? 'Business transaction check failed.',
          },
        });
      }
      if (res.autoRollbackTriggered) {
        await emitWorkspaceTelemetry({
          notif: {
            type: 'auto_rollback',
            severity: 'error',
            title: 'Automatic Rollback Triggered',
            message: 'Consecutive Candidate V2 checkout failures triggered automatic rollback to 100% V1.',
          },
          audit: {
            action: 'auto_rollback',
            resourceId: res.triggeredIncidentId ?? undefined,
            summary: 'Automatic rollback triggered after consecutive Candidate V2 failures.',
          },
        });
      }
    });
  };

  const handleRunSideBySideCompare = (productId: string) => {
    void runAction('compare', async () => {
      const res = await api.runSideBySideCompare(productId);
      setLastComparison(res);
      setLastLabResult(res.v2Checkout);
      setState(res.state);
    });
  };

  const handleRunBatchTraffic = (count: number) => {
    void runAction('batch', async () => {
      const res = await api.runBatchTraffic(count);
      setState(res.state);
      if (res.autoRollbackTriggered) {
        await emitWorkspaceTelemetry({
          notif: {
            type: 'auto_rollback',
            severity: 'error',
            title: 'Automatic Rollback Triggered on Batch Traffic',
            message: 'Restored 100% Stable V1 traffic after consecutive candidate failures.',
          },
          audit: {
            action: 'auto_rollback',
            resourceId: res.triggeredIncidentId ?? undefined,
            summary: 'Automatic rollback triggered during batch traffic test.',
          },
        });
      }
    });
  };

  const handleRunGuidedDrill = () => {
    void runAction('guided-drill', async () => {
      const res = await api.runGuidedDrill();
      setLastDrill(res);
      setState(res.state);
      if (res.incidentId) {
        setSelectedIncidentId(res.incidentId);
      }
      pushToast({
        title: 'Protection drill completed',
        description: 'Canary failure detected, rolled back to 100% V1, and recovery verified.',
        variant: 'success',
      });
      await emitWorkspaceTelemetry({
        notif: {
          type: 'recovery_verified',
          severity: 'success',
          title: 'Protection Drill Verified Recovery',
          message: `Incident ${res.incidentId ?? ''} rolled back and verified on Stable V1.`,
        },
        audit: {
          action: 'auto_rollback',
          resourceId: res.incidentId ?? undefined,
          summary: 'Executed full protection drill (canary -> auto-rollback -> verified recovery).',
        },
      });
    });
  };

  const handleDiagnoseIncident = (incidentId: string) => {
    void runAction('diagnose', async () => {
      const res = await api.diagnoseIncident(incidentId);
      setState(res.state);
      pushToast({
        title: 'Incident diagnosis complete',
        description: `Generated via ${res.diagnosis.source}.`,
        variant: 'success',
      });
    });
  };

  // Cart handlers for ShieldMart
  const handleAddToCart = (productId: string) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.productId === productId);
      if (existing) {
        return prev.map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.min(25, item.quantity + 1) }
            : item
        );
      }
      return [...prev, { productId, quantity: 1 }];
    });
  };

  const handleUpdateCartQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.min(25, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const primaryActionLabel =
    state?.phase === 'verifying_recovery'
      ? `Verify Recovery (${state.recoverySuccessCount}/${state.recoveryRequiredCount})`
      : state?.traffic.candidatePercent === 0
        ? `Deploy V2 (${state.policy.initialCanaryPercent}%)`
        : 'Run Protection Drill';

  const handlePrimaryAction = () => {
    if (!state) return;
    if (state.phase === 'verifying_recovery') {
      handleVerifyRecovery();
    } else if (state.traffic.candidatePercent === 0) {
      handleDeployCandidate();
    } else {
      handleRunGuidedDrill();
    }
  };

  // Toast overlay stack
  const toastOverlay = toasts.length > 0 && (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto rounded-md border p-3.5 text-xs shadow-sm flex items-start justify-between gap-3 ${
            t.variant === 'error'
              ? 'border-[#B94B49]/50 bg-[#F5F6EC] dark:bg-[#19201A] text-[#B94B49]'
              : 'border-[#354D36]/30 dark:border-[#789575]/40 bg-[#F5F6EC] dark:bg-[#19201A] text-[#151A16] dark:text-[#EDF0E0]'
          }`}
        >
          <div className="space-y-0.5">
            <div className="font-semibold">{t.title}</div>
            {t.description && <div className="opacity-80">{t.description}</div>}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );

  // Skeleton loading state before Firebase auth state resolves
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] p-6 sm:p-10">
        <div className="mx-auto max-w-[1200px] space-y-5">
          <div className="h-14 rounded-lg border border-[#354D36]/12 bg-[#F5F6EC] dark:bg-[#19201A] animate-pulse" />
          <div className="h-64 rounded-lg border border-[#354D36]/12 bg-[#F5F6EC] dark:bg-[#19201A] animate-pulse" />
        </div>
      </div>
    );
  }

  if (location.pathname === '/reset-password') return <ResetPassword />;
  if (!firebaseUser && appPage(location.pathname)) return <main role="status">Opening sign in…</main>;
  const readerPages: Partial<Record<PublicPageId,string>> = {privacy:'privacy_policy',terms:'terms_and_conditions','acceptable-use':'acceptable_use_policy',changelog:'changelog',docs:'index', 'api-reference':'api_reference','github-guide':'devops_pipeline','aws-setup':'aws_integration'};
  if (readerPages[publicPage]) return <ReaderRedirect page={readerPages[publicPage]!} />;
  if (publicPage === 'contact') return <main className="mx-auto max-w-2xl space-y-5 p-10"><a href="/">DeployShield AI</a><h1 className="font-display text-4xl">Support</h1><p>For account access, contact the owner of your workspace. For a deployment or privacy request, contact the person who provided your instance. A public support address is pending operator confirmation.</p><a className="underline" href="/docs/">Open the troubleshooting guide</a></main>;
  if (publicPage === 'not-found') return <main className="p-12"><h1>Page not found</h1><a href="/">Return home</a></main>;
  if (publicPage === 'evaluate') return <main className="mx-auto max-w-3xl p-8 space-y-6">
    <a href="/">DeployShield AI · Ship Without Fear.</a>
    <h1 className="font-display text-5xl">Judge evaluation</h1>
    <p>ShieldMart can return HTTP 200 while checkout fails. DeployShield runs the same business check against the stable version, restores stable traffic when the candidate alone fails, and verifies recovery with three orders.</p>
    <h2 className="text-2xl">What runs in the demonstration</h2><p>One backend process hosts two executable versions. Authentication protects each workspace. AWS infrastructure and deployment workflows are provided. Live cloud verification is pending.</p>
    <nav className="flex flex-wrap gap-5 underline"><a href="/docs/">Reading guide</a><a href="/docs/test_results.html">Executed tests</a><a href="/docs/architecture.html">Architecture</a><a href="/docs/known_limitations.html">Limitations</a><a href="/login?next=/app/releases">Sign in for the release demo</a></nav>
  </main>;
  // Split-screen authentication pages (Login / Register / Forgot Password)
  if (
    publicPage === 'login' ||
    publicPage === 'register' ||
    publicPage === 'forgot-password'
  ) {
    return (
      <>
        {!identityConfigured ? (
          <main className="mx-auto max-w-xl px-6 py-20">
            <h1 className="text-4xl font-bold">Connect Supabase to enable sign-in</h1>
            <p className="my-5">This installation needs the Supabase URL and publishable key for its own project. Account access will become available after setup.</p>
            <a className="underline" href="/docs/installation.html">Open the installation guide</a>
            <a className="ml-5 underline" href="/">Home</a>
          </main>
        ) : <AuthSplitScreen
          mode={publicPage}
          onSwitchMode={(next) => {
            setPublicPage(next);
            if (next !== 'login' && next !== 'register' && next !== 'forgot-password') {
              setViewMode('public');
            }
          }}
          onAuthenticated={enterAfterLogin}
        />}
        {toastOverlay}
      </>
    );
  }

  // Public marketing / docs / legal pages (or unauthenticated access attempt)
  if (viewMode === 'public' || !firebaseUser) {
    return (
      <>
        {publicPage === 'home' ? (
          <LandingPage
            state={state}
            isAuthenticated={isVerifiedAuthenticated}
            onEnterWorkspace={handleEnterWorkspace}
            onNavigatePublic={setPublicPage}
            onOpenPresentation={handleOpenPresentation}
          />
        ) : (
          <PublicSitePage
            activePage={publicPage}
            isAuthenticated={isVerifiedAuthenticated}
            onNavigatePublic={setPublicPage}
            onEnterApp={() => handleEnterWorkspace()}
          />
        )}
        {toastOverlay}
      </>
    );
  }

  // Enforce email verification before entering workspace or onboarding
  if (!firebaseUser.emailVerified) {
    return (
      <>
        <EmailVerificationGate
          email={firebaseUser.email ?? 'your email'}
          onVerified={reloadFirebaseUser}
          onSignOut={() => logout()}
        />
        {toastOverlay}
      </>
    );
  }

  // Wait for user profile & membership query before deciding onboarding vs workspace
  if (!profile) {
    return <main className="mx-auto max-w-xl p-8">
      <h1 className="text-3xl font-bold">Workspace profile unavailable</h1>
      <p className="my-4">Check your connection and the Firestore database and rules for this project.</p>
      <button type="button" onClick={() => window.location.reload()} className="underline">Retry</button>
      <button type="button" onClick={() => void logout()} className="ml-5 underline">Sign out</button>
      {toastOverlay}
    </main>;
  }

  if (profile.termsVersion !== '2026-12-03') return <TermsAcceptance />;
  // 6-step user onboarding wizard after registration or when user has no workspaces
  if (needsOnboarding) {
    return (
      <>
        <OnboardingPage onComplete={() => setViewMode('app')} />
        {toastOverlay}
      </>
    );
  }

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={(p) => {
          setForbiddenRoleRequired(null);
          setActivePage(p);
        }}
        onOpenLanding={() => {
          setPublicPage('home');
          setViewMode('public');
        }}
        onOpenPresentation={handleOpenPresentation}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        state={state}
        busyAction={busyAction}
        onPrimaryAction={handlePrimaryAction}
        primaryActionLabel={primaryActionLabel}
        onResetSession={handleResetSession}
        cartCount={cartCount}
      >
        {actionError && (
          <div
            role="alert"
            className="mb-5 rounded-md border border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A] px-4 py-3 text-xs font-medium text-[#B94B49] flex items-center justify-between gap-4"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="underline hover:no-underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {forbiddenRoleRequired ? (
          <AccessDenied403View
            requiredRole={forbiddenRoleRequired}
            currentRole={myRole}
            onReturnOverview={() => {
              setForbiddenRoleRequired(null);
              setActivePage('overview');
            }}
          />
        ) : activePage === 'projects' ? (
          <ProjectsPage onNavigate={setActivePage} />
        ) : activePage === 'repository-explorer' ? (
          <RepositoryExplorerPage state={state} onStateChange={setState} />
        ) : activePage === 'notifications' ? (
          <NotificationsPage />
        ) : activePage === 'audit-logs' ? (
          <AuditLogsPage />
        ) : activePage === 'team' ? (
          <TeamManagementPage />
        ) : activePage === 'workspace-settings' ? (
          <WorkspaceSettingsPage />
        ) : activePage === 'account-settings' ? (
          <AccountSettingsPage />
        ) : activePage === 'integrations' ? (
          <IntegrationStatusPage />
        ) : !state || stateLoading || workspaceLoading ? (
          <div className="space-y-4">
            <div className="h-28 rounded-lg border border-[#354D36]/12 bg-[#F5F6EC] dark:bg-[#19201A] animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-lg border border-[#354D36]/12 bg-[#F5F6EC] dark:bg-[#19201A] animate-pulse"
                />
              ))}
            </div>
            <div className="h-64 rounded-lg border border-[#354D36]/12 bg-[#F5F6EC] dark:bg-[#19201A] animate-pulse" />
          </div>
        ) : activePage === 'approvals' ? (
          <DeploymentApprovalsPage state={state} onStateChange={setState} />
        ) : activePage === 'security-center' ? (
          <SecurityCenterPage state={state} />
        ) : activePage === 'slo-management' ? (
          <SloManagementPage state={state} onStateChange={setState} onRefresh={loadState} />
        ) : activePage === 'resilience-lab' ? (
          <ResilienceLabPage state={state} onStateChange={setState} />
        ) : activePage === 'overview' ? (
          <OverviewPage
            state={state}
            busyAction={busyAction}
            lastDrill={lastDrill}
            onDeployCandidate={() => handleDeployCandidate()}
            onRunGuidedDrill={handleRunGuidedDrill}
            onVerifyRecovery={handleVerifyRecovery}
            onOpenPresentation={handleOpenPresentation}
            onNavigate={setActivePage}
          />
        ) : activePage === 'releases' ? (
          <ReleaseCenterPage
            state={state}
            busyAction={busyAction}
            onDeployCandidate={handleDeployCandidate}
            onUpdateTraffic={handleUpdateTraffic}
            onPromoteStage={handlePromoteStage}
            onRunSyntheticTick={handleRunSyntheticTick}
            onUpdatePolicy={handleUpdatePolicy}
            onSetFaultMode={handleSetFaultMode}
            onManualRollback={handleManualRollback}
            onVerifyRecovery={handleVerifyRecovery}
            onRunHealthCheck={(version) => handleRunHealthCheck(version)}
          />
        ) : activePage === 'transaction-builder' ? (
          <TransactionBuilderPage state={state} onStateChange={setState} />
        ) : activePage === 'lab' ? (
          <TransactionLabPage
            state={state}
            busyAction={busyAction}
            lastLabResult={lastLabResult}
            lastComparison={lastComparison}
            onRunHealthCheck={handleRunHealthCheck}
            onRunLabCheckout={handleRunLabCheckout}
            onRunSideBySideCompare={handleRunSideBySideCompare}
            onRunBatchTraffic={handleRunBatchTraffic}
            onRunGuidedDrill={handleRunGuidedDrill}
          />
        ) : activePage === 'traffic' ? (
          <LiveTrafficPage
            state={state}
            busyAction={busyAction}
            onRunBatchTraffic={handleRunBatchTraffic}
            onRunSyntheticTick={handleRunSyntheticTick}
          />
        ) : activePage === 'incidents' ? (
          <IncidentCenterPage
            state={state}
            busyAction={busyAction}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
            onDiagnoseIncident={handleDiagnoseIncident}
            onVerifyRecovery={handleVerifyRecovery}
            onRunGuidedDrill={handleRunGuidedDrill}
          />
        ) : activePage === 'ai-diagnosis' ? (
          <AiDiagnosisPage
            state={state}
            busyAction={busyAction}
            onDiagnoseIncident={handleDiagnoseIncident}
            onRunGuidedDrill={handleRunGuidedDrill}
          />
        ) : activePage === 'log-explorer' ? (
          <LogExplorerPage state={state} />
        ) : activePage === 'business-impact' ? (
          <BusinessImpactPage state={state} />
        ) : activePage === 'policies' ? (
          <PolicyManagementPage
            state={state}
            busyAction={busyAction}
            onUpdatePolicy={handleUpdatePolicy}
          />
        ) : activePage === 'aws-explorer' ? (
          <AwsResourceExplorerPage state={state} onStateChange={setState} />
        ) : activePage === 'architecture-explorer' ? (
          <ArchitectureExplorerPage state={state} onNavigate={setActivePage} />
        ) : activePage === 'shieldmart' ? (
          <ShieldMartPage
            state={state}
            cart={cart}
            busyAction={busyAction}
            onAddToCart={handleAddToCart}
            onUpdateCartQuantity={handleUpdateCartQuantity}
            onRemoveFromCart={handleRemoveFromCart}
            onClearCart={handleClearCart}
            onStateChange={setState}
          />
        ) : activePage === 'pipeline-builder' ? (
          <PipelineBuilderPage state={state} onStateChange={setState} />
        ) : activePage === 'api-testing' ? (
          <ApiTestingStudioPage state={state} onStateChange={setState} />
        ) : activePage === 'dependency-health' ? (
          <DependencyHealthMapPage state={state} onStateChange={setState} />
        ) : activePage === 'release-comparison' ? (
          <SmartReleaseComparisonPage state={state} onStateChange={setState} />
        ) : (
          <NotFound404View onNavigate={setActivePage} />
        )}
      </AppShell>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={setActivePage}
        onDeployCandidate={() => handleDeployCandidate()}
        onRunGuidedDrill={handleRunGuidedDrill}
        onResetSession={handleResetSession}
        onOpenPresentation={handleOpenPresentation}
      />

      {presentationOpen && state && (
        <PresentationMode
          state={state}
          onStateChange={setState}
          onClose={() => setPresentationOpen(false)}
          onOpenIncident={handleOpenIncidentFromPresentation}
        />
      )}

      {toastOverlay}
    </>
  );
}

function ReaderRedirect({page}:{page:string}) {
  useEffect(()=>{window.location.replace('/docs/'+page+'.html');},[page]);
  return <main className="p-8"><a href={'/docs/'+page+'.html'}>Open document</a></main>;
}

function ScopedApp() {
  const {firebaseUser, activeWorkspaceId, activeProjectId, profile} = useAuthWorkspace();
  const workspace = profile?.onboardingCompleted ? activeWorkspaceId : 'onboarding';
  return <DeployShieldMain key={[firebaseUser?.uid, workspace, profile?.onboardingCompleted && activeProjectId].join(':')} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthWorkspaceProvider>
        <Suspense fallback={<div role="status" className="p-8">Loading DeployShield…</div>}>
          <ScopedApp />
        </Suspense>
      </AuthWorkspaceProvider>
    </ErrorBoundary>
  );
}
