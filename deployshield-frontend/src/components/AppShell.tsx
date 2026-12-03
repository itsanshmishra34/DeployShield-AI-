import { useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  Cloud,
  Cpu,
  FileTerminal,
  FileText,
  FlaskConical,
  FolderGit2,
  GitBranch,
  Github,
  Home,
  Layers,
  LogOut,
  Menu,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Presentation,
  RotateCcw,
  Search,
  Shield,
  ShoppingBag,
  Sliders,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { formatPhaseLabel } from '../lib/format';
import type { AppPageId, SystemState } from '../types';

export type PageId = AppPageId;

interface NavItem {
  id: AppPageId;
  label: string;
  group: 'Operations' | 'Intelligence' | 'Governance';
  icon: typeof Activity;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', group: 'Operations', icon: Activity },
  { id: 'projects', label: 'Projects & Onboarding', group: 'Operations', icon: FolderGit2 },
  { id: 'repository-explorer', label: 'GitHub & CI/CD', group: 'Operations', icon: Github },
  { id: 'pipeline-builder', label: 'Visual Pipeline Builder', group: 'Operations', icon: GitBranch },
  { id: 'releases', label: 'Release Center', group: 'Operations', icon: GitBranch },
  { id: 'approvals', label: 'Approvals & Kill Switch', group: 'Operations', icon: Shield },
  { id: 'transaction-builder', label: 'Transaction Builder', group: 'Operations', icon: Layers },
  { id: 'api-testing', label: 'API Testing Studio', group: 'Operations', icon: FlaskConical },
  { id: 'lab', label: 'Transaction Lab', group: 'Operations', icon: FlaskConical },
  { id: 'resilience-lab', label: 'Controlled Resilience Lab', group: 'Operations', icon: FlaskConical },
  { id: 'traffic', label: 'Live Traffic', group: 'Operations', icon: Activity },
  { id: 'shieldmart', label: 'ShieldMart', group: 'Operations', icon: ShoppingBag },

  { id: 'security-center', label: 'Security Command Center', group: 'Intelligence', icon: Shield },
  { id: 'slo-management', label: 'SLO & Circuit Breaker', group: 'Intelligence', icon: Sliders },
  { id: 'incidents', label: 'Incident Center', group: 'Intelligence', icon: AlertTriangle },
  { id: 'ai-diagnosis', label: 'AI Security & Incident Advisor', group: 'Intelligence', icon: Cpu },
  { id: 'log-explorer', label: 'Log Explorer', group: 'Intelligence', icon: FileTerminal },
  { id: 'business-impact', label: 'Business Impact', group: 'Intelligence', icon: BarChart3 },
  { id: 'policies', label: 'Policy Management', group: 'Intelligence', icon: Sliders },
  { id: 'dependency-health', label: 'Dependency Health Map', group: 'Intelligence', icon: Network },
  { id: 'release-comparison', label: 'Smart Release Comparison', group: 'Intelligence', icon: BarChart3 },
  { id: 'aws-explorer', label: 'AWS Resource Explorer', group: 'Intelligence', icon: Cloud },
  { id: 'architecture-explorer', label: 'Architecture Explorer', group: 'Intelligence', icon: Network },
  { id: 'integrations', label: 'Integrations', group: 'Intelligence', icon: Plug },

  { id: 'notifications', label: 'Notifications', group: 'Governance', icon: Bell },
  { id: 'audit-logs', label: 'Audit & Compliance Evidence', group: 'Governance', icon: FileText },
  { id: 'team', label: 'Access Control & Team', group: 'Governance', icon: Users },
  { id: 'workspace-settings', label: 'Workspace Settings', group: 'Governance', icon: Building2 },
  { id: 'account-settings', label: 'Account Settings', group: 'Governance', icon: User },
];

interface AppShellProps {
  activePage: AppPageId;
  onNavigate: (page: AppPageId) => void;
  onOpenLanding: () => void;
  onOpenPresentation: () => void;
  onOpenCommandPalette: () => void;
  state: SystemState | null;
  busyAction: string | null;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  onResetSession: () => void;
  cartCount: number;
  children: ReactNode;
}

export function AppShell({
  activePage,
  onNavigate,
  onOpenLanding,
  onOpenPresentation,
  onOpenCommandPalette,
  state,
  busyAction,
  onPrimaryAction,
  primaryActionLabel,
  onResetSession,
  cartCount,
  children,
}: AppShellProps) {
  const {
    profile,
    firebaseUser,
    memberships,
    activeWorkspaceId,
    activeWorkspace,
    myRole,
    projects,
    activeProjectId,
    activeProject,
    unreadNotificationCount,
    canEditReleases,
    resolvedTheme,
    setThemePreference,
    selectWorkspace,
    selectProject,
    logout,
  } = useAuthWorkspace();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const activeNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];
  const openIncidents = state
    ? state.incidents.filter((inc) => inc.status === 'verifying_recovery').length
    : 0;
  const activeProjects = projects.filter((p) => p.status === 'active');

  const handleSelectPage = (page: AppPageId) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const renderSidebar = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col justify-between bg-[#F5F6EC] dark:bg-[#19201A] border-r border-[#354D36]/15 dark:border-[#789575]/20 text-[#151A16] dark:text-[#EDF0E0]">
      <div className="overflow-y-auto">
        {/* Brand header + collapse toggle */}
        <div
          className={`flex items-center border-b border-[#354D36]/12 dark:border-[#789575]/20 ${
            collapsed ? 'justify-center px-2 py-4' : 'justify-between px-4 py-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelectPage('overview')}
            title="DeployShield AI — Overview"
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#354D36] rounded min-w-0"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#354D36] text-[#F5F6EC]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            {!collapsed && (
              <span className="min-w-0">
                <span className="block font-display text-lg font-bold tracking-tight leading-none whitespace-nowrap">
                  DEPLOYSHIELD AI
                </span>
                <span className="block text-[11px] opacity-60 leading-tight mt-0.5 whitespace-nowrap">
                  Ship Without Fear
                </span>
              </span>
            )}
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md opacity-70 hover:bg-[#E5E8CE]/70 dark:hover:bg-[#232D24]"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          ) : !collapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md opacity-60 hover:bg-[#E5E8CE]/80 dark:hover:bg-[#232D24]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {!isMobile && collapsed && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md opacity-65 hover:bg-[#E5E8CE]/80 dark:hover:bg-[#232D24]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Workspace & Project Context Switchers + Command Palette Trigger */}
        {!collapsed && (
          <div className="px-3 pt-3 pb-2 border-b border-[#354D36]/12 dark:border-[#789575]/20 space-y-2">
            <div>
              <label className="block text-[10px] font-mono opacity-60 mb-1">
                WORKSPACE ({myRole?.toUpperCase() ?? 'MEMBER'})
              </label>
              <select
                value={activeWorkspaceId ?? ''}
                onChange={(e) => void selectWorkspace(e.target.value)}
                aria-label="Select active workspace"
                className="w-full rounded border border-[#354D36]/20 dark:border-[#789575]/30 bg-white dark:bg-[#111612] px-2.5 py-1.5 text-xs font-medium"
              >
                {memberships.map((m) => (
                  <option key={m.workspaceId} value={m.workspaceId}>
                    {m.workspaceName} ({m.role})
                  </option>
                ))}
              </select>
            </div>

            {activeProjects.length > 0 && (
              <div>
                <label className="block text-[10px] font-mono opacity-60 mb-1">
                  PROJECT CONTEXT
                </label>
                <select
                  value={activeProjectId ?? ''}
                  onChange={(e) => selectProject(e.target.value || null)}
                  aria-label="Select active project"
                  className="w-full rounded border border-[#354D36]/20 dark:border-[#789575]/30 bg-white dark:bg-[#111612] px-2.5 py-1.5 text-xs font-mono"
                >
                  {activeProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.environment}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenCommandPalette();
              }}
              className="flex w-full items-center justify-between rounded border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#E5E8CE]/45 dark:bg-[#111612] px-2.5 py-1.5 text-xs opacity-80 hover:opacity-100"
            >
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Search & Commands</span>
              </span>
              <span className="font-mono text-[10px]">⌘K</span>
            </button>
          </div>
        )}

        {/* Primary Grouped Workspace Navigation (All 16 Protected Pages) */}
        <nav className="px-2.5 py-3 space-y-3" aria-label="Workspace navigation">
          {(['Operations', 'Intelligence', 'Governance'] as const).map((group) => (
            <div key={group} className="space-y-0.5">
              {!collapsed && (
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase opacity-55">
                  {group}
                </div>
              )}
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                const countHint =
                  item.id === 'incidents' && openIncidents > 0
                    ? `${openIncidents}`
                    : item.id === 'shieldmart' && cartCount > 0
                      ? `${cartCount}`
                      : item.id === 'notifications' && unreadNotificationCount > 0
                        ? `${unreadNotificationCount}`
                        : null;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPage(item.id)}
                    title={collapsed ? item.label : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    className={`relative flex w-full items-center rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#354D36] ${
                      collapsed
                        ? 'justify-center px-2 py-2'
                        : 'justify-between px-3 py-2'
                    } text-xs font-medium ${
                      isActive
                        ? 'bg-[#354D36] text-[#F5F6EC]'
                        : 'opacity-80 hover:bg-[#E5E8CE]/80 dark:hover:bg-[#232D24] hover:opacity-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && countHint && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isActive
                            ? 'text-[#E5E8CE]'
                            : item.id === 'incidents'
                              ? 'text-[#B94B49] font-semibold'
                              : 'text-[#354D36] dark:text-[#A9C7A5] font-semibold'
                        }`}
                      >
                        {countHint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Secondary Actions: Presentation Mode, Theme Toggle, Public Home */}
        <div className="mx-2.5 pt-2 pb-3 border-t border-[#354D36]/12 dark:border-[#789575]/20 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenPresentation();
            }}
            title={collapsed ? 'Presentation Mode' : undefined}
            className={`flex w-full items-center rounded-md text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] hover:bg-[#E5E8CE]/80 dark:hover:bg-[#232D24] transition-colors whitespace-nowrap ${
              collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-3 py-1.5'
            }`}
          >
            <Presentation className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Presentation Mode</span>}
          </button>

          <button
            type="button"
            onClick={() =>
              void setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark')
            }
            title={collapsed ? 'Toggle Theme' : undefined}
            className={`flex w-full items-center rounded-md text-xs font-medium opacity-75 hover:bg-[#E5E8CE]/80 dark:hover:bg-[#232D24] hover:opacity-100 transition-colors whitespace-nowrap ${
              collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-3 py-1.5'
            }`}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {!collapsed && (
              <span>{resolvedTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenLanding();
            }}
            title={collapsed ? 'Public Site' : undefined}
            className={`flex w-full items-center rounded-md text-xs font-medium opacity-75 hover:bg-[#E5E8CE]/80 dark:hover:bg-[#232D24] hover:opacity-100 transition-colors whitespace-nowrap ${
              collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-3 py-1.5'
            }`}
          >
            <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Public Overview</span>}
          </button>
        </div>
      </div>

      {/* Live traffic summary + user identity + session reset/logout */}
      <div
        className={`border-t border-[#354D36]/12 dark:border-[#789575]/20 ${
          collapsed ? 'px-2.5 py-3 space-y-2.5' : 'px-3.5 py-3 space-y-2.5'
        }`}
      >
        {state && !collapsed && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] opacity-70">
              <span>Routing state</span>
              <span className="font-medium opacity-100">{formatPhaseLabel(state.phase)}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-[#E5E8CE] dark:bg-[#111612] flex">
              <div
                className="h-full bg-[#354D36] transition-all duration-200"
                style={{ width: `${state.traffic.stablePercent}%` }}
              />
              <div
                className="h-full bg-[#789575] transition-all duration-200"
                style={{ width: `${state.traffic.candidatePercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums opacity-75">
              <span>V1 {state.traffic.stablePercent}%</span>
              <span>V2 {state.traffic.candidatePercent}%</span>
            </div>
          </div>
        )}

        {!collapsed && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#354D36]/10 dark:border-[#789575]/15 text-xs">
            <button
              type="button"
              onClick={() => handleSelectPage('account-settings')}
              className="truncate text-left font-medium hover:underline min-w-0"
            >
              {profile?.fullName || firebaseUser?.email || 'Account'}
            </button>
            <button
              type="button"
              onClick={() => void logout('Signed out of DeployShield AI.')}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex items-center gap-1 text-[11px] opacity-70 hover:text-[#B94B49] shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Out</span>
            </button>
          </div>
        )}

        {canEditReleases && (
          <button
            type="button"
            onClick={onResetSession}
            disabled={busyAction !== null}
            title={collapsed ? 'Reset Engine' : undefined}
            aria-label="Reset Engine"
            className={`flex w-full items-center justify-center rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#E5E8CE]/50 dark:bg-[#111612] text-xs font-medium hover:bg-[#E5E8CE] dark:hover:bg-[#232D24] disabled:opacity-50 transition-colors whitespace-nowrap ${
              collapsed ? 'p-2' : 'gap-2 px-3 py-1.5'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Reset Engine</span>}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] text-[#151A16] dark:text-[#EDF0E0] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block lg:shrink-0 lg:sticky lg:top-0 lg:h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[264px]'
        }`}
      >
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#151A16]/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Slide-out Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[276px] max-w-[85vw] transform transition-transform duration-200 lg:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderSidebar(false, true)}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb on left + 1 Primary Action on right */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC]/95 dark:bg-[#19201A]/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-[#E5E8CE]/70 dark:hover:bg-[#232D24]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
              <button
                type="button"
                onClick={() => handleSelectPage('workspace-settings')}
                className="hidden sm:inline opacity-60 hover:opacity-100 transition-colors truncate max-w-[160px]"
              >
                {activeWorkspace?.name ?? 'Workspace'}
              </button>
              <span className="hidden sm:inline opacity-35" aria-hidden="true">
                /
              </span>
              {activeProject && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSelectPage('projects')}
                    className="hidden md:inline font-mono text-xs opacity-65 hover:opacity-100 truncate max-w-[160px]"
                  >
                    {activeProject.name}
                  </button>
                  <span className="hidden md:inline opacity-35" aria-hidden="true">
                    /
                  </span>
                </>
              )}
              <span className="font-display text-lg font-bold tracking-tight truncate uppercase">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={busyAction !== null || !canEditReleases}
              title={
                !canEditReleases
                  ? 'Viewer role is read-only'
                  : primaryActionLabel
              }
              className="rounded-md bg-[#354D36] px-4 py-2 text-xs sm:text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#354D36]"
            >
              {busyAction === 'deploy' ||
              busyAction === 'verify-recovery' ||
              busyAction === 'guided-drill'
                ? 'Running...'
                : primaryActionLabel}
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-[1240px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
