import type { NextFunction, Request, Response } from 'express';

interface RateBucket {
  timestamps: number[];
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, RateBucket>();
  private windowMs: number;
  private maxRequests: number;
  private keyPrefix: string;

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.keyPrefix = options.keyPrefix;
  }

  public check(clientKey: string, now = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
    limit: number;
  } {
    const key = `${this.keyPrefix}:${clientKey}`;
    const cutoff = now - this.windowMs;
    const bucket = this.buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= this.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, bucket);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
        limit: this.maxRequests,
      };
    }

    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);

    // Opportunistic cleanup to keep map bounded
    if (this.buckets.size > 1000) {
      for (const [k, b] of this.buckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - bucket.timestamps.length),
      retryAfterSec: 0,
      limit: this.maxRequests,
    };
  }

  public middleware = (req: Request, res: Response, next: NextFunction): void => {
    const clientIp = req.ip || req.socket.remoteAddress || 'local';

    const result = this.check(clientIp);
    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded. Retry after ${result.retryAfterSec} second(s).`,
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }

    next();
  };

  public clear(): void {
    this.buckets.clear();
  }
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number; scope: string }) {
  const limiter = new SlidingWindowRateLimiter({
    keyPrefix: options.scope,
    windowMs: options.windowMs,
    maxRequests: options.maxRequests,
  });
  return limiter.middleware;
}

export function createDefaultLimiters() {
  const configuredMax = Number(process.env.RATE_LIMIT_MAX_PER_MIN);
  const apiMax =
    Number.isFinite(configuredMax) && configuredMax >= 20 ? Math.round(configuredMax) : 180;

  return {
    authLimiter: new SlidingWindowRateLimiter({
      keyPrefix: 'auth',
      windowMs: 5 * 60 * 1000,
      maxRequests: 15,
    }),
    mutationLimiter: new SlidingWindowRateLimiter({
      keyPrefix: 'mutation',
      windowMs: 60 * 1000,
      maxRequests: apiMax,
    }),
  };
}
