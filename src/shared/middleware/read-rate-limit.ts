import config from "../../config";
import { getUserAndIpKeys, rateLimit } from "./rate-limit.middleware";

export const catalogRateLimit = rateLimit({
  windowMs: config.catalogRateLimitWindowMs,
  max: config.catalogRateLimitMaxRequests,
  limiterName: "catalog",
  keyGenerator: getUserAndIpKeys,
});

export const productDetailRateLimit = rateLimit({
  windowMs: config.productDetailRateLimitWindowMs,
  max: config.productDetailRateLimitMaxRequests,
  limiterName: "product-detail",
  keyGenerator: getUserAndIpKeys,
});

export const offersRateLimit = rateLimit({
  windowMs: config.offersRateLimitWindowMs,
  max: config.offersRateLimitMaxRequests,
  limiterName: "offers",
  keyGenerator: getUserAndIpKeys,
});

export const bannersRateLimit = rateLimit({
  windowMs: config.bannersRateLimitWindowMs,
  max: config.bannersRateLimitMaxRequests,
  limiterName: "banners",
  keyGenerator: getUserAndIpKeys,
});
