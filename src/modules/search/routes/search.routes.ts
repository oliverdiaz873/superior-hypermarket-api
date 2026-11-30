import { Router } from "express";
import * as searchController from "../controllers/search.controller";
import config from "../../../config";
import { getIpKeys, rateLimit } from "../../../shared/middleware/rate-limit.middleware";

const router = Router();

router.get(
  "/",
  rateLimit({
    windowMs: config.searchRateLimitWindowMs,
    max: config.searchRateLimitMaxRequests,
    message: "Too many search requests, please try again later",
    limiterName: "search",
    keyGenerator: getIpKeys,
  }),
  searchController.search
);

export default router;
