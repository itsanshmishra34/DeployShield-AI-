import { useState, type FormEvent } from 'react';
import { MailPlus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { api } from '../lib/api';
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  removeWorkspaceMember,
  revokeWorkspaceInvitation,
  updateWorkspaceMemberRole,
} from '../lib/firestoreService';
import type { WorkspaceMemberRecord, WorkspaceRole } from '../types';

const ROLE_DESCRIPTIONS: Record<WorkspaceRole, string> = {
  owner: 'Full control: billing/workspace deletion, role transfers, member management, releases.',
  admin: 'Manage members, invitations, workspace settings, integrations, projects, and releases.',
  developer: 'Create/edit projects, deploy canaries, adjust policies, run lab tests, rollbacks.',
  viewer: 'Read-only access to dashboards, live traffic, incidents, reports, and audit logs.',
  security_auditor: 'Read-only access to Security Command Center, compliance evidence exports, and immutable audit logs.',
};

export function TeamManagementPage() {
  const {
    firebaseUser,
    profile,
    activeWorkspace,
    activeWorkspaceId,
    myRole,
    members,
    pendingInvitations,
    sentInvitations,
    canManageWorkspace,
    isWorkspaceOwner,
    selectWorkspace,
    pushToast,
  } = useAuthWorkspace();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<WorkspaceRole, 'owner'>>('developer');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = useState<WorkspaceMemberRecord | null>(null);
  const [removing, setRemoving] = useState(false);

  const workspaceSentInvites = sentInvitations.filter(
    (inv) => inv.workspaceId === activeWorkspaceId
  );

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeWorkspaceId || !activeWorkspace) return;
    setInviteError(null);
    setInviting(true);
    try {
      await createWorkspaceInvitation({
        workspaceId: activeWorkspaceId,
        workspaceName: activeWorkspace.name,
        email: inviteEmail,
        role: inviteRole,
        invitedByName: profile?.fullName || firebaseUser?.displayName || 'Workspace Admin',
      });
      setInviteEmail('');
      pushToast({
        title: 'Invitation recorded',
        description: `${inviteEmail.trim().toLowerCase()} can accept this invitation after signing in.`,
        variant: 'success',
      });
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to create invitation.');
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (member: WorkspaceMemberRecord, nextRole: Exclude<WorkspaceRole, 'owner'>) => {
    if (!activeWorkspaceId) return;
    try {
      await updateWorkspaceMemberRole(activeWorkspaceId, member.uid, nextRole);
      await api.invalidateAuthCache(activeWorkspaceId).catch(() => undefined);
      pushToast({
        title: 'Role updated',
        description: `${member.displayName} is now "${nextRole}".`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Role change denied',
        description: err instanceof Error ? err.message : 'Insufficient permissions.',
        variant: 'error',
      });
    }
  };

  const handleConfirmRemove = async () => {
    if (!activeWorkspaceId || !removeTarget) return;
    setRemoving(true);
    try {
      await removeWorkspaceMember(activeWorkspaceId, removeTarget.uid);
      await api.invalidateAuthCache(activeWorkspaceId).catch(() => undefined);
      pushToast({
        title: 'Member removed',
        description: `${removeTarget.displayName} no longer has access to this workspace.`,
        variant: 'info',
      });
      setRemoveTarget(null);
    } catch (err) {
      pushToast({
        title: 'Unable to remove member',
        description: err instanceof Error ? err.message : 'Error removing member.',
        variant: 'error',
      });
    } finally {
      setRemoving(false);
    }
  };

  const handleAcceptInvite = async (invId: string) => {
    const inv = pendingInvitations.find((i) => i.id === invId);
    if (!inv) return;
    try {
      await acceptWorkspaceInvitation(
        inv,
        profile?.fullName || firebaseUser?.displayName || 'Team Member'
      );
      await selectWorkspace(inv.workspaceId);
      pushToast({
        title: `Joined ${inv.workspaceName}`,
        description: `Switched workspace with role "${inv.role}".`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to accept invitation',
        description: err instanceof Error ? err.message : 'Error accepting invitation.',
        variant: 'error',
      });
    }
  };

  const handleRevokeInvite = async (invId: string) => {
    try {
      await revokeWorkspaceInvitation(invId);
      pushToast({ title: 'Invitation revoked', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Unable to revoke invitation',
        description: err instanceof Error ? err.message : 'Error revoking invitation.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Role-Based Access Control · {activeWorkspace?.name ?? 'Workspace'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Team Management
          </h1>
        </div>
        <div className="text-xs font-mono text-[#151A16]/70 dark:text-[#EDF0E0]/70">
          Your role: <span className="font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">{myRole ?? 'viewer'}</span>
        </div>
      </div>

      {/* Incoming Pending Invitations for the Signed-In User */}
      {pendingInvitations.length > 0 && (
        <section className="rounded-lg border border-[#354D36]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            Invitations for {firebaseUser?.email}
          </h2>
          <div className="space-y-2">
            {pendingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#354D36]/15 dark:border-[#789575]/20 p-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-sm">{inv.workspaceName}</span>
                  <span className="ml-2 text-[#151A16]/65 dark:text-[#EDF0E0]/65">
                    Role: {inv.role} · Invited by {inv.invitedByName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleAcceptInvite(inv.id)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#354D36] px-3 py-1.5 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Accept Invitation</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Invite Teammate Form (Owner / Admin) */}
      {canManageWorkspace && (
        <form
          onSubmit={handleInvite}
          className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <MailPlus className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold uppercase tracking-tight">
              Invite Workspace Member
            </h2>
          </div>

          {inviteError && (
            <p className="text-xs font-medium text-[#B94B49] dark:text-[#F09A98]">{inviteError}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              aria-label="Teammate email"
              className="sm:col-span-6 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3.5 py-2 text-sm"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as Exclude<WorkspaceRole, 'owner'>)}
              aria-label="Assigned role"
              className="sm:col-span-3 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
            >
              <option value="developer">Developer</option>
              <option value="viewer">Viewer</option>
              <option value="security_auditor">Security Auditor</option>
              {isWorkspaceOwner && <option value="admin">Administrator</option>}
            </select>
            <button
              type="submit"
              disabled={inviting}
              className="sm:col-span-3 rounded-md bg-[#354D36] px-4 py-2 text-xs sm:text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
            >
              {inviting ? 'Sending...' : 'Send Invitation'}
            </button>
          </div>
        </form>
      )}

      {/* Active Members Table */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#354D36]/12 dark:border-[#789575]/20 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            Workspace Members ({members.length})
          </h2>
          <span className="text-xs font-mono text-[#151A16]/60 dark:text-[#EDF0E0]/60">
            Enforced in Firestore & Express API
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#354D36]/12 dark:border-[#789575]/20 text-[#151A16]/60 dark:text-[#EDF0E0]/60">
              <tr>
                <th className="px-5 py-3 font-medium">Member</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Role</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#354D36]/10 dark:divide-[#789575]/15">
              {members.map((m) => {
                const isSelf = m.uid === firebaseUser?.uid;
                const canChangeThisRole =
                  !isSelf &&
                  m.role !== 'owner' &&
                  (isWorkspaceOwner || (canManageWorkspace && m.role !== 'admin'));
                return (
                  <tr key={m.uid} className="hover:bg-[#E5E8CE]/35 dark:hover:bg-[#232D24]/40">
                    <td className="px-5 py-3 font-medium">
                      {m.displayName}
                      {isSelf && (
                        <span className="ml-2 font-mono text-[11px] text-[#354D36] dark:text-[#A9C7A5]">
                          (You)
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-mono text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                      {m.email}
                    </td>
                    <td className="px-5 py-3">
                      {canChangeThisRole ? (
                        <select
                          value={m.role}
                          onChange={(e) =>
                            void handleRoleChange(
                              m,
                              e.target.value as Exclude<WorkspaceRole, 'owner'>
                            )
                          }
                          aria-label={`Change role for ${m.displayName}`}
                          className="rounded border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-2 py-1 text-xs font-mono"
                        >
                          {isWorkspaceOwner && <option value="admin">admin</option>}
                          <option value="developer">developer</option>
                          <option value="viewer">viewer</option>
                          <option value="security_auditor">security_auditor</option>
                        </select>
                      ) : (
                        <span className="font-mono uppercase text-[#354D36] dark:text-[#A9C7A5] font-medium">
                          {m.role}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canChangeThisRole && (
                        <button
                          type="button"
                          onClick={() => setRemoveTarget(m)}
                          className="inline-flex items-center gap-1 text-[#B94B49] hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sent Invitations */}
      {workspaceSentInvites.length > 0 && (
        <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            Workspace Invitations
          </h2>
          <div className="divide-y divide-[#354D36]/10 dark:divide-[#789575]/15 text-xs">
            {workspaceSentInvites.map((inv) => (
              <div key={inv.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono font-medium">{inv.email}</span>
                  <span className="ml-2 text-[#151A16]/65 dark:text-[#EDF0E0]/65">
                    Role: {inv.role} · Status: {inv.status}
                  </span>
                </div>
                {inv.status === 'pending' && canManageWorkspace && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeInvite(inv.id)}
                    className="text-[#B94B49] hover:underline"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Role Permissions Reference */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            RBAC Permission Matrix (5 Enterprise Roles)
          </h2>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          {(['owner', 'admin', 'developer', 'viewer', 'security_auditor'] as const).map((r) => (
            <div key={r} className="space-y-1">
              <dt className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                {r}
              </dt>
              <dd className="text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                {ROLE_DESCRIPTIONS[r]}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove Workspace Member"
        description={`Remove ${removeTarget?.displayName ?? ''} (${removeTarget?.email ?? ''}) from this workspace? Their access to projects, incidents, and release controls will be revoked immediately.`}
        confirmLabel="Remove Member"
        busy={removing}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={handleConfirmRemove}
      />
    </div>
  );
}
