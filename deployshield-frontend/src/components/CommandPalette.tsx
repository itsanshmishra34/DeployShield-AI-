import { useEffect, useMemo, useState } from 'react';
import { Command, FolderGit2, Moon, Play, RotateCcw, Search, Sun, X } from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import type { AppPageId } from '../types';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: AppPageId) => void;
  onDeployCandidate: () => void;
  onRunGuidedDrill: () => void;
  onResetSession: () => void;
  onOpenPresentation: () => void;
}

const PAGE_COMMANDS: { id: AppPageId; label: string; group: string }[] = [
  { id: 'overview', label: 'Go to Overview', group: 'Navigation' },
  { id: 'security-center', label: 'Go to Security Command Center & Active Sessions', group: 'Security & Governance' },
  { id: 'approvals', label: 'Go to Production Approvals, 10-Check Gate & Emergency Kill Switch', group: 'Security & Governance' },
  { id: 'slo-management', label: 'Go to SLO Compliance, Circuit Breaker & Disaster Recovery', group: 'Reliability' },
  { id: 'resilience-lab', label: 'Go to Controlled Resilience Lab (7 Fault Scenarios)', group: 'Reliability' },
  { id: 'projects', label: 'Go to Projects & 7-Step Onboarding Wizard', group: 'Navigation' },
  { id: 'repository-explorer', label: 'Go to GitHub Repository & CI/CD Explorer', group: 'Navigation' },
  { id: 'releases', label: 'Go to Release Center & Risk Assessment', group: 'Navigation' },
  { id: 'transaction-builder', label: 'Go to Custom Business Transaction Builder', group: 'Navigation' },
  { id: 'lab', label: 'Go to Transaction Lab', group: 'Navigation' },
  { id: 'traffic', label: 'Go to Live Traffic', group: 'Navigation' },
  { id: 'incidents', label: 'Go to Incident Center & Escalation Workflow', group: 'Navigation' },
  { id: 'ai-diagnosis', label: 'Go to AI Security & Incident Advisor', group: 'Navigation' },
  { id: 'log-explorer', label: 'Go to Centralized Log Explorer', group: 'Navigation' },
  { id: 'business-impact', label: 'Go to Business Impact Analytics', group: 'Navigation' },
  { id: 'policies', label: 'Go to Policy Management', group: 'Navigation' },
  { id: 'aws-explorer', label: 'Go to AWS Resource Explorer & Control Adapter', group: 'Navigation' },
  { id: 'architecture-explorer', label: 'Go to Architecture Explorer', group: 'Navigation' },
  { id: 'integrations', label: 'Go to Integrations', group: 'Navigation' },
  { id: 'notifications', label: 'Go to Notifications', group: 'Navigation' },
  { id: 'audit-logs', label: 'Go to Audit & Compliance Evidence', group: 'Security & Governance' },
  { id: 'team', label: 'Go to Access Control & Team Management (5 Roles)', group: 'Security & Governance' },
  { id: 'workspace-settings', label: 'Go to Workspace Settings', group: 'Navigation' },
  { id: 'account-settings', label: 'Go to Account Settings', group: 'Navigation' },
  { id: 'shieldmart', label: 'Go to ShieldMart Sandbox', group: 'Navigation' },
];

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onDeployCandidate,
  onRunGuidedDrill,
  onResetSession,
  onOpenPresentation,
}: CommandPaletteProps) {
  const {
    projects,
    memberships,
    selectProject,
    selectWorkspace,
    canEditReleases,
    resolvedTheme,
    setThemePreference,
  } = useAuthWorkspace();

  const [queryText, setQueryText] = useState('');

  useEffect(() => {
    if (open) setQueryText('');
  }, [open]);

  const items = useMemo(() => {
    const list: {
      key: string;
      label: string;
      group: string;
      icon: typeof Search;
      run: () => void;
    }[] = [];

    for (const p of PAGE_COMMANDS) {
      list.push({
        key: `nav-${p.id}`,
        label: p.label,
        group: p.group,
        icon: Command,
        run: () => {
          onNavigate(p.id);
          onClose();
        },
      });
    }

    if (canEditReleases) {
      list.push(
        {
          key: 'act-deploy',
          label: 'Deploy Candidate V2 (10% Canary)',
          group: 'Release Operations',
          icon: Play,
          run: () => {
            onDeployCandidate();
            onClose();
          },
        },
        {
          key: 'act-drill',
          label: 'Run Guided Release Protection Drill',
          group: 'Release Operations',
          icon: Play,
          run: () => {
            onRunGuidedDrill();
            onClose();
          },
        },
        {
          key: 'act-reset',
          label: 'Reset Active Project Engine Session',
          group: 'Release Operations',
          icon: RotateCcw,
          run: () => {
            onResetSession();
            onClose();
          },
        }
      );
    }

    list.push({
      key: 'act-presentation',
      label: 'Launch Fullscreen Presentation Mode',
      group: 'Presentation',
      icon: Play,
      run: () => {
        onOpenPresentation();
        onClose();
      },
    });

    list.push({
      key: 'act-theme',
      label: resolvedTheme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
      group: 'Preferences',
      icon: resolvedTheme === 'dark' ? Sun : Moon,
      run: () => {
        void setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
        onClose();
      },
    });

    for (const proj of projects.filter((p) => p.status === 'active')) {
      list.push({
        key: `proj-${proj.id}`,
        label: `Switch Project: ${proj.name} (${proj.environment})`,
        group: 'Projects',
        icon: FolderGit2,
        run: () => {
          selectProject(proj.id);
          onClose();
        },
      });
    }

    for (const ws of memberships) {
      list.push({
        key: `ws-${ws.workspaceId}`,
        label: `Switch Workspace: ${ws.workspaceName} (${ws.role})`,
        group: 'Workspaces',
        icon: Command,
        run: () => {
          void selectWorkspace(ws.workspaceId);
          onClose();
        },
      });
    }

    const q = queryText.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item) => `${item.label} ${item.group}`.toLowerCase().includes(q));
  }, [
    queryText,
    projects,
    memberships,
    canEditReleases,
    resolvedTheme,
    onNavigate,
    onClose,
    onDeployCandidate,
    onRunGuidedDrill,
    onResetSession,
    onOpenPresentation,
    setThemePreference,
    selectProject,
    selectWorkspace,
  ]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#151A16]/60 p-4 pt-16 sm:pt-24 backdrop-blur-[1px]"
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
      role="dialog" 
      aria-modal="true"
      aria-label="Command palette and global search"
    >
      <div className="w-full max-w-xl rounded-lg border border-[#354D36]/30 dark:border-[#789575]/40 bg-[#F5F6EC] dark:bg-[#19201A] text-[#151A16] dark:text-[#EDF0E0] overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#354D36]/15 dark:border-[#789575]/20">
          <Search className="h-4 w-4 opacity-60 shrink-0" aria-hidden="true" />
          <input
            type="search"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search pages, projects, workspaces, or release commands..."
            className="w-full bg-transparent text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#E5E8CE] dark:hover:bg-[#232D24]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[#354D36]/10 dark:divide-[#789575]/15">
          {items.length === 0 ? (
            <div className="p-6 text-center text-xs opacity-65">
              No matching pages, projects, or commands.
            </div>
          ) : (
            items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.run}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-3.5 w-3.5 text-[#354D36] dark:text-[#A9C7A5] shrink-0" />
                    <span className="font-medium truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] opacity-55 shrink-0">{item.group}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#354D36]/15 dark:border-[#789575]/20 flex items-center justify-between text-[11px] font-mono opacity-65">
          <span>Cmd/Ctrl+K to toggle · Esc to close</span>
          <span>Shift+D for theme</span>
        </div>
      </div>
    </div>
  );
}
