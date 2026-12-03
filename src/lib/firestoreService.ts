import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AuditAction,
  AuditLogRecord,
  IntegrationConfigRecord,
  IntegrationProviderId,
  NotificationRecord,
  NotificationType,
  ProjectEnvironment,
  ProjectRecord,
  ThemePreference,
  UserPrivateRecord,
  UserProfileRecord,
  WorkspaceInvitationRecord,
  WorkspaceMemberRecord,
  WorkspaceMembershipRecord,
  WorkspaceRecord,
  WorkspaceRole,
  WorkspaceType,
} from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function makeClientId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${rand}`;
}

export function slugify(input: string, fallback: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function clampStr(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function sanitizeSummary(raw: string): string {
  return raw
    .replace(/(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{20,}|Bearer\s+\S+)/gi, '[REDACTED]')
    .trim()
    .slice(0, 400);
}

// --- User Profile & Isolated PII ---
export async function getUserProfile(uid: string): Promise<UserProfileRecord | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid),
      fullName: String(d.fullName ?? ''),
      photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : undefined,
      roleTitle: typeof d.roleTitle === 'string' ? d.roleTitle : undefined,
      onboardingCompleted: Boolean(d.onboardingCompleted),
      onboardingStep: typeof d.onboardingStep === 'number' ? d.onboardingStep : 0,
      themePreference: (d.themePreference as ThemePreference) ?? 'light',
      activeWorkspaceId: typeof d.activeWorkspaceId === 'string' ? d.activeWorkspaceId : undefined,
      notifyDeployments: d.notifyDeployments !== false,
      notifyRollbacks: d.notifyRollbacks !== false,
      notifyIncidents: d.notifyIncidents !== false,
      notifyInvitations: d.notifyInvitations !== false,
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getUserPrivateInfo(uid: string): Promise<UserPrivateRecord | null> {
  const path = `users/${uid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid),
      email: String(d.email ?? ''),
      lastLoginAt: toIso(d.lastLoginAt),
      sessionDevice: String(d.sessionDevice ?? ''),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserDocuments(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}): Promise<UserProfileRecord> {
  const existing = await getUserProfile(params.uid);
  const deviceLabel = clampStr(
    typeof navigator !== 'undefined' ? navigator.userAgent : 'Web Browser',
    180
  ) || 'Web Browser';

  const privateRef = doc(db, 'users', params.uid, 'private', 'info');
  try {
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid: params.uid,
        email: clampStr(params.email.toLowerCase(), 254),
        lastLoginAt: serverTimestamp(),
        sessionDevice: deviceLabel,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email: clampStr(params.email.toLowerCase(), 254),
        lastLoginAt: serverTimestamp(),
        sessionDevice: deviceLabel,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}/private/info`);
  }

  if (existing) {
    return existing;
  }

  const profileRef = doc(db, 'users', params.uid);
  const initialName =
    clampStr(params.displayName, 120) ||
    clampStr(params.email.split('@')[0], 120) ||
    'Engineer';

  const payload: Record<string, unknown> = {
    uid: params.uid,
    fullName: initialName,
    onboardingCompleted: false,
    onboardingStep: 1,
    themePreference: 'light',
    notifyDeployments: true,
    notifyRollbacks: true,
    notifyIncidents: true,
    notifyInvitations: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.photoUrl && params.photoUrl.trim().length > 0) {
    payload.photoUrl = clampStr(params.photoUrl, 1000);
  }

  try {
    await setDoc(profileRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${params.uid}`);
  }

  const profile = (await getUserProfile(params.uid)) as UserProfileRecord;
  await ensureUserPersonalWorkspace(params.uid, params.email, params.displayName).catch(() => undefined);
  return profile;
}

