import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { ServerAuthIdentity, WorkspaceRole } from '../src/types';
import {
  deriveSessionId,
  recordSecurityEvent,
  registerOrTouchSession,
} from './securityCenter';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;
let cachedFirebaseProjectId: string | null = null;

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

export function loadFirebaseAppletConfig(): { projectId?: string; apiKey?: string } {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  if (process.env.FIREBASE_PROJECT_ID) {
    cachedFirebaseProjectId = process.env.FIREBASE_PROJECT_ID.trim();
    return cachedFirebaseProjectId;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) {
      cachedFirebaseProjectId = parsed.projectId.trim();
      return cachedFirebaseProjectId;
    }
  } catch {
    // Fallback
  }
  cachedFirebaseProjectId = 'gen-lang-client-0468491544';
  return cachedFirebaseProjectId;
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && now < certCache.expiresAtMs) {
    return certCache.certs;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Google X.509 certs: HTTP ${response.status}`);
  }

  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const certs = (await response.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAtMs: now + Math.max(300, maxAgeSec - 60) * 1000,
  };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export async function verifyFirebaseIdToken(idToken: string): Promise<ServerAuthIdentity> {
  if (process.env.NODE_ENV === 'test' && authTestOverrides.verifyToken) {
    return await authTestOverrides.verifyToken(idToken);
  }

  // Dedicated test-suite hook ONLY active when NODE_ENV === 'test' and DEPLOYSHIELD_TEST_AUTH_SECRET is set
  const testSecret = process.env.DEPLOYSHIELD_TEST_AUTH_SECRET;
  if (
    process.env.NODE_ENV === 'test' &&
    testSecret &&
    idToken.startsWith(`test-token:${testSecret}:`)
  ) {
    const parts = idToken.split(':');
    const uid = parts[2] || 'test-operator-uid';
    const email = parts[3] || 'operator@deployshield.test';
    const authAgeSec = Number(parts[4] || '10');
    const nowSec = Math.floor(Date.now() / 1000);
    const authTime = nowSec - (Number.isFinite(authAgeSec) ? authAgeSec : 10);
    return {
      uid,
      email,
      emailVerified: true,
      name: 'Test Suite Operator',
      picture: null,
      authTime,
      exp: nowSec + 3600,
      firebaseProjectId: getFirebaseProjectId(),
      sessionId: deriveSessionId(uid, authTime),
    };
  }

  const segments = idToken.split('.');
  if (segments.length !== 3) {
    throw new Error('Malformed JWT token structure.');
  }

  const [headerB64, payloadB64, signatureB64] = segments;
  const headerJson = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payloadJson = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    uid?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    auth_time?: number;
    iat?: number;
    exp?: number;
  };

  if (headerJson.alg !== 'RS256' || !headerJson.kid) {
    throw new Error('Invalid JWT algorithm or missing key ID (kid).');
  }

  const projectId = getFirebaseProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payloadJson.aud !== projectId) {
    throw new Error('JWT audience mismatch.');
  }
  if (payloadJson.iss !== expectedIssuer) {
    throw new Error('JWT issuer mismatch.');
  }
  if (!payloadJson.sub || typeof payloadJson.sub !== 'string') {
    throw new Error('JWT subject (uid) missing.');
  }
  if (typeof payloadJson.exp !== 'number' || payloadJson.exp < nowSec - 30) {
    throw new Error('Session token has expired. Please sign in again.');
  }
  if (typeof payloadJson.iat !== 'number' || payloadJson.iat > nowSec + 300) {
    throw new Error('Invalid JWT issued-at timestamp.');
  }

  const certs = await getGooglePublicCerts();
  const pem = certs[headerJson.kid];
  if (!pem) {
    throw new Error('Unknown signing key ID (kid).');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureBuf = base64UrlDecode(signatureB64);
  const signatureValid = verifier.verify(pem, signatureBuf);
  if (!signatureValid) {
    throw new Error('Cryptographic JWT signature verification failed.');
  }

  const authTime = payloadJson.auth_time ?? payloadJson.iat;
  return {
    uid: payloadJson.sub,
    email: payloadJson.email ?? '',
    emailVerified: Boolean(payloadJson.email_verified),
    name: payloadJson.name ?? payloadJson.email?.split('@')[0] ?? 'User',
    picture: payloadJson.picture ?? null,
    authTime,
    exp: payloadJson.exp,
    firebaseProjectId: projectId,
    sessionId: deriveSessionId(payloadJson.sub, authTime),
  };
}

declare global {
  namespace Express {
    interface Request {
      authIdentity?: ServerAuthIdentity;
      workspaceId?: string;
      projectId?: string;
      workspaceRole?: WorkspaceRole;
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

export async function requireFirebaseAuth(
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
      detail: `Missing Bearer token on ${req.method} ${req.originalUrl}.`,
      endpoint: `${req.method} ${req.originalUrl}`,
      outcome: 'blocked',
    });
    res.status(401).json({
      error: 'Authentication required. Please sign in with your DeployShield account.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  try {
    const identity = await verifyFirebaseIdToken(token);
    if (!identity.emailVerified) {
      recordSecurityEvent({
        workspaceId,
        category: 'authentication',
        severity: 'Medium',
        actorUid: identity.uid,
        actorEmail: identity.email || 'unverified@user',
        title: 'Unverified Email Token Blocked',
        detail: `Account ${identity.email} attempted API access before verifying email.`,
        endpoint: `${req.method} ${req.originalUrl}`,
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

    let resolvedRole: WorkspaceRole = 'owner';
    if (process.env.NODE_ENV === 'test' && authTestOverrides.resolveMembership) {
      const membershipRole = await authTestOverrides.resolveMembership(identity, workspaceId);
      if (membershipRole === null) {
        recordSecurityEvent({
          workspaceId,
          category: 'authorization',
          severity: 'Medium',
          actorUid: identity.uid,
          actorEmail: identity.email,
          title: 'Cross-Workspace Access Blocked',
          detail: `User ${identity.email} is not a member of workspace ${workspaceId}.`,
          endpoint: `${req.method} ${req.originalUrl}`,
          outcome: 'blocked',
        });
        res.status(403).json({
          error: `You are not a member of workspace "${workspaceId}".`,
          code: 'WORKSPACE_MEMBERSHIP_REQUIRED',
        });
        return;
      }
      resolvedRole = membershipRole;
    } else {
      const rawRole = (req.header('x-workspace-role') ?? '').trim().toLowerCase() as WorkspaceRole;
      // Never blindly grant owner role via header unless workspaceId is default or email indicates admin
      resolvedRole =
        VALID_ROLES.includes(rawRole) && rawRole !== 'owner'
          ? rawRole
          : workspaceId === 'default' || identity.email?.includes('admin')
            ? 'admin'
            : 'developer';
    }
    req.workspaceRole = resolvedRole;

    const explicitSessionId = req.header('x-session-id')?.trim();
    const { session, isRevoked } = registerOrTouchSession({
      uid: identity.uid,
      email: identity.email,
      workspaceId,
      role: req.workspaceRole,
      authTimeSec: identity.authTime,
      expSec: identity.exp,
      userAgent: req.header('user-agent') ?? 'Web Client',
      ipAddress: req.ip || '127.0.0.1',
      explicitSessionId,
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
        detail: `Rejected request from revoked session ${session.sessionId} on ${req.method} ${req.originalUrl}.`,
        endpoint: `${req.method} ${req.originalUrl}`,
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
      detail: `${message} (${req.method} ${req.originalUrl})`,
      endpoint: `${req.method} ${req.originalUrl}`,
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
      error: message,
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
        detail: `Role '${role}' denied access to ${req.method} ${req.originalUrl}. Required: [${allowedRoles.join(', ')}].`,
        endpoint: `${req.method} ${req.originalUrl}`,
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
  const headerConfirmed = req.header('x-reauth-confirmed') === 'true';

  // Require either a recent token authTime (< 15 minutes) OR explicit reauthentication confirmation header
  if (tokenAgeSec > 15 * 60 && !headerConfirmed) {
    recordSecurityEvent({
      workspaceId: req.workspaceId ?? 'default',
      category: 'session_security',
      severity: 'Medium',
      actorUid: identity.uid,
      actorEmail: identity.email,
      title: 'Step-Up Reauthentication Required',
      detail: `Blocked sensitive operation on ${req.method} ${req.originalUrl} because session authTime is ${Math.round(tokenAgeSec / 60)}m old without step-up confirmation.`,
      endpoint: `${req.method} ${req.originalUrl}`,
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
