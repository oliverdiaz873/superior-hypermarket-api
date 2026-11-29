import { Request, Response, NextFunction } from "express";
import { createHash } from "crypto";
import { logger } from "../logger/logger";

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  limiterName?: string;
  keyGenerator?: (req: Request) => string[];
}

interface Bucket {
  count: number;
  resetAt: number;
}

export const rateLimit = (options: RateLimitOptions) => {
  const {
    windowMs,
    max,
    message = "Too many requests, please try again later",
    limiterName = "unnamed",
    keyGenerator = getIpKeys,
  } = options;
  const store = new Map<string, Bucket>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of store) {
      if (bucket.resetAt <= now) {
        store.delete(key);
      }
    }
  }, 60000).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const keys = keyGenerator(req);
    const now = Date.now();
    const buckets = keys.map((key) => ({ key, bucket: store.get(key) }));
    const blocked = buckets.find(({ bucket }) => bucket && bucket.resetAt > now && bucket.count >= max);

    if (blocked?.bucket) {
      const retryAfterSeconds = Math.max(1, Math.ceil((blocked.bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      logger.warn("rate limit exceeded", {
        limiter: limiterName,
        method: req.method,
        route: `${req.baseUrl}${req.path}`,
        ip: anonymizeIp(req.ip ?? "unknown"),
        requestId: req.requestId,
        retryAfterSeconds,
      });
      res.status(429).json({
        success: false,
        message,
        statusCode: 429,
        code: "RATE_LIMITED",
        requestId: req.requestId,
      });
      return;
    }

    for (const { key, bucket } of buckets) {
      if (!bucket || bucket.resetAt <= now) {
        store.set(key, { count: 1, resetAt: now + windowMs });
      } else {
        bucket.count++;
      }
    }
    next();
  };
};

export const getIpKeys = (req: Request): string[] => [`ip:${req.ip ?? "unknown"}`];

export const getUserAndIpKeys = (req: Request): string[] => {
  const keys = getIpKeys(req);
  if (req.user?.id) keys.push(`user:${req.user.id}`);
  return keys;
};

const anonymizeIp = (ip: string): string =>
  createHash("sha256").update(ip).digest("hex").slice(0, 12);