export async function ensureUserPersonalWorkspace(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<string> {
  try {
    const q = query(collection(db, 'workspaceMemberships'), where('uid', '==', uid));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs[0].data().workspaceId as string;
    }
  } catch {
    // Ignore list errors and proceed to create
  }

  try {
    const ws = await createWorkspace({
      name: 'My Workspace',
      type: 'personal',
      description: 'Default personal workspace for DevOps & DeployShield AI operations.',
      defaultEnvironment: 'production',
      ownerDisplayName: displayName || email.split('@')[0] || 'Engineer',
      ownerEmail: email,
    });
    return ws.id;
  } catch (err) {
    console.error('Failed to auto-create personal workspace:', err);
    throw err;
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<{
    fullName: string;
    photoUrl: string;
    roleTitle: string;
    onboardingCompleted: boolean;
    onboardingStep: number;
    themePreference: ThemePreference;
    activeWorkspaceId: string;
    notifyDeployments: boolean;
    notifyRollbacks: boolean;
    notifyIncidents: boolean;
    notifyInvitations: boolean;
  }>
): Promise<void> {
  const path = `users/${uid}`;
  const clean: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.fullName !== undefined) clean.fullName = clampStr(updates.fullName, 120) || 'Engineer';
  if (updates.photoUrl !== undefined) clean.photoUrl = clampStr(updates.photoUrl, 1000);
  if (updates.roleTitle !== undefined) clean.roleTitle = clampStr(updates.roleTitle, 80);
  if (updates.onboardingCompleted !== undefined) clean.onboardingCompleted = updates.onboardingCompleted;
  if (updates.onboardingStep !== undefined) {
    clean.onboardingStep = Math.max(0, Math.min(6, Math.floor(updates.onboardingStep)));
  }
  if (updates.themePreference !== undefined) clean.themePreference = updates.themePreference;
  if (updates.activeWorkspaceId !== undefined) {
    clean.activeWorkspaceId = clampStr(updates.activeWorkspaceId, 128);
  }
  if (updates.notifyDeployments !== undefined) clean.notifyDeployments = updates.notifyDeployments;
  if (updates.notifyRollbacks !== undefined) clean.notifyRollbacks = updates.notifyRollbacks;
  if (updates.notifyIncidents !== undefined) clean.notifyIncidents = updates.notifyIncidents;
  if (updates.notifyInvitations !== undefined) clean.notifyInvitations = updates.notifyInvitations;

  try {
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserFirestoreProfile(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'private', 'info')).catch(() => undefined);
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

// --- Workspaces & Memberships ---
export async function createWorkspace(params: {
  name: string;
  type: WorkspaceType;
  description?: string;
  defaultEnvironment?: ProjectEnvironment;
  ownerDisplayName: string;
  ownerEmail: string;
}): Promise<WorkspaceRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required to create a workspace.');

  const workspaceId = makeClientId('ws');
  const cleanName = clampStr(params.name, 80);
  if (cleanName.length < 2) {
    throw new Error('Workspace name must be at least 2 characters.');
  }

  const slug = slugify(cleanName, `ws-${workspaceId.slice(-6)}`);
  const membershipId = `${user.uid}_${workspaceId}`;
  const defaultEnvironment = params.defaultEnvironment ?? 'production';

  const batch = writeBatch(db);
  const wsData: Record<string, unknown> = {
    id: workspaceId,
    name: cleanName,
    slug,
    type: params.type,
    ownerId: user.uid,
    defaultEnvironment,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.description && params.description.trim().length > 0) {
    wsData.description = clampStr(params.description, 300);
  }

  batch.set(doc(db, 'workspaces', workspaceId), wsData);
  batch.set(doc(db, 'workspaces', workspaceId, 'members', user.uid), {
    uid: user.uid,
    workspaceId,
    displayName: clampStr(params.ownerDisplayName, 120) || 'Owner',
    email: clampStr(params.ownerEmail.toLowerCase(), 254),
    role: 'owner',
    invitedBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'workspaceMemberships', membershipId), {
    uid: user.uid,
    workspaceId,
    workspaceName: cleanName,
    workspaceType: params.type,
    role: 'owner',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${workspaceId}`);
  }

  await recordAuditLog({
    workspaceId,
    resourceId: workspaceId,
    action: 'workspace_created',
    summary: `Created ${params.type} workspace "${cleanName}" (${defaultEnvironment}).`,
  });

  return {
    id: workspaceId,
    name: cleanName,
    slug,
    type: params.type,
    ownerId: user.uid,
    description: params.description ? clampStr(params.description, 300) : undefined,
    defaultEnvironment,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateWorkspace(
  workspaceId: string,
  updates: {
    name?: string;
    type?: WorkspaceType;
    description?: string;
    defaultEnvironment?: ProjectEnvironment;
  }
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    const cleanName = clampStr(updates.name, 80);
    if (cleanName.length < 2) throw new Error('Workspace name must be at least 2 characters.');
    clean.name = cleanName;
    clean.slug = slugify(cleanName, 'workspace');
  }
  if (updates.type !== undefined) clean.type = updates.type;
  if (updates.description !== undefined) clean.description = clampStr(updates.description, 300);
  if (updates.defaultEnvironment !== undefined) {
    clean.defaultEnvironment = updates.defaultEnvironment;
  }

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), clean);
    const user = auth.currentUser;
    if (user && (updates.name !== undefined || updates.type !== undefined)) {
      const idxUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.name !== undefined) idxUpdate.workspaceName = clampStr(updates.name, 80);
      if (updates.type !== undefined) idxUpdate.workspaceType = updates.type;
      await updateDoc(doc(db, 'workspaceMemberships', `${user.uid}_${workspaceId}`), idxUpdate).catch(
        () => undefined
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}`);
  }

  await recordAuditLog({
    workspaceId,
    resourceId: workspaceId,
    action: 'workspace_updated',
    summary: `Updated workspace settings${updates.name ? ` (name: "${updates.name}")` : ''}.`,
  });
}

