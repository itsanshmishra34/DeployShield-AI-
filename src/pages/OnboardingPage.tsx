import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  FolderGit2,
  Loader2,
  Rocket,
  Shield,
  Sliders,
  User,
} from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import {
  acceptWorkspaceInvitation,
  createProject,
  createWorkspace,
  updateUserProfile,
} from '../lib/firestoreService';
import type { ProjectEnvironment, WorkspaceType } from '../types';

const STEPS = [
  { num: 1, title: 'Personal Profile', icon: User },
  { num: 2, title: 'Workspace Type', icon: Building2 },
  { num: 3, title: 'Workspace Name', icon: Building2 },
  { num: 4, title: 'First Project', icon: FolderGit2 },
  { num: 5, title: 'Environment', icon: Sliders },
  { num: 6, title: 'Launch Console', icon: Rocket },
];

export function OnboardingPage({ onComplete }: { onComplete: () => void }) {
  const {
    firebaseUser,
    profile,
    pendingInvitations,
    selectWorkspace,
    selectProject,
    refreshUserProfile,
    pushToast,
    logout,
  } = useAuthWorkspace();

  const initialStep = Math.max(1, Math.min(6, profile?.onboardingStep || 1));
  const [step, setStep] = useState<number>(initialStep);

  // Step 1: Profile
  const [fullName, setFullName] = useState(
    profile?.fullName || firebaseUser?.displayName || ''
  );
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || 'Staff Release Engineer');

  // Step 2 & 3: Workspace
  const [workspaceType, setWorkspaceType] = useState<WorkspaceType>('personal');
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceDesc, setWorkspaceDesc] = useState('');
  const [createdWorkspaceId, setCreatedWorkspaceId] = useState<string | null>(
    profile?.activeWorkspaceId ?? null
  );

  // Step 4 & 5: First Project & Environment
  const [projectName, setProjectName] = useState('ShieldMart Commerce');
  const [projectDesc, setProjectDesc] = useState(
    'Controlled e-commerce checkout protection workspace'
  );
  const [stableVersion, setStableVersion] = useState('v1.0.0');
  const [candidateVersion, setCandidateVersion] = useState('v2.0.0-canary');
  const [environment, setEnvironment] = useState<ProjectEnvironment>('staging');
  const [targetUrl, setTargetUrl] = useState('');
  const [authorizedTarget, setAuthorizedTarget] = useState(true);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!firebaseUser) return null;

  const persistStep = async (nextStep: number, extra?: Record<string, unknown>) => {
    await updateUserProfile(firebaseUser.uid, {
      onboardingStep: nextStep,
      ...extra,
    });
    setStep(nextStep);
  };

  const handleAcceptPendingInvite = async (invId: string) => {
    const inv = pendingInvitations.find((i) => i.id === invId);
    if (!inv) return;
    setBusy(true);
    setError(null);
    try {
      await acceptWorkspaceInvitation(inv, fullName.trim() || firebaseUser.displayName || 'Member');
      await updateUserProfile(firebaseUser.uid, {
        fullName: fullName.trim() || firebaseUser.displayName || 'Member',
        onboardingCompleted: true,
        onboardingStep: 6,
        activeWorkspaceId: inv.workspaceId,
      });
      await selectWorkspace(inv.workspaceId);
      await refreshUserProfile();
      pushToast({
        title: `Joined ${inv.workspaceName}`,
        description: `Workspace access active with role "${inv.role}".`,
        variant: 'success',
      });
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleNext = async () => {
    setError(null);
    setBusy(true);
    try {
      if (step === 1) {
        if (fullName.trim().length < 2) {
          throw new Error('Please enter your full name (at least 2 characters).');
        }
        await persistStep(2, {
          fullName: fullName.trim(),
          roleTitle: roleTitle.trim(),
        });
      } else if (step === 2) {
        if (!workspaceName) {
          setWorkspaceName(
            workspaceType === 'personal'
              ? `${fullName.trim().split(' ')[0]}'s Workspace`
              : 'Release Engineering Team'
          );
        }
        await persistStep(3);
      } else if (step === 3) {
        if (workspaceName.trim().length < 2) {
          throw new Error('Workspace name must be at least 2 characters.');
        }
        if (!createdWorkspaceId) {
          const ws = await createWorkspace({
            name: workspaceName.trim(),
            type: workspaceType,
            description: workspaceDesc.trim() || undefined,
            defaultEnvironment: environment,
            ownerDisplayName: fullName.trim() || firebaseUser.displayName || 'Owner',
            ownerEmail: firebaseUser.email ?? '',
          });
          setCreatedWorkspaceId(ws.id);
          await selectWorkspace(ws.id);
          await persistStep(4, { activeWorkspaceId: ws.id });
        } else {
          await persistStep(4);
        }
      } else if (step === 4) {
        if (projectName.trim().length < 2) {
          throw new Error('Project name must be at least 2 characters.');
        }
        if (!authorizedTarget) {
          throw new Error('You must confirm this application is explicitly authorized.');
        }
        await persistStep(5);
      } else if (step === 5) {
        const wsId = createdWorkspaceId;
        if (!wsId) throw new Error('Workspace must be created before adding a project.');
        if (!createdProjectId) {
          const proj = await createProject({
            workspaceId: wsId,
            name: projectName.trim(),
            description: projectDesc.trim() || undefined,
            environment,
            stableVersion: stableVersion.trim() || 'v1.0.0',
            candidateVersion: candidateVersion.trim() || 'v2.0.0-canary',
            targetUrl: targetUrl.trim() || undefined,
            authorizedTarget,
          });
          setCreatedProjectId(proj.id);
          selectProject(proj.id);
        }
        await persistStep(6);
      } else if (step === 6) {
        await updateUserProfile(firebaseUser.uid, {
          onboardingCompleted: true,
          onboardingStep: 6,
          activeWorkspaceId: createdWorkspaceId ?? undefined,
        });
        await refreshUserProfile();
        pushToast({
          title: 'Workspace ready',
          description: 'Protection console initialized with isolated release state.',
          variant: 'success',
        });
        onComplete();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save onboarding step.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] text-[#151A16] dark:text-[#EDF0E0] flex flex-col">
      <header className="border-b border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC] dark:bg-[#19201A]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#354D36] text-[#F5F6EC]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-xl font-extrabold uppercase tracking-tight">
              DeployShield Setup
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="font-mono text-[#151A16]/70 dark:text-[#EDF0E0]/70 hidden sm:inline">
              {firebaseUser.email}
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-[#151A16]/70 dark:text-[#EDF0E0]/70 hover:text-[#B94B49]"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {/* Pending Team Invitations Banner */}
        {pendingInvitations.length > 0 && (
          <div className="rounded-lg border border-[#354D36]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold uppercase tracking-tight">
              Pending Workspace Invitations
            </h2>
            <div className="space-y-2">
              {pendingInvitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#354D36]/15 dark:border-[#789575]/20 p-3 text-sm"
                >
                  <div>
                    <span className="font-medium">{inv.workspaceName}</span>
                    <span className="text-xs text-[#151A16]/65 dark:text-[#EDF0E0]/65 ml-2">
                      Role: {inv.role} · Invited by {inv.invitedByName}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAcceptPendingInvite(inv.id)}
                    className="rounded-md bg-[#354D36] px-3.5 py-1.5 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                  >
                    Accept & Enter Workspace
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6-Step Progress Rail */}
        <ol className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          {STEPS.map((s) => {
            const done = s.num < step;
            const active = s.num === step;
            return (
              <li
                key={s.num}
                className={`rounded-md border px-3 py-2.5 text-xs transition-colors ${
                  active
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : done
                      ? 'border-[#354D36]/30 bg-[#F5F6EC] dark:bg-[#19201A] text-[#354D36] dark:text-[#A9C7A5]'
                      : 'border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC]/60 dark:bg-[#19201A]/50 text-[#151A16]/55 dark:text-[#EDF0E0]/55'
                }`}
              >
                <div className="font-mono text-[11px] tabular-nums">0{s.num}.</div>
                <div className="font-medium truncate mt-0.5">{s.title}</div>
              </li>
            );
          })}
        </ol>

        {/* Active Step Card */}
        <section className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 sm:p-8 space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#B94B49]/40 bg-[#B94B49]/10 px-4 py-3 text-xs font-medium text-[#B94B49] dark:text-[#F09A98]"
            >
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                  01. Create your personal profile
                </h1>
                <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1">
                  Your identity is recorded on release approvals, audit trails, and incident reports.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-name">
                    Full Name
                  </label>
                  <input
                    id="ob-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-role">
                    Engineering Role
                  </label>
                  <input
                    id="ob-role"
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Release Engineer / SRE"
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                  02. Choose your workspace type
                </h1>
                <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1">
                  Workspaces strictly isolate projects, incidents, traffic metrics, and audit logs.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(['personal', 'team'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setWorkspaceType(type)}
                    className={`rounded-lg border p-5 text-left transition-colors ${
                      workspaceType === type
                        ? 'border-[#354D36] bg-[#354D36]/10 dark:bg-[#354D36]/25'
                        : 'border-[#354D36]/20 dark:border-[#789575]/25 hover:border-[#354D36]/50'
                    }`}
                  >
                    <div className="font-display text-xl font-bold uppercase">
                      {type === 'personal' ? 'Personal Workspace' : 'Team Workspace'}
                    </div>
                    <p className="text-xs text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1.5 leading-relaxed">
                      {type === 'personal'
                        ? 'Private release protection sandbox and personal staging/production projects.'
                        : 'Shared multi-role workspace with Owner, Administrator, Developer, and Viewer access.'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                  03. Name your workspace
                </h1>
                <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1">
                  This creates your tenant boundary in Cloud Firestore and assigns you as Owner.
                </p>
              </div>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-ws-name">
                    Workspace Name
                  </label>
                  <input
                    id="ob-ws-name"
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Acme Commerce Reliability"
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-ws-desc">
                    Description (optional)
                  </label>
                  <input
                    id="ob-ws-desc"
                    type="text"
                    value={workspaceDesc}
                    onChange={(e) => setWorkspaceDesc(e.target.value)}
                    placeholder="Checkout, payment authorization, and canary release protection"
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                  04. Create your first project
                </h1>
                <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1">
                  Register stable and candidate release identifiers for isolated traffic verification.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-proj-name">
                    Project Name
                  </label>
                  <input
                    id="ob-proj-name"
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-v1">
                    Stable Version (V1)
                  </label>
                  <input
                    id="ob-v1"
                    type="text"
                    value={stableVersion}
                    onChange={(e) => setStableVersion(e.target.value)}
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-v2">
                    Candidate Version (V2)
                  </label>
                  <input
                    id="ob-v2"
                    type="text"
                    value={candidateVersion}
                    onChange={(e) => setCandidateVersion(e.target.value)}
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="ob-proj-desc">
                    Project Summary
                  </label>
                  <input
                    id="ob-proj-desc"
                    type="text"
                    value={projectDesc}
                    onChange={(e) => setProjectDesc(e.target.value)}
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[#151A16]/80 dark:text-[#EDF0E0]/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorizedTarget}
                  onChange={(e) => setAuthorizedTarget(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#354D36]"
                />
                <span>
                  I confirm this project represents an authorized application owned or operated by my
                  team (controlled ShieldMart sandbox remains isolated from external production apps).
                </span>
              </label>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                  05. Configure application environment
                </h1>
                <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1">
                  Select the primary deployment stage for this project. You can add additional
                  environments later.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['development', 'staging', 'production'] as const).map((env) => (
                  <button
                    key={env}
                    type="button"
                    onClick={() => setEnvironment(env)}
                    className={`rounded-md border p-4 text-left transition-colors ${
                      environment === env
                        ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                        : 'border-[#354D36]/20 dark:border-[#789575]/25 hover:border-[#354D36]/50'
                    }`}
                  >
                    <div className="font-display text-lg font-bold uppercase">{env}</div>
                    <div className="text-xs opacity-80 mt-1">
                      {env === 'development'
                        ? 'Fast local & integration verification'
                        : env === 'staging'
                          ? 'Pre-production canary simulation'
                          : 'Strict 10% canary + auto-rollback gate'}
                    </div>
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium" htmlFor="ob-url">
                  Application Endpoint URL (optional — leave blank for controlled ShieldMart lab)
                </label>
                <input
                  id="ob-url"
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://staging-checkout.example.com"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-7 w-7 text-[#354D36] dark:text-[#A9C7A5] shrink-0 mt-0.5" />
                <div>
                  <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
                    06. Ready to launch protection console
                  </h1>
                  <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70 mt-1">
                    Your workspace and project are persisted in Cloud Firestore with isolated release
                    engine telemetry.
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-md border border-[#354D36]/15 dark:border-[#789575]/20 p-4 text-xs">
                <div>
                  <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">Account</dt>
                  <dd className="mt-1 font-medium">{fullName || firebaseUser.email}</dd>
                </div>
                <div>
                  <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">Workspace</dt>
                  <dd className="mt-1 font-medium">
                    {workspaceName} ({workspaceType})
                  </dd>
                </div>
                <div>
                  <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">Project & Environment</dt>
                  <dd className="mt-1 font-mono">
                    {projectName} · {environment}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">External Cloud Integrations</dt>
                  <dd className="mt-1 text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                    Not configured yet (optional — configure AWS, GitHub, Grafana anytime in Integration Center)
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-[#354D36]/12 dark:border-[#789575]/20">
            <button
              type="button"
              disabled={step <= 1 || busy}
              onClick={() => setStep((prev) => Math.max(1, prev - 1))}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-4 py-2 text-xs font-medium disabled:opacity-40 hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleNext()}
              className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-5 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{step === 6 ? 'Launch Protection Console' : 'Save & Continue'}</span>
              {step < 6 && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
