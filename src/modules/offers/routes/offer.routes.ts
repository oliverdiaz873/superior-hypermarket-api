import { Router } from "express";
import * as offerController from "../controllers/offer.controller";
import authMiddleware, { authorizeRole } from "../../../shared/middleware/auth.middleware";
import { offersRateLimit } from "../../../shared/middleware/read-rate-limit";

const router = Router();

router.get("/", offersRateLimit, offerController.getAll);
router.post("/", authMiddleware, authorizeRole("admin"), offerController.create);
router.patch("/:id", authMiddleware, authorizeRole("admin"), offerController.update);
router.delete("/:id", authMiddleware, authorizeRole("admin"), offerController.remove);

export default router;