export async function deleteWorkspace(workspaceId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');

  try {
    // Delete owned workspace sub-resources before removing the workspace & owner membership
    const projectsSnap = await getDocs(collection(db, 'workspaces', workspaceId, 'projects'));
    for (const p of projectsSnap.docs) {
      await deleteDoc(p.ref);
    }
    const notifsSnap = await getDocs(collection(db, 'workspaces', workspaceId, 'notifications'));
    for (const n of notifsSnap.docs) {
      await deleteDoc(n.ref);
    }
    const intSnap = await getDocs(collection(db, 'workspaces', workspaceId, 'integrations'));
    for (const i of intSnap.docs) {
      await deleteDoc(i.ref);
    }
    const membersSnap = await getDocs(collection(db, 'workspaces', workspaceId, 'members'));
    for (const m of membersSnap.docs) {
      if (m.id !== user.uid) {
        await deleteDoc(doc(db, 'workspaceMemberships', `${m.id}_${workspaceId}`)).catch(() => undefined);
        await deleteDoc(m.ref);
      }
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', workspaceId));
    batch.delete(doc(db, 'workspaces', workspaceId, 'members', user.uid));
    batch.delete(doc(db, 'workspaceMemberships', `${user.uid}_${workspaceId}`));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${workspaceId}`);
  }
}

// --- Team Members & Invitations ---
export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberUid: string,
  role: Exclude<WorkspaceRole, 'owner'>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'members', memberUid), {
      role,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'workspaceMemberships', `${memberUid}_${workspaceId}`), {
      role,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}/members/${memberUid}`);
  }

  await recordAuditLog({
    workspaceId,
    resourceId: memberUid,
    action: 'member_updated',
    summary: `Updated member ${memberUid} role to ${role}.`,
  });
}

