import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import { createWorkspace, deleteWorkspace, updateWorkspace } from '../lib/firestoreService';
import type { ProjectEnvironment, WorkspaceType } from '../types';

export function WorkspaceSettingsPage() {
  const {
    firebaseUser,
    profile,
    memberships,
    activeWorkspace,
    activeWorkspaceId,
    canManageWorkspace,
    isWorkspaceOwner,
    selectWorkspace,
    pushToast,
  } = useAuthWorkspace();

  const [name, setName] = useState(activeWorkspace?.name ?? '');
  const [type, setType] = useState<WorkspaceType>(activeWorkspace?.type ?? 'personal');
  const [description, setDescription] = useState(activeWorkspace?.description ?? '');
  const [defaultEnv, setDefaultEnv] = useState<ProjectEnvironment>(
    activeWorkspace?.defaultEnvironment ?? 'production'
  );
  const [saving, setSaving] = useState(false);

  // Create new workspace form
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<WorkspaceType>('team');
  const [newDesc, setNewDesc] = useState('');
  const [newEnv, setNewEnv] = useState<ProjectEnvironment>('staging');
  const [creating, setCreating] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!activeWorkspace) return;
    setName(activeWorkspace.name);
    setType(activeWorkspace.type);
    setDescription(activeWorkspace.description ?? '');
    setDefaultEnv(activeWorkspace.defaultEnvironment);
  }, [activeWorkspace]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeWorkspaceId) return;
    setSaving(true);
    try {
      await updateWorkspace(activeWorkspaceId, {
        name,
        type,
        description,
        defaultEnvironment: defaultEnv,
      });
      pushToast({ title: 'Workspace settings saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to update workspace.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateWorkspace = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setCreating(true);
    try {
      const ws = await createWorkspace({
        name: newName,
        type: newType,
        description: newDesc || undefined,
        defaultEnvironment: newEnv,
        ownerDisplayName: profile?.fullName || firebaseUser.displayName || 'Owner',
        ownerEmail: firebaseUser.email ?? '',
      });
      await selectWorkspace(ws.id);
      setNewName('');
      setNewDesc('');
      setNewOpen(false);
      pushToast({
        title: 'Workspace created',
        description: `Switched to "${ws.name}".`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Creation failed',
        description: err instanceof Error ? err.message : 'Unable to create workspace.',
        variant: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!activeWorkspaceId || !activeWorkspace) return;
    setDeleting(true);
    try {
      await api.clearWorkspaceEngines(activeWorkspaceId).catch(() => undefined);
      await deleteWorkspace(activeWorkspaceId);
      setDeleteOpen(false);
      pushToast({
        title: 'Workspace deleted',
        description: `"${activeWorkspace.name}" and its isolated data were removed.`,
        variant: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete workspace.',
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Tenant Isolation · Workspace Administration
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Workspace Settings
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setNewOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs sm:text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Create Workspace</span>
        </button>
      </div>

      {/* Create New Workspace Form */}
      {newOpen && (
        <form
          onSubmit={handleCreateWorkspace}
          className="rounded-lg border border-[#354D36]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4"
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
            Create New Workspace
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Workspace Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Payments Platform"
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Workspace Type</label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as WorkspaceType)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
              >
                <option value="personal">Personal</option>
                <option value="team">Team</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Default Environment</label>
              <select
                value={newEnv}
                onChange={(e) => setNewEnv(e.target.value as ProjectEnvironment)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
              >
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Description</label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Isolated workspace for team releases"
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      )}

      {/* Workspace Switcher List */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            Your Workspaces ({memberships.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {memberships.map((m) => {
            const active = m.workspaceId === activeWorkspaceId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => void selectWorkspace(m.workspaceId)}
                className={`rounded-md border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#354D36] bg-[#354D36] text-[#F5F6EC]'
                    : 'border-[#354D36]/15 dark:border-[#789575]/25 hover:border-[#354D36]/50'
                }`}
              >
                <div className="font-medium text-sm truncate">{m.workspaceName}</div>
                <div className="mt-1 font-mono text-[11px] opacity-80">
                  {m.workspaceType} · {m.role}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Workspace Configuration */}
      {activeWorkspace && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
              General Configuration
            </h2>
            <span className="font-mono text-xs text-[#151A16]/60 dark:text-[#EDF0E0]/60">
              ID: {activeWorkspace.id}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Workspace Name</label>
              <input
                type="text"
                disabled={!canManageWorkspace}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm disabled:opacity-60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Workspace Type</label>
              <select
                disabled={!canManageWorkspace}
                value={type}
                onChange={(e) => setType(e.target.value as WorkspaceType)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="personal">Personal</option>
                <option value="team">Team</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Default Environment</label>
              <select
                disabled={!canManageWorkspace}
                value={defaultEnv}
                onChange={(e) => setDefaultEnv(e.target.value as ProjectEnvironment)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Description</label>
              <input
                type="text"
                disabled={!canManageWorkspace}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm disabled:opacity-60"
              />
            </div>
          </div>

          {canManageWorkspace ? (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Workspace Settings'}
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#151A16]/65 dark:text-[#EDF0E0]/65">
              Only Workspace Owners and Administrators can modify workspace settings.
            </p>
          )}
        </form>
      )}

      {/* Danger Zone (Owner Only) */}
      {activeWorkspace && isWorkspaceOwner && (
        <section className="rounded-lg border border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold uppercase text-[#B94B49]">
              Delete Workspace
            </h2>
            <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 max-w-xl">
              Permanently deletes "{activeWorkspace.name}", removes all projects, team memberships,
              and clears isolated server release engines. This cannot be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center gap-2 rounded-md bg-[#B94B49] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#9c3d3b] whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete Workspace</span>
          </button>
        </section>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title="Delete Workspace Permanently"
        description={`This will permanently delete "${activeWorkspace?.name ?? ''}" and revoke access for all members.`}
        confirmLabel="Delete Workspace"
        requiredPhrase={activeWorkspace?.name}
        busy={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={handleDeleteWorkspace}
      />
    </div>
  );
}
