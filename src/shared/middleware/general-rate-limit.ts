import { Request, Response, NextFunction } from "express";
import config from "../../config";
import { rateLimit } from "./rate-limit.middleware";

export const generalRateLimit = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMaxRequests,
  message: "Too many requests, please try again later",
  limiterName: "general",
});

export const isGeneralRateLimitEnabled = (nodeEnv: string | undefined): boolean =>
  nodeEnv !== "test";

export const isGeneralRateLimitExcluded = (req: Pick<Request, "method" | "path">): boolean =>
  req.method === "OPTIONS" ||
  new Set(["/health", "/ready", "/api/health", "/api/search"]).has(req.path);

export const applyGeneralRateLimit = (req: Request, res: Response, next: NextFunction): void => {
  if (
    !isGeneralRateLimitEnabled(config.nodeEnv) ||
    isGeneralRateLimitExcluded(req)
  ) {
    next();
    return;
  }
  generalRateLimit(req, res, next);
};