export async function removeWorkspaceMember(workspaceId: string, memberUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'members', memberUid));
    await deleteDoc(doc(db, 'workspaceMemberships', `${memberUid}_${workspaceId}`)).catch(
      () => undefined
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${workspaceId}/members/${memberUid}`);
  }

  await recordAuditLog({
    workspaceId,
    resourceId: memberUid,
    action: 'member_removed',
    summary: `Removed member ${memberUid} from workspace.`,
  });
}

export async function createWorkspaceInvitation(params: {
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: Exclude<WorkspaceRole, 'owner'>;
  invitedByName: string;
}): Promise<WorkspaceInvitationRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');

  const cleanEmail = clampStr(params.email.toLowerCase(), 254);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const invitationId = makeClientId('inv');
  try {
    await setDoc(doc(db, 'workspaceInvitations', invitationId), {
      id: invitationId,
      workspaceId: params.workspaceId,
      workspaceName: clampStr(params.workspaceName, 80),
      email: cleanEmail,
      role: params.role,
      status: 'pending',
      invitedBy: user.uid,
      invitedByName: clampStr(params.invitedByName, 120) || 'Team Admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaceInvitations/${invitationId}`);
  }

  await createWorkspaceNotification({
    workspaceId: params.workspaceId,
    type: 'team_invitation',
    severity: 'info',
    title: 'Team Invitation Sent',
    message: `Invited ${cleanEmail} as ${params.role} to ${params.workspaceName}.`,
  });

  await recordAuditLog({
    workspaceId: params.workspaceId,
    resourceId: invitationId,
    action: 'member_invited',
    summary: `Invited ${cleanEmail} to join workspace with role "${params.role}".`,
  });

  return {
    id: invitationId,
    workspaceId: params.workspaceId,
    workspaceName: clampStr(params.workspaceName, 80),
    email: cleanEmail,
    role: params.role,
    status: 'pending',
    invitedBy: user.uid,
    invitedByName: clampStr(params.invitedByName, 120) || 'Team Admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function acceptWorkspaceInvitation(
  invitation: WorkspaceInvitationRecord,
  displayName: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Authentication required.');

  const batch = writeBatch(db);
  batch.set(doc(db, 'workspaces', invitation.workspaceId, 'members', user.uid), {
    uid: user.uid,
    workspaceId: invitation.workspaceId,
    displayName: clampStr(displayName, 120) || 'Team Member',
    email: clampStr(user.email.toLowerCase(), 254),
    role: invitation.role,
    invitedBy: invitation.invitedBy,
    invitationId: invitation.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'workspaceMemberships', `${user.uid}_${invitation.workspaceId}`), {
    uid: user.uid,
    workspaceId: invitation.workspaceId,
    workspaceName: clampStr(invitation.workspaceName, 80),
    workspaceType: 'team',
    role: invitation.role,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'workspaceInvitations', invitation.id), {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaceInvitations/${invitation.id}`);
  }
}

export async function revokeWorkspaceInvitation(invitationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'workspaceInvitations', invitationId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaceInvitations/${invitationId}`);
  }
}

