import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { OperatorAuthStatus } from '../../src/types.ts';
import { logStructured } from '../../server/logger.ts';

interface StoredPasswordHash {
  saltHex: string;
  hashHex: string;
}

interface OperatorSession {
  tokenHash: string;
  operatorName: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MIN_PASSWORD_LENGTH = 8;

function hashPassword(password: string, saltHex?: string): StoredPasswordHash {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { saltHex: salt, hashHex: derived };
}

function verifyPassword(password: string, stored: StoredPasswordHash): boolean {
  const candidate = crypto.scryptSync(password, stored.saltHex, 64);
  const expected = Buffer.from(stored.hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export class OperatorAuthManager {
  private sessions = new Map<string, OperatorSession>();
  private claimedHash: StoredPasswordHash | null = null;
  private cachedEnvPassword: string | null = null;
  private cachedEnvHash: StoredPasswordHash | null = null;

  private getEnvPassword(): string | null {
    const raw = process.env.OPERATOR_ADMIN_PASSWORD?.trim();
    if (!raw || raw === 'CHANGE_ME_OPERATOR_PASSWORD') {
      return null;
    }
    return raw;
  }

  private getActivePasswordHash(): StoredPasswordHash | null {
    const envPass = this.getEnvPassword();
    if (envPass) {
      if (this.cachedEnvPassword !== envPass || !this.cachedEnvHash) {
        this.cachedEnvPassword = envPass;
        this.cachedEnvHash = hashPassword(envPass);
      }
      return this.cachedEnvHash;
    }
    return this.claimedHash;
  }

  public isAuthRequired(): boolean {
    const explicit = process.env.REQUIRE_OPERATOR_AUTH?.trim().toLowerCase();
    if (explicit === 'false') return false;
    if (explicit === 'true') return true;

    const isCloudOrProd =
      process.env.NODE_ENV === 'production' ||
      Boolean(process.env.ECS_CONTAINER_METADATA_URI_V4) ||
      Boolean(process.env.ECS_CONTAINER_METADATA_URI);

    if (isCloudOrProd) return true;
    if (this.getEnvPassword() !== null) return true;
    if (this.claimedHash !== null) return true;

    return false;
  }

  public isSetupRequired(): boolean {
    return this.isAuthRequired() && this.getActivePasswordHash() === null;
  }

  public claimInitialPassword(
    password: string,
    operatorName = 'Operator'
  ): { ok: true; token: string; status: OperatorAuthStatus } | { ok: false; error: string; statusCode: number } {
    if (this.getEnvPassword() !== null) {
      return {
        ok: false,
        error: 'Operator password is already configured via server environment.',
        statusCode: 409,
      };
    }
    if (this.claimedHash !== null) {
      return {
        ok: false,
        error: 'Operator password has already been claimed. Sign in instead.',
        statusCode: 409,
      };
    }
    if (typeof password !== 'string' || password.trim().length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `Operator password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
        statusCode: 400,
      };
    }

    this.claimedHash = hashPassword(password.trim());
    const token = this.createSession(operatorName);
    logStructured('info', 'operator_auth_claimed', 'First-run operator admin password claimed.');
    return { ok: true, token, status: this.getStatusFromToken(token) };
  }

  public login(
    password: string,
    operatorName = 'Operator'
  ): { ok: true; token: string; status: OperatorAuthStatus } | { ok: false; error: string; statusCode: number } {
    const activeHash = this.getActivePasswordHash();
    if (!activeHash) {
      return {
        ok: false,
        error: 'Operator password has not been configured yet. Complete first-run setup first.',
        statusCode: 409,
      };
    }
    if (typeof password !== 'string' || !verifyPassword(password.trim(), activeHash)) {
      logStructured('warn', 'operator_login_failed', 'Rejected invalid operator sign-in attempt.');
      return {
        ok: false,
        error: 'Invalid operator credentials.',
        statusCode: 401,
      };
    }

    const token = this.createSession(operatorName);
    logStructured('info', 'operator_login_succeeded', 'Operator session created.');
    return { ok: true, token, status: this.getStatusFromToken(token) };
  }

  private createSession(operatorName: string): string {
    this.pruneExpiredSessions();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const now = Date.now();
    this.sessions.set(tokenHash, {
      tokenHash,
      operatorName: (operatorName.trim() || 'Operator').slice(0, 60),
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    return rawToken;
  }

  public revokeToken(rawToken: string | null): void {
    if (!rawToken) return;
    this.sessions.delete(hashToken(rawToken));
  }

  private pruneExpiredSessions(): void {
    const now = Date.now();
    for (const [key, session] of this.sessions.entries()) {
      if (session.expiresAt <= now) {
        this.sessions.delete(key);
      }
    }
  }

  public validateToken(rawToken: string | null): OperatorSession | null {
    if (!rawToken) return null;
    this.pruneExpiredSessions();
    const session = this.sessions.get(hashToken(rawToken));
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(session.tokenHash);
      return null;
    }
    // Sliding TTL extension
    session.expiresAt = Date.now() + SESSION_TTL_MS;
    return session;
  }

  public extractBearerToken(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      return token.length > 0 ? token : null;
    }
    return null;
  }

  public getStatusFromToken(rawToken: string | null): OperatorAuthStatus {
    const authRequired = this.isAuthRequired();
    const session = this.validateToken(rawToken);
    return {
      authRequired,
      authMode: authRequired ? 'operator_session' : 'local_demo',
      authenticated: authRequired ? session !== null : true,
      setupRequired: this.isSetupRequired(),
      operatorName: session?.operatorName ?? (authRequired ? null : 'Local Demo Operator'),
    };
  }

  public requireOperatorMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    if (!this.isAuthRequired()) {
      next();
      return;
    }

    const token = this.extractBearerToken(req);
    const session = this.validateToken(token);
    if (!session) {
      res.status(401).json({
        error: this.isSetupRequired()
          ? 'Operator authentication is required. Claim an initial operator password via /api/auth/setup first.'
          : 'Operator authentication required. Sign in via /api/auth/login with a valid Bearer session token.',
        authRequired: true,
        setupRequired: this.isSetupRequired(),
      });
      return;
    }

    next();
  };

  public resetForTests(): void {
    this.sessions.clear();
    this.claimedHash = null;
    this.cachedEnvPassword = null;
    this.cachedEnvHash = null;
  }
}

export const operatorAuth = new OperatorAuthManager();
