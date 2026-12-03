import { useState, type FormEvent } from 'react';
import {
  deleteUser,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { KeyRound, Shield, Trash2, User } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { auth } from '../lib/firebase';
import { deleteUserFirestoreProfile, updateUserProfile } from '../lib/firestoreService';
import type { ThemePreference } from '../types';

export function AccountSettingsPage() {
  const {
    firebaseUser,
    serverIdentity,
    profile,
    privateInfo,
    themePreference,
    setThemePreference,
    refreshUserProfile,
    logout,
    pushToast,
  } = useAuthWorkspace();

  const [fullName, setFullName] = useState(profile?.fullName || firebaseUser?.displayName || '');
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || '');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoUrl || firebaseUser?.photoURL || '');
  const [notifyDeployments, setNotifyDeployments] = useState(profile?.notifyDeployments !== false);
  const [notifyRollbacks, setNotifyRollbacks] = useState(profile?.notifyRollbacks !== false);
  const [notifyIncidents, setNotifyIncidents] = useState(profile?.notifyIncidents !== false);
  const [notifyInvitations, setNotifyInvitations] = useState(profile?.notifyInvitations !== false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  if (!firebaseUser) return null;

  const isPasswordProvider = firebaseUser.providerData.some((p) => p.providerId === 'password');
  const createdAtLabel = firebaseUser.metadata.creationTime
    ? new Date(firebaseUser.metadata.creationTime).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Recorded';

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const safePhoto =
        photoUrl.trim().startsWith('https://') || photoUrl.trim() === '' ? photoUrl.trim() : '';
      await updateProfile(firebaseUser, {
        displayName: fullName.trim() || 'Engineer',
        photoURL: safePhoto || null,
      });
      await updateUserProfile(firebaseUser.uid, {
        fullName: fullName.trim() || 'Engineer',
        roleTitle: roleTitle.trim(),
        photoUrl: safePhoto,
        notifyDeployments,
        notifyRollbacks,
        notifyIncidents,
        notifyInvitations,
      });
      await refreshUserProfile();
      pushToast({ title: 'Account settings saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save profile.',
        variant: 'error',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      pushToast({
        title: 'Password too short',
        description: 'Use at least 8 characters.',
        variant: 'error',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      pushToast({ title: 'Passwords do not match', variant: 'error' });
      return;
    }
    setPasswordBusy(true);
    try {
      await updatePassword(firebaseUser, newPassword);
      setNewPassword('');
      setConfirmPassword('');
      pushToast({ title: 'Password updated successfully', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Password update requires recent sign-in',
        description:
          err instanceof Error
            ? err.message
            : 'Sign out and sign back in, or request a reset email.',
        variant: 'error',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!firebaseUser.email) return;
    setPasswordBusy(true);
    try {
      await sendPasswordResetEmail(auth, firebaseUser.email);
      pushToast({
        title: 'Password reset link sent',
        description: `Sent to ${firebaseUser.email}.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to send reset email',
        description: err instanceof Error ? err.message : 'Try again later.',
        variant: 'error',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await deleteUserFirestoreProfile(firebaseUser.uid);
      await deleteUser(firebaseUser);
      setDeleteDialogOpen(false);
      pushToast({ title: 'Account deleted', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Re-authentication required',
        description:
          err instanceof Error
            ? err.message
            : 'For security, sign out and sign in again before deleting your account.',
        variant: 'error',
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
          Verified Account · UID {firebaseUser.uid.slice(0, 12)}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
          Account Settings
        </h1>
      </div>

      {/* Profile & Preferences */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center gap-4">
          {photoUrl && photoUrl.startsWith('https://') ? (
            <img
              src={photoUrl}
              alt={fullName || 'User avatar'}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-full object-cover border border-[#354D36]/25"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#354D36] text-[#F5F6EC]">
              <User className="h-6 w-6" aria-hidden="true" />
            </div>
          )}
          <div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
              {fullName || firebaseUser.email}
            </h2>
            <p className="text-xs font-mono text-[#151A16]/70 dark:text-[#EDF0E0]/70">
              {firebaseUser.email} · Verified · Joined {createdAtLabel}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Role / Title</label>
            <input
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="Staff Release Engineer"
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <label className="block text-xs font-medium">Profile Photo URL (https://)</label>
            <input
              type="url"
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        {/* Theme Preference */}
        <div className="space-y-2 pt-4 border-t border-[#354D36]/12 dark:border-[#789575]/20">
          <div className="text-xs font-medium">Theme Preference</div>
          <div className="inline-flex items-center gap-1 rounded-md border border-[#354D36]/20 dark:border-[#789575]/30 p-1">
            {(['light', 'dark', 'system'] as ThemePreference[]).map((pref) => (
              <button
                key={pref}
                type="button"
                onClick={() => void setThemePreference(pref)}
                className={`rounded px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                  themePreference === pref
                    ? 'bg-[#354D36] text-[#F5F6EC]'
                    : 'text-[#151A16]/75 dark:text-[#EDF0E0]/75'
                }`}
              >
                {pref}
              </button>
            ))}
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="space-y-2.5 pt-4 border-t border-[#354D36]/12 dark:border-[#789575]/20">
          <div className="text-xs font-medium">Notification Preferences</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              ['Deployments started & promoted', notifyDeployments, setNotifyDeployments],
              ['Automatic rollbacks & recoveries', notifyRollbacks, setNotifyRollbacks],
              ['Broken transactions & escalated incidents', notifyIncidents, setNotifyIncidents],
              ['Workspace team invitations', notifyInvitations, setNotifyInvitations],
            ].map(([label, checked, setter]) => (
              <label key={label as string} className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked as boolean}
                  onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                  className="h-4 w-4 accent-[#354D36]"
                />
                <span>{label as string}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
          >
            {savingProfile ? 'Saving...' : 'Save Account Preferences'}
          </button>
        </div>
      </form>

      {/* Active Session & Server Verification */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold uppercase tracking-tight">
              Active Session
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void logout('Signed out from Account Settings.')}
            className="text-xs font-medium text-[#B94B49] hover:underline"
          >
            Sign Out Session
          </button>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">Auth Provider</dt>
            <dd className="mt-1 font-mono">
              {firebaseUser.providerData.map((p) => p.providerId).join(', ') || 'firebase'}
            </dd>
          </div>
          <div>
            <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">Last Login Recorded</dt>
            <dd className="mt-1 font-mono tabular-nums">
              {privateInfo?.lastLoginAt
                ? new Date(privateInfo.lastLoginAt).toLocaleString()
                : 'Current session'}
            </dd>
          </div>
          <div>
            <dt className="text-[#151A16]/60 dark:text-[#EDF0E0]/60">Token Expires</dt>
            <dd className="mt-1 font-mono tabular-nums">
              {serverIdentity?.exp
                ? new Date(serverIdentity.exp * 1000).toLocaleTimeString()
                : 'Auto-refreshed'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Password Management */}
      <section className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            Password Management
          </h2>
        </div>

        {isPasswordProvider ? (
          <form onSubmit={handleUpdatePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ chars)"
              aria-label="New password"
              className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
            />
            <input
              type="password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              aria-label="Confirm new password"
              className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={passwordBusy}
              className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
            >
              {passwordBusy ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            <span>
              You signed in with Google. Password authentication is managed through your Google
              account, or you can request a Firebase password link for your email.
            </span>
            <button
              type="button"
              disabled={passwordBusy}
              onClick={() => void handleSendResetEmail()}
              className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-3.5 py-2 font-medium hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24] whitespace-nowrap"
            >
              Send Password Setup Link
            </button>
          </div>
        )}
      </section>

      {/* Danger Zone: Account Deletion */}
      <section className="rounded-lg border border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold uppercase text-[#B94B49]">
            Delete Account
          </h2>
          <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 max-w-xl">
            Permanently deletes your DeployShield user profile and Firebase Authentication account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDeleteDialogOpen(true)}
          className="inline-flex items-center gap-2 rounded-md bg-[#B94B49] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#9c3d3b] whitespace-nowrap shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Delete Account</span>
        </button>
      </section>

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Delete Your Account Permanently"
        description="This deletes your personal profile, private session record, and Firebase Auth account permanently."
        confirmLabel="Delete Account"
        requiredPhrase={firebaseUser.email ?? 'DELETE'}
        busy={deletingAccount}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={handleDeleteAccount}
      />
    </div>
  );
}