// --- Projects ---
export async function createProject(params: {
  workspaceId: string;
  name: string;
  description?: string;
  framework?: string;
  githubRepoFullName?: string;
  githubBranch?: string;
  githubLastCommitSha?: string;
  environment: ProjectEnvironment;
  stableVersion: string;
  candidateVersion: string;
  targetUrl?: string;
  candidateUrl?: string;
  healthCheckPath?: string;
  transactionTemplateId?: ProjectRecord['transactionTemplateId'];
  authorizedTarget: boolean;
}): Promise<ProjectRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');

  const cleanName = clampStr(params.name, 80);
  if (cleanName.length < 2) throw new Error('Project name must be at least 2 characters.');
  if (!params.authorizedTarget) {
    throw new Error('Only explicitly authorized applications may be connected to DeployShield.');
  }

  const projectId = makeClientId('proj');
  const slug = slugify(cleanName, `proj-${projectId.slice(-6)}`);
  const stableVersion = clampStr(params.stableVersion, 40) || 'v1.0.0';
  const candidateVersion = clampStr(params.candidateVersion, 40) || 'v2.0.0-rc1';

  const payload: Record<string, unknown> = {
    id: projectId,
    workspaceId: params.workspaceId,
    name: cleanName,
    slug,
    environment: params.environment,
    stableVersion,
    candidateVersion,
    authorizedTarget: true,
    status: 'active',
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.description && params.description.trim().length > 0) {
    payload.description = clampStr(params.description, 400);
  }
  if (params.framework && params.framework.trim().length > 0) {
    payload.framework = clampStr(params.framework, 80);
  }
  if (params.githubRepoFullName && params.githubRepoFullName.trim().length > 0) {
    payload.githubRepoFullName = clampStr(params.githubRepoFullName, 200);
  }
  if (params.githubBranch && params.githubBranch.trim().length > 0) {
    payload.githubBranch = clampStr(params.githubBranch, 120);
  }
  if (params.githubLastCommitSha && params.githubLastCommitSha.trim().length > 0) {
    payload.githubLastCommitSha = clampStr(params.githubLastCommitSha, 64);
  }
  if (params.targetUrl && params.targetUrl.trim().length > 0) {
    payload.targetUrl = clampStr(params.targetUrl, 300);
  }
  if (params.candidateUrl && params.candidateUrl.trim().length > 0) {
    payload.candidateUrl = clampStr(params.candidateUrl, 300);
  }
  if (params.healthCheckPath && params.healthCheckPath.trim().length > 0) {
    payload.healthCheckPath = clampStr(params.healthCheckPath, 160);
  }
  if (params.transactionTemplateId && params.transactionTemplateId.trim().length > 0) {
    payload.transactionTemplateId = clampStr(params.transactionTemplateId, 80);
  }

  try {
    await setDoc(doc(db, 'workspaces', params.workspaceId, 'projects', projectId), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `workspaces/${params.workspaceId}/projects/${projectId}`
    );
  }

  await recordAuditLog({
    workspaceId: params.workspaceId,
    projectId,
    resourceId: projectId,
    action: 'project_created',
    summary: `Created project "${cleanName}" (${params.environment}, stable ${stableVersion}, candidate ${candidateVersion}).`,
  });

  return {
    id: projectId,
    workspaceId: params.workspaceId,
    name: cleanName,
    slug,
    description: params.description ? clampStr(params.description, 400) : undefined,
    framework: params.framework ? clampStr(params.framework, 80) : undefined,
    githubRepoFullName: params.githubRepoFullName ? clampStr(params.githubRepoFullName, 200) : undefined,
    githubBranch: params.githubBranch ? clampStr(params.githubBranch, 120) : undefined,
    githubLastCommitSha: params.githubLastCommitSha ? clampStr(params.githubLastCommitSha, 64) : undefined,
    environment: params.environment,
    stableVersion,
    candidateVersion,
    targetUrl: params.targetUrl ? clampStr(params.targetUrl, 300) : undefined,
    candidateUrl: params.candidateUrl ? clampStr(params.candidateUrl, 300) : undefined,
    healthCheckPath: params.healthCheckPath ? clampStr(params.healthCheckPath, 160) : undefined,
    transactionTemplateId: params.transactionTemplateId,
    authorizedTarget: true,
    status: 'active',
    createdBy: user.uid,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateProject(
  workspaceId: string,
  projectId: string,
  updates: Partial<{
    name: string;
    description: string;
    framework: string;
    githubRepoFullName: string;
    githubBranch: string;
    githubLastCommitSha: string;
    environment: ProjectEnvironment;
    stableVersion: string;
    candidateVersion: string;
    targetUrl: string;
    candidateUrl: string;
    healthCheckPath: string;
    transactionTemplateId: ProjectRecord['transactionTemplateId'];
    authorizedTarget: boolean;
    status: 'active' | 'archived';
  }>
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    const cleanName = clampStr(updates.name, 80);
    if (cleanName.length < 2) throw new Error('Project name must be at least 2 characters.');
    clean.name = cleanName;
    clean.slug = slugify(cleanName, 'project');
  }
  if (updates.description !== undefined) clean.description = clampStr(updates.description, 400);
  if (updates.framework !== undefined) clean.framework = clampStr(updates.framework, 80);
  if (updates.githubRepoFullName !== undefined) clean.githubRepoFullName = clampStr(updates.githubRepoFullName, 200);
  if (updates.githubBranch !== undefined) clean.githubBranch = clampStr(updates.githubBranch, 120);
  if (updates.githubLastCommitSha !== undefined) clean.githubLastCommitSha = clampStr(updates.githubLastCommitSha, 64);
  if (updates.environment !== undefined) clean.environment = updates.environment;
  if (updates.stableVersion !== undefined) clean.stableVersion = clampStr(updates.stableVersion, 40) || 'v1.0.0';
  if (updates.candidateVersion !== undefined) clean.candidateVersion = clampStr(updates.candidateVersion, 40) || 'v2.0.0-rc1';
  if (updates.targetUrl !== undefined) clean.targetUrl = clampStr(updates.targetUrl, 300);
  if (updates.candidateUrl !== undefined) clean.candidateUrl = clampStr(updates.candidateUrl, 300);
  if (updates.healthCheckPath !== undefined) clean.healthCheckPath = clampStr(updates.healthCheckPath, 160);
  if (updates.transactionTemplateId !== undefined) clean.transactionTemplateId = clampStr(updates.transactionTemplateId, 80);
  if (updates.authorizedTarget !== undefined) clean.authorizedTarget = updates.authorizedTarget;
  if (updates.status !== undefined) clean.status = updates.status;

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'projects', projectId), clean);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/projects/${projectId}`
    );
  }

  await recordAuditLog({
    workspaceId,
    projectId,
    resourceId: projectId,
    action: updates.status === 'archived' ? 'project_archived' : 'project_updated',
    summary:
      updates.status === 'archived'
        ? `Archived project ${projectId}.`
        : `Updated project ${projectId} configuration.`,
  });
}

export async function deleteProject(workspaceId: string, projectId: string, projectName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `workspaces/${workspaceId}/projects/${projectId}`
    );
  }

  await recordAuditLog({
    workspaceId,
    projectId,
    resourceId: projectId,
    action: 'project_deleted',
    summary: `Deleted project "${projectName}" (${projectId}).`,
  });
}

// --- Notifications ---
export async function createWorkspaceNotification(params: {
  workspaceId: string;
  projectId?: string;
  type: NotificationType;
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const notificationId = makeClientId('ntf');
  const payload: Record<string, unknown> = {
    id: notificationId,
    workspaceId: params.workspaceId,
    type: params.type,
    severity: params.severity,
    title: clampStr(params.title, 140),
    message: sanitizeSummary(params.message).slice(0, 500),
    read: false,
    actorUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.projectId) {
    payload.projectId = clampStr(params.projectId, 128);
  }

  try {
    await setDoc(doc(db, 'workspaces', params.workspaceId, 'notifications', notificationId), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `workspaces/${params.workspaceId}/notifications/${notificationId}`
    );
  }
}

export async function markNotificationRead(
  workspaceId: string,
  notificationId: string,
  read: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'notifications', notificationId), {
      read,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/notifications/${notificationId}`
    );
  }
}

