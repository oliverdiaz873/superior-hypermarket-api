import { Router } from "express";
import * as bannerController from "../controllers/banner.controller";
import { bannersRateLimit } from "../../../shared/middleware/read-rate-limit";

const router = Router();

router.get("/", bannersRateLimit, bannerController.getPublished);

export default router;
