import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from '../lib/identity';
import { onSnapshot } from '../lib/documents';
import type {
  AuditLogRecord,
  IntegrationConfigRecord,
  NotificationRecord,
  ProjectRecord,
  ServerAuthIdentity,
  ThemePreference,
  UserPrivateRecord,
  UserProfileRecord,
  WorkspaceInvitationRecord,
  WorkspaceMemberRecord,
  WorkspaceMembershipRecord,
  WorkspaceRecord,
  WorkspaceRole,
} from '../types';
import { api, setApiWorkspaceContext } from '../lib/api';
import { getClientAuth, getClientDb, identityConfigured, OperationType } from '../lib/identity';
import {
  collection,
  doc,
  ensureUserDocuments,
  getUserPrivateInfo,
  getUserProfile,
  mapAuditLogDoc,
  mapIntegrationDoc,
  mapInvitationDoc,
  mapMemberDoc,
  mapMembershipDoc,
  mapNotificationDoc,
  mapProjectDoc,
  mapWorkspaceDoc,
  orderBy,
  query,
  recordAuditLog,
  updateUserProfile,
  where,
} from '../lib/firestoreService';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface AuthWorkspaceContextValue {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  serverIdentity: ServerAuthIdentity | null;
  profile: UserProfileRecord | null;
  privateInfo: UserPrivateRecord | null;
  memberships: WorkspaceMembershipRecord[];
  activeWorkspaceId: string | null;
  activeWorkspace: WorkspaceRecord | null;
  myRole: WorkspaceRole | null;
  members: WorkspaceMemberRecord[];
  pendingInvitations: WorkspaceInvitationRecord[];
  sentInvitations: WorkspaceInvitationRecord[];
  projects: ProjectRecord[];
  activeProjectId: string | null;
  activeProject: ProjectRecord | null;
  notifications: NotificationRecord[];
  unreadNotificationCount: number;
  auditLogs: AuditLogRecord[];
  integrationConfigs: IntegrationConfigRecord[];
  workspaceLoading: boolean;
  canEditReleases: boolean;
  canManageWorkspace: boolean;
  canAuditSecurity: boolean;
  isWorkspaceOwner: boolean;
  themePreference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setThemePreference: (pref: ThemePreference) => Promise<void>;
  selectWorkspace: (workspaceId: string) => Promise<void>;
  selectProject: (projectId: string | null) => void;
  refreshUserProfile: () => Promise<void>;
  reloadFirebaseUser: () => Promise<boolean>;
  logout: (reason?: string) => Promise<void>;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AuthWorkspaceContext = createContext<AuthWorkspaceContextValue | null>(null);

const IDLE_SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 60 min inactivity expiration

export function AuthWorkspaceProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [serverIdentity, setServerIdentity] = useState<ServerAuthIdentity | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateRecord | null>(null);

  const [memberships, setMemberships] = useState<WorkspaceMembershipRecord[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceRecord | null>(null);
  const [members, setMembers] = useState<WorkspaceMemberRecord[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<WorkspaceInvitationRecord[]>([]);
  const [sentInvitations, setSentInvitations] = useState<WorkspaceInvitationRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [integrationConfigs, setIntegrationConfigs] = useState<IntegrationConfigRecord[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [themePreference, setThemePrefState] = useState<ThemePreference>('light');
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const loginLoggedForWorkspaceRef = useRef<Set<string>>(new Set());
  const lastActivityRef = useRef<number>(Date.now());

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Track system dark preference
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    themePreference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [resolvedTheme]);

  const setThemePreference = useCallback(
    async (pref: ThemePreference) => {
      setThemePrefState(pref);
      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          await updateUserProfile(firebaseUser.uid, { themePreference: pref });
          setProfile((prev) => (prev ? { ...prev, themePreference: pref } : prev));
        } catch {
          // Non-fatal
        }
      }
    },
    [firebaseUser]
  );

  const logout = useCallback(
    async (reason?: string) => {
      setApiWorkspaceContext(null, null);
      loginLoggedForWorkspaceRef.current.clear();
      await firebaseSignOut(getClientAuth());
      setServerIdentity(null);
      setProfile(null);
      setPrivateInfo(null);
      setMemberships([]);
      setActiveWorkspaceId(null);
      setActiveWorkspace(null);
      setMembers([]);
      setProjects([]);
      setActiveProjectId(null);
      setNotifications([]);
      setAuditLogs([]);
      setIntegrationConfigs([]);
      setPendingInvitations([]);
      setSentInvitations([]);
      history.replaceState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
      if (reason) {
        pushToast({ title: 'Signed out', description: reason, variant: 'info' });
      }
    },
    [pushToast]
  );

  // Session inactivity timeout enforcement
  useEffect(() => {
    if (!firebaseUser) return;
    const updateActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, updateActivity, { passive: true }));

    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current > IDLE_SESSION_TIMEOUT_MS) {
        void logout('Your session expired due to inactivity. Please sign in again.');
      }
    }, 30_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, updateActivity));
      window.clearInterval(timer);
    };
  }, [firebaseUser, logout]);

  const reportReadError = useCallback((error: Error, _operation: OperationType, path: string) => {
    pushToast({ title: 'Workspace data unavailable', description: path + ' — ' + error.message, variant: 'error' });
  }, [pushToast]);

  const hydrateVerifiedUser = useCallback(async (user: FirebaseUser) => {
    if (!user.emailVerified) {
      setServerIdentity(null);
      setProfile(null);
      setPrivateInfo(null);
      return;
    }

    try {
      const identity = await api.getServerIdentity();
      setServerIdentity(identity);
    } catch (err) {
      console.error('Server identity verification failed:', err);
      setServerIdentity(null);
    }

    const ensuredProfile = await ensureUserDocuments({
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName,
      photoUrl: user.photoURL,
    });
    if (getClientAuth().currentUser?.uid !== user.uid) return;
    setProfile(ensuredProfile);
    setThemePrefState(ensuredProfile.themePreference);

    const priv = await getUserPrivateInfo(user.uid);
    setPrivateInfo(priv);
  }, []);

  // Auth state listener
  useEffect(() => {
    if (!identityConfigured) { setAuthReady(true); return; }
    const unsubscribe = onAuthStateChanged(getClientAuth(), async (user) => {
      setAuthReady(false);
      setFirebaseUser(user);
      lastActivityRef.current = Date.now();
      if (!user) {
        setServerIdentity(null);
        setProfile(null);
        setPrivateInfo(null);
        setMemberships([]);
        setActiveWorkspaceId(null);
        setActiveWorkspace(null);
        setMembers([]);
        setProjects([]);
        setActiveProjectId(null);
        setNotifications([]);
        setAuditLogs([]);
        setIntegrationConfigs([]);
        setPendingInvitations([]);
        setSentInvitations([]);
        setApiWorkspaceContext(null, null);
        setAuthReady(true);
        return;
      }

      try {
        await hydrateVerifiedUser(user);
      } catch (err) {
        pushToast({ title: 'Could not load your profile', description: err instanceof Error ? err.message : 'Check Firestore configuration and permissions.', variant: 'error' });
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [hydrateVerifiedUser]);

  const reloadFirebaseUser = useCallback(async (): Promise<boolean> => {
    const user = getClientAuth().currentUser;
    if (!user) return false;
    await user.reload();
    await user.getIdToken(true);
    setFirebaseUser(user);
    if (user.emailVerified) {
      await hydrateVerifiedUser(user);
      return true;
    }
    return false;
  }, [hydrateVerifiedUser]);

  const refreshUserProfile = useCallback(async () => {
    const user = getClientAuth().currentUser;
    if (!user || !user.emailVerified) return;
    const next = await getUserProfile(user.uid);
    if (next) {
      setProfile(next);
      setThemePrefState(next.themePreference);
    }
    const priv = await getUserPrivateInfo(user.uid);
    if (priv) setPrivateInfo(priv);
  }, []);

  const verifiedUid = firebaseUser?.emailVerified ? firebaseUser.uid : null;

  // Real-time listener: User's Workspace Memberships & Pending Invitations (ONLY when authReady & verified)
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setMemberships([]);
      setPendingInvitations([]);
      setSentInvitations([]);
      return;
    }

    const qMemberships = query(
      collection(getClientDb(), 'workspaceMemberships'),
      where('uid', '==', firebaseUser.uid)
    );
    const unsubMemberships = onSnapshot(
      qMemberships,
      (snap) => {
        const list = snap.docs
          .map((d) => mapMembershipDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => a.workspaceName.localeCompare(b.workspaceName));
        setMemberships(list);
      },
      (error) => {
        reportReadError(error, OperationType.LIST, 'workspaceMemberships');
      }
    );

    const userEmail = (firebaseUser.email ?? '').toLowerCase();
    const qPending = query(
      collection(getClientDb(), 'workspaceInvitations'),
      where('email', '==', userEmail)
    );
    const unsubPending = onSnapshot(
      qPending,
      (snap) => {
        const list = snap.docs
          .map((d) => mapInvitationDoc(d.id, d.data() as Record<string, unknown>))
          .filter((inv) => inv.status === 'pending');
        setPendingInvitations(list);
      },
      (error) => {
        reportReadError(error, OperationType.LIST, 'workspaceInvitations');
      }
    );

    const qSent = query(
      collection(getClientDb(), 'workspaceInvitations'),
      where('invitedBy', '==', firebaseUser.uid)
    );
    const unsubSent = onSnapshot(
      qSent,
      (snap) => {
        const list = snap.docs
          .map((d) => mapInvitationDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setSentInvitations(list);
      },
      (error) => {
        reportReadError(error, OperationType.LIST, 'workspaceInvitations');
      }
    );

    return () => {
      unsubMemberships();
      unsubPending();
      unsubSent();
    };
  }, [authReady, firebaseUser, verifiedUid]);

  // Select active workspace automatically from profile or first membership
  useEffect(() => {
    if (memberships.length === 0) {
      setActiveWorkspaceId(null);
      setApiWorkspaceContext(null, null);
      return;
    }

    const currentStillValid =
      activeWorkspaceId && memberships.some((m) => m.workspaceId === activeWorkspaceId);
    if (currentStillValid) return;

    const preferred =
      profile?.activeWorkspaceId &&
      memberships.some((m) => m.workspaceId === profile.activeWorkspaceId)
        ? profile.activeWorkspaceId
        : memberships[0].workspaceId;

    setActiveWorkspaceId(preferred);
  }, [memberships, activeWorkspaceId, profile?.activeWorkspaceId]);

  // Keep API headers synced with active workspace, project & RBAC role
  useEffect(() => {
    const computedRole =
      members.find((m) => m.uid === firebaseUser?.uid)?.role ??
      memberships.find((m) => m.workspaceId === activeWorkspaceId)?.role ??
      'viewer';
    setApiWorkspaceContext(activeWorkspaceId, activeProjectId, computedRole);
  }, [activeWorkspaceId, activeProjectId, members, memberships, firebaseUser?.uid]);

  // Real-time listeners for active workspace subcollections
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !activeWorkspaceId) {
      setActiveWorkspace(null);
      setMembers([]);
      setProjects([]);
      setNotifications([]);
      setAuditLogs([]);
      setIntegrationConfigs([]);
      return;
    }

    setWorkspaceLoading(true);
    const wsId = activeWorkspaceId;

    const unsubWorkspace = onSnapshot(
      doc(getClientDb(), 'workspaces', wsId),
      (snap) => {
        if (snap.exists()) {
          setActiveWorkspace(mapWorkspaceDoc(snap.id, snap.data() as Record<string, unknown>));
        } else {
          setActiveWorkspace(null);
        }
        setWorkspaceLoading(false);
      },
      (error) => {
        setWorkspaceLoading(false);
        reportReadError(error, OperationType.GET, `workspaces/${wsId}`);
      }
    );

    const unsubMembers = onSnapshot(
      collection(getClientDb(), 'workspaces', wsId, 'members'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapMemberDoc(d.data() as Record<string, unknown>))
          .sort((a, b) => a.displayName.localeCompare(b.displayName));
        setMembers(list);
      },
      (error) => {
        reportReadError(error, OperationType.LIST, `workspaces/${wsId}/members`);
      }
    );

    const unsubProjects = onSnapshot(
      collection(getClientDb(), 'workspaces', wsId, 'projects'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapProjectDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setProjects(list);
      },
      (error) => {
        reportReadError(error, OperationType.LIST, `workspaces/${wsId}/projects`);
      }
    );

    const unsubNotifs = onSnapshot(
      query(collection(getClientDb(), 'workspaces', wsId, 'notifications'), orderBy('createdAt', 'desc')),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      (error) => {
        reportReadError(error, OperationType.LIST, `workspaces/${wsId}/notifications`);
      }
    );

    const unsubLogs = onSnapshot(
      query(collection(getClientDb(), 'workspaces', wsId, 'auditLogs'), orderBy('createdAt', 'desc')),
      (snap) => {
        setAuditLogs(
          snap.docs.map((d) => mapAuditLogDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      (error) => {
        reportReadError(error, OperationType.LIST, `workspaces/${wsId}/auditLogs`);
      }
    );

    const unsubIntegrations = onSnapshot(
      collection(getClientDb(), 'workspaces', wsId, 'integrations'),
      (snap) => {
        setIntegrationConfigs(
          snap.docs.map((d) => mapIntegrationDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      (error) => {
        reportReadError(error, OperationType.LIST, `workspaces/${wsId}/integrations`);
      }
    );

    // Record login audit event once per session per active workspace
    if (!loginLoggedForWorkspaceRef.current.has(wsId)) {
      loginLoggedForWorkspaceRef.current.add(wsId);
      void recordAuditLog({
        workspaceId: wsId,
        action: 'login',
        summary: `Authenticated session started for ${firebaseUser.email ?? firebaseUser.uid}.`,
      }).catch(() => undefined);
    }

    return () => {
      unsubWorkspace();
      unsubMembers();
      unsubProjects();
      unsubNotifs();
      unsubLogs();
      unsubIntegrations();
    };
  }, [authReady, firebaseUser, verifiedUid, activeWorkspaceId]);

  // Keep activeProjectId synced to an active project in the active workspace
  useEffect(() => {
    const activeList = projects.filter((p) => p.status === 'active');
    if (activeList.length === 0) {
      setActiveProjectId(null);
      return;
    }
    if (activeProjectId && activeList.some((p) => p.id === activeProjectId)) {
      return;
    }
    setActiveProjectId(activeList[0].id);
  }, [projects, activeProjectId]);

  const selectWorkspace = useCallback(
    async (workspaceId: string) => {
      setActiveWorkspaceId(workspaceId);
      setActiveProjectId(null);
      setApiWorkspaceContext(workspaceId, null);
      if (firebaseUser && firebaseUser.emailVerified) {
        await updateUserProfile(firebaseUser.uid, { activeWorkspaceId: workspaceId }).catch(
          () => undefined
        );
      }
    },
    [firebaseUser]
  );

  const selectProject = useCallback(
    (projectId: string | null) => {
      setActiveProjectId(projectId);
      setApiWorkspaceContext(activeWorkspaceId, projectId);
    },
    [activeWorkspaceId]
  );

  const myRole: WorkspaceRole | null = useMemo(() => {
    if (!firebaseUser || !activeWorkspaceId) return null;
    const fromMembers = members.find((m) => m.uid === firebaseUser.uid)?.role;
    if (fromMembers) return fromMembers;
    return memberships.find((m) => m.workspaceId === activeWorkspaceId)?.role ?? null;
  }, [firebaseUser, activeWorkspaceId, members, memberships]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const canEditReleases = myRole === 'owner' || myRole === 'admin' || myRole === 'developer';
  const canManageWorkspace = myRole === 'owner' || myRole === 'admin';
  const canAuditSecurity =
    myRole === 'owner' || myRole === 'admin' || myRole === 'security_auditor';
  const isWorkspaceOwner = myRole === 'owner';

  const value: AuthWorkspaceContextValue = {
    firebaseUser,
    authReady,
    serverIdentity,
    profile,
    privateInfo,
    memberships,
    activeWorkspaceId,
    activeWorkspace,
    myRole,
    members,
    pendingInvitations,
    sentInvitations,
    projects,
    activeProjectId,
    activeProject,
    notifications,
    unreadNotificationCount,
    auditLogs,
    integrationConfigs,
    workspaceLoading,
    canEditReleases,
    canManageWorkspace,
    canAuditSecurity,
    isWorkspaceOwner,
    themePreference,
    resolvedTheme,
    setThemePreference,
    selectWorkspace,
    selectProject,
    refreshUserProfile,
    reloadFirebaseUser,
    logout,
    toasts,
    pushToast,
    dismissToast,
  };

  return (
    <AuthWorkspaceContext.Provider value={value}>
      {children}
    </AuthWorkspaceContext.Provider>
  );
}

export function useAuthWorkspace() {
  const ctx = useContext(AuthWorkspaceContext);
  if (!ctx) {
    throw new Error('useAuthWorkspace must be used within AuthWorkspaceProvider');
  }
  return ctx;
}