export async function markAllNotificationsRead(
  workspaceId: string,
  notifications: NotificationRecord[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;

  const batch = writeBatch(db);
  for (const item of unread.slice(0, 200)) {
    batch.update(doc(db, 'workspaces', workspaceId, 'notifications', item.id), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}/notifications`);
  }
}

// --- Immutable Audit Logs ---
export async function recordAuditLog(params: {
  workspaceId: string;
  projectId?: string;
  resourceId?: string;
  action: AuditAction;
  summary: string;
  previousState?: string;
  resultingState?: string;
  correlationId?: string;
  outcome?: 'success' | 'blocked' | 'failed';
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const logId = makeClientId('aud');
  const payload: Record<string, unknown> = {
    id: logId,
    workspaceId: params.workspaceId,
    actorUid: user.uid,
    actorEmail: clampStr(user.email ?? 'verified-user@local', 254),
    action: params.action,
    summary: sanitizeSummary(params.summary),
    outcome: params.outcome ?? 'success',
    createdAt: serverTimestamp(),
  };
  if (params.projectId) payload.projectId = clampStr(params.projectId, 128);
  if (params.resourceId) payload.resourceId = clampStr(params.resourceId, 128);
  if (params.previousState) payload.previousState = clampStr(params.previousState, 950);
  if (params.resultingState) payload.resultingState = clampStr(params.resultingState, 950);
  if (params.correlationId) payload.correlationId = clampStr(params.correlationId, 120);

  try {
    await setDoc(doc(db, 'workspaces', params.workspaceId, 'auditLogs', logId), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `workspaces/${params.workspaceId}/auditLogs/${logId}`
    );
  }
}

// --- Non-Secret Workspace Integration Metadata ---
export async function upsertIntegrationConfig(params: {
  workspaceId: string;
  provider: IntegrationProviderId;
  enabled: boolean;
  region?: string;
  endpoint?: string;
  repository?: string;
  notes?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');

  const integrationId = `int-${params.provider}`;
  const ref = doc(db, 'workspaces', params.workspaceId, 'integrations', integrationId);
  const existing = await getDoc(ref);

  const fields: Record<string, unknown> = {
    enabled: params.enabled,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  };
  if (params.region !== undefined) fields.region = clampStr(params.region, 64);
  if (params.endpoint !== undefined) fields.endpoint = clampStr(params.endpoint, 300);
  if (params.repository !== undefined) fields.repository = clampStr(params.repository, 200);
  if (params.notes !== undefined) fields.notes = sanitizeSummary(params.notes).slice(0, 300);

  try {
    if (existing.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        id: integrationId,
        workspaceId: params.workspaceId,
        provider: params.provider,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${params.workspaceId}/integrations/${integrationId}`
    );
  }

  await recordAuditLog({
    workspaceId: params.workspaceId,
    resourceId: integrationId,
    action: 'integration_updated',
    summary: `Updated ${params.provider.toUpperCase()} integration settings (enabled: ${params.enabled}).`,
  });
}

