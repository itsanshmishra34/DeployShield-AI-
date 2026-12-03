import { readWebConfig } from './webConfig.ts';
import type { NextFunction, Request, Response } from 'express';
import type { ServerAuthIdentity, WorkspaceRole } from '../src/types.ts';
import {
  deriveSessionId,
  recordSecurityEvent,
  registerOrTouchSession,
} from './securityCenter.ts';

let authTestOverrides: {
  verifyToken?: (token: string) => Promise<ServerAuthIdentity>;
  resolveMembership?: (identity: ServerAuthIdentity, workspaceId: string) => Promise<WorkspaceRole | null>;
} = {};

export function setAuthTestOverrides(overrides: {
  verifyToken?: ((token: string) => Promise<ServerAuthIdentity>) | null;
  resolveMembership?: ((identity: ServerAuthIdentity, workspaceId: string) => Promise<WorkspaceRole | null>) | null;
}) {
  authTestOverrides = {
    verifyToken: overrides.verifyToken ?? undefined,
    resolveMembership: overrides.resolveMembership ?? undefined,
  };
}

async function providerRequest(path:string, token:string, payload?:unknown) {
  const {url,publishableKey}=readWebConfig();
  if (!url || !publishableKey) throw new Error('Supabase is not configured.');
  return fetch(url+path,{method:payload===undefined?'GET':'POST',
    headers:{apikey:publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:payload===undefined?undefined:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(8000)});
}
async function documents(target:string,token:string,listing=false) {
  const res=await providerRequest('/rest/v1/rpc/ds_read',token,{target,listing});
  if(!res.ok) throw new Error('Workspace lookup unavailable.');
  return await res.json() as {path:string,body:Record<string,unknown>}[];
}
export async function hasSingleOwnerMembership(req:Request):Promise<boolean>{
  if(req.workspaceRole!=='owner' || !req.workspaceId || !req.authIdentity)return false;
  const rows=await documents('workspaces/'+req.workspaceId+'/members',extractBearerToken(req)!,true);
  return rows.length===1 && rows[0].body.uid===req.authIdentity.uid && rows[0].body.role==='owner';
}
async function readMemberRole(identity:ServerAuthIdentity,workspace:string,token:string):Promise<WorkspaceRole|null>{
  const rows=await documents('workspaces/'+workspace+'/members/'+identity.uid,token);
  const role=rows[0]?.body.role as WorkspaceRole;
  return VALID_ROLES.includes(role) ? role : null;
}
export async function verifyProviderToken(token:string):Promise<ServerAuthIdentity>{
  if(process.env.NODE_ENV==='test' && authTestOverrides.verifyToken)return authTestOverrides.verifyToken(token);
  const res=await providerRequest('/auth/v1/user',token);
  if(!res.ok) throw new Error('Session rejected.');
  const u=await res.json();
  const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
  if(!u.id || claims.sub!==u.id || claims.aud!=='authenticated' || !Number.isFinite(claims.exp) || claims.exp<=Date.now()/1000) throw new Error('Invalid session.');
  // AMR records the actual authentication event. Token refresh must not reset its age.
  const authTime=Math.max(0,...(Array.isArray(claims.amr)?claims.amr:[]).map((a:{timestamp:number})=>Number.isFinite(a.timestamp)?a.timestamp:0));
  return {uid:u.id,email:u.email||'',emailVerified:!!u.email_confirmed_at && !u.is_anonymous,
    name:u.user_metadata?.full_name||'User',picture:u.user_metadata?.avatar_url||null,authTime,
    exp:claims.exp,identityProvider:readWebConfig().url!,sessionId:deriveSessionId(u.id,authTime)};
}

declare global {
  namespace Express {
    interface Request {
      authIdentity?: ServerAuthIdentity;
      workspaceId?: string;
      projectId?: string;
      workspaceRole?: WorkspaceRole;
      registeredTargets?: string[];
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization') ?? req.header('Authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

const VALID_ROLES: WorkspaceRole[] = [
  'owner',
  'admin',
  'developer',
  'security_auditor',
  'viewer',
];

// Auth attempt rate limiter per IP
const failedAuthWindows = new Map<string, { count: number; windowStartMs: number }>();

function checkFailedAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = failedAuthWindows.get(ip);
  if (!entry || now - entry.windowStartMs > 60_000) {
    failedAuthWindows.set(ip, { count: 1, windowStartMs: now });
    return true;
  }
  entry.count += 1;
  return entry.count <= 25;
}

export async function requireUserAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const rawWorkspace = req.header('x-workspace-id');
  const workspaceId =
    rawWorkspace && /^[a-zA-Z0-9_-]{3,80}$/.test(rawWorkspace.trim())
      ? rawWorkspace.trim()
      : 'default';

  const token = extractBearerToken(req);
  if (!token) {
    recordSecurityEvent({
      workspaceId,
      category: 'authentication',
      severity: 'Medium',
      actorUid: 'anonymous',
      actorEmail: 'unauthenticated@client',
      title: 'Unauthenticated API Request Blocked',
      detail: `Missing Bearer token on ${req.method} ${req.path}.`,
      endpoint: `${req.method} ${req.path}`,
      outcome: 'blocked',
    });
    res.status(401).json({
      error: 'Authentication required. Please sign in with your DeployShield account.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  try {
    const identity = await verifyProviderToken(token);
    if (!identity.emailVerified) {
      recordSecurityEvent({
        workspaceId,
        category: 'authentication',
        severity: 'Medium',
        actorUid: identity.uid,
        actorEmail: identity.email || 'unverified@user',
        title: 'Unverified Email Token Blocked',
        detail: `Account ${identity.email} attempted API access before verifying email.`,
        endpoint: `${req.method} ${req.path}`,
        outcome: 'blocked',
      });
      res.status(403).json({
        error: 'Email verification required before accessing protected workspace resources.',
        code: 'EMAIL_VERIFICATION_REQUIRED',
      });
      return;
    }

    req.authIdentity = identity;
    req.workspaceId = workspaceId;

    const rawProject = req.header('x-project-id');
    if (rawProject && /^[a-zA-Z0-9_-]{3,80}$/.test(rawProject.trim())) {
      req.projectId = rawProject.trim();
    }

    let resolvedRole: WorkspaceRole = 'viewer';
    const identityOnly = req.route?.path === '/api/auth/session' && !rawWorkspace;
    if (!identityOnly && (!rawWorkspace || rawWorkspace.trim() !== workspaceId)) {
      res.status(400).json({ error: 'Select a workspace.', code: 'WORKSPACE_REQUIRED' });
      return;
    }
    if (!identityOnly) {
      let membershipRole: WorkspaceRole | null;
      try {
        membershipRole = process.env.NODE_ENV === 'test' && authTestOverrides.resolveMembership
          ? await authTestOverrides.resolveMembership(identity, workspaceId)
          : await readMemberRole(identity, workspaceId, token);
      } catch {
        res.status(503).json({ error: 'Workspace membership could not be verified. Check the configured Supabase database.', code: 'MEMBERSHIP_UNAVAILABLE' });
        return;
      }
      if (membershipRole === null) {
        recordSecurityEvent({
          workspaceId,
          category: 'authorization',
          severity: 'Medium',
          actorUid: identity.uid,
          actorEmail: identity.email,
          title: 'Cross-Workspace Access Blocked',
          detail: `User ${identity.email} is not a member of workspace ${workspaceId}.`,
          endpoint: `${req.method} ${req.path}`,
          outcome: 'blocked',
        });
        res.status(403).json({
          error: `You are not a member of workspace "${workspaceId}".`,
          code: 'WORKSPACE_MEMBERSHIP_REQUIRED',
        });
        return;
      }
      if (rawProject && !(process.env.NODE_ENV === 'test' && authTestOverrides.resolveMembership)) {
        if (!req.projectId) { res.status(400).json({error: 'Invalid project identifier.'}); return; }
        try {
          const rows=await documents('workspaces/'+workspaceId+'/projects/'+req.projectId,token);
          if(!rows.length){res.status(403).json({error:'Project unavailable.'});return;}
          const fields=rows[0].body;
          if(['development','staging'].includes(String(fields.environment)) && fields.authorizedTarget===true)
            req.registeredTargets=[fields.targetUrl,fields.candidateUrl].filter((v):v is string=>typeof v==='string');
        } catch { res.status(503).json({error: 'Project lookup unavailable.'}); return; }
      }
      resolvedRole = membershipRole;
    }
    req.workspaceRole = resolvedRole;

    const { session, isRevoked } = registerOrTouchSession({
      uid: identity.uid,
      email: identity.email,
      workspaceId,
      role: req.workspaceRole,
      authTimeSec: identity.authTime,
      expSec: identity.exp,
      userAgent: req.header('user-agent') ?? 'Web Client',
      ipAddress: req.ip || '127.0.0.1',
    });

    req.authIdentity.sessionId = session.sessionId;

    if (isRevoked) {
      recordSecurityEvent({
        workspaceId,
        category: 'session_security',
        severity: 'High',
        actorUid: identity.uid,
        actorEmail: identity.email,
        title: 'Revoked Session Token Rejected',
        detail: `Rejected request from revoked session ${session.sessionId} on ${req.method} ${req.path}.`,
        endpoint: `${req.method} ${req.path}`,
        outcome: 'blocked',
      });
      res.status(401).json({
        error: 'This session has been revoked. Please sign in again.',
        code: 'SESSION_REVOKED',
      });
      return;
    }

    next();
  } catch (error) {
    const ip = req.ip || '127.0.0.1';
    const withinLimit = checkFailedAuthRateLimit(ip);
    const message =
      error instanceof Error ? error.message : 'Invalid or expired authentication token.';

    recordSecurityEvent({
      workspaceId,
      category: 'authentication',
      severity: withinLimit ? 'Medium' : 'High',
      actorUid: 'unknown',
      actorEmail: 'failed-auth@client',
      title: withinLimit
        ? 'Failed Token Verification'
        : 'Excessive Failed Authentication Attempts',
      detail: `${message} (${req.method} ${req.path})`,
      endpoint: `${req.method} ${req.path}`,
      outcome: 'blocked',
    });

    if (!withinLimit) {
      res.status(429).json({
        error: 'Too many failed authentication attempts. Please wait 60 seconds.',
        code: 'AUTH_RATE_LIMITED',
      });
      return;
    }

    res.status(401).json({
      error: "Session verification failed. Sign in again.",
      code: 'INVALID_AUTH_TOKEN',
    });
  }
}

export function requireWorkspaceRole(allowedRoles: WorkspaceRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = req.workspaceRole ?? 'viewer';
    if (!allowedRoles.includes(role)) {
      recordSecurityEvent({
        workspaceId: req.workspaceId ?? 'default',
        category: 'authorization',
        severity: 'Medium',
        actorUid: req.authIdentity?.uid ?? 'unknown',
        actorEmail: req.authIdentity?.email ?? 'unknown@user',
        title: 'RBAC Permission Violation Blocked',
        detail: `Role '${role}' denied access to ${req.method} ${req.path}. Required: [${allowedRoles.join(', ')}].`,
        endpoint: `${req.method} ${req.path}`,
        outcome: 'blocked',
      });
      res.status(403).json({
        error: `Insufficient workspace permissions. Required role: ${allowedRoles.join(' or ')}. Current role: ${role}.`,
        code: 'INSUFFICIENT_ROLE_PERMISSIONS',
      });
      return;
    }
    next();
  };
}

export function requireRecentReauth(req: Request, res: Response): boolean {
  const identity = req.authIdentity;
  if (!identity) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    return false;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenAgeSec = nowSec - identity.authTime;
  if (tokenAgeSec > 15 * 60) {
    recordSecurityEvent({
      workspaceId: req.workspaceId ?? 'default',
      category: 'session_security',
      severity: 'Medium',
      actorUid: identity.uid,
      actorEmail: identity.email,
      title: 'Step-Up Reauthentication Required',
      detail: `Blocked sensitive operation on ${req.method} ${req.path} because session authTime is ${Math.round(tokenAgeSec / 60)}m old without step-up confirmation.`,
      endpoint: `${req.method} ${req.path}`,
      outcome: 'blocked',
    });
    res.status(403).json({
      error:
        'Step-up reauthentication is required before performing this sensitive security operation.',
      code: 'REAUTHENTICATION_REQUIRED',
    });
    return false;
  }
  return true;
}