// --- Mappers for Snapshot Listeners ---
export function mapMembershipDoc(id: string, d: Record<string, unknown>): WorkspaceMembershipRecord {
  return {
    id,
    uid: String(d.uid ?? ''),
    workspaceId: String(d.workspaceId ?? ''),
    workspaceName: String(d.workspaceName ?? ''),
    workspaceType: (d.workspaceType as WorkspaceType) ?? 'personal',
    role: (d.role as WorkspaceRole) ?? 'viewer',
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function mapWorkspaceDoc(id: string, d: Record<string, unknown>): WorkspaceRecord {
  return {
    id,
    name: String(d.name ?? ''),
    slug: String(d.slug ?? ''),
    type: (d.type as WorkspaceType) ?? 'personal',
    ownerId: String(d.ownerId ?? ''),
    description: typeof d.description === 'string' ? d.description : undefined,
    defaultEnvironment: (d.defaultEnvironment as ProjectEnvironment) ?? 'production',
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function mapMemberDoc(d: Record<string, unknown>): WorkspaceMemberRecord {
  return {
    uid: String(d.uid ?? ''),
    workspaceId: String(d.workspaceId ?? ''),
    displayName: String(d.displayName ?? ''),
    email: String(d.email ?? ''),
    role: (d.role as WorkspaceRole) ?? 'viewer',
    invitedBy: String(d.invitedBy ?? ''),
    invitationId: typeof d.invitationId === 'string' ? d.invitationId : undefined,
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function mapInvitationDoc(id: string, d: Record<string, unknown>): WorkspaceInvitationRecord {
  return {
    id,
    workspaceId: String(d.workspaceId ?? ''),
    workspaceName: String(d.workspaceName ?? ''),
    email: String(d.email ?? ''),
    role: (d.role as Exclude<WorkspaceRole, 'owner'>) ?? 'viewer',
    status: (d.status as WorkspaceInvitationRecord['status']) ?? 'pending',
    invitedBy: String(d.invitedBy ?? ''),
    invitedByName: String(d.invitedByName ?? ''),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function mapProjectDoc(id: string, d: Record<string, unknown>): ProjectRecord {
  return {
    id,
    workspaceId: String(d.workspaceId ?? ''),
    name: String(d.name ?? ''),
    slug: String(d.slug ?? ''),
    description: typeof d.description === 'string' ? d.description : undefined,
    framework: typeof d.framework === 'string' ? d.framework : undefined,
    githubRepoFullName: typeof d.githubRepoFullName === 'string' ? d.githubRepoFullName : undefined,
    githubBranch: typeof d.githubBranch === 'string' ? d.githubBranch : undefined,
    githubLastCommitSha: typeof d.githubLastCommitSha === 'string' ? d.githubLastCommitSha : undefined,
    environment: (d.environment as ProjectEnvironment) ?? 'production',
    stableVersion: String(d.stableVersion ?? 'v1.0.0'),
    candidateVersion: String(d.candidateVersion ?? 'v2.0.0-rc1'),
    targetUrl: typeof d.targetUrl === 'string' ? d.targetUrl : undefined,
    candidateUrl: typeof d.candidateUrl === 'string' ? d.candidateUrl : undefined,
    healthCheckPath: typeof d.healthCheckPath === 'string' ? d.healthCheckPath : undefined,
    transactionTemplateId:
      typeof d.transactionTemplateId === 'string'
        ? (d.transactionTemplateId as ProjectRecord['transactionTemplateId'])
        : undefined,
    authorizedTarget: Boolean(d.authorizedTarget),
    status: d.status === 'archived' ? 'archived' : 'active',
    createdBy: String(d.createdBy ?? ''),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function mapNotificationDoc(id: string, d: Record<string, unknown>): NotificationRecord {
  return {
    id,
    workspaceId: String(d.workspaceId ?? ''),
    projectId: typeof d.projectId === 'string' ? d.projectId : undefined,
    type: (d.type as NotificationType) ?? 'deployment_started',
    severity: (d.severity as NotificationRecord['severity']) ?? 'info',
    title: String(d.title ?? ''),
    message: String(d.message ?? ''),
    read: Boolean(d.read),
    actorUid: String(d.actorUid ?? ''),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function mapAuditLogDoc(id: string, d: Record<string, unknown>): AuditLogRecord {
  return {
    id,
    workspaceId: String(d.workspaceId ?? ''),
    projectId: typeof d.projectId === 'string' ? d.projectId : undefined,
    resourceId: typeof d.resourceId === 'string' ? d.resourceId : undefined,
    actorUid: String(d.actorUid ?? ''),
    actorEmail: String(d.actorEmail ?? ''),
    action: (d.action as AuditAction) ?? 'login',
    summary: String(d.summary ?? ''),
    previousState: typeof d.previousState === 'string' ? d.previousState : undefined,
    resultingState: typeof d.resultingState === 'string' ? d.resultingState : undefined,
    correlationId: typeof d.correlationId === 'string' ? d.correlationId : undefined,
    outcome:
      d.outcome === 'blocked' || d.outcome === 'failed' || d.outcome === 'success'
        ? d.outcome
        : 'success',
    createdAt: toIso(d.createdAt),
  };
}

export function mapIntegrationDoc(id: string, d: Record<string, unknown>): IntegrationConfigRecord {
  return {
    id,
    workspaceId: String(d.workspaceId ?? ''),
    provider: (d.provider as IntegrationProviderId) ?? 'aws',
    enabled: Boolean(d.enabled),
    region: typeof d.region === 'string' ? d.region : undefined,
    endpoint: typeof d.endpoint === 'string' ? d.endpoint : undefined,
    repository: typeof d.repository === 'string' ? d.repository : undefined,
    notes: typeof d.notes === 'string' ? d.notes : undefined,
    updatedBy: String(d.updatedBy ?? ''),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export { collection, doc, orderBy, query, where };
