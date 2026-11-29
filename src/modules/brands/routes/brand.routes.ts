import { Router } from "express";
import * as brandController from "../controllers/brand.controller";
import authMiddleware, { authorizeRole } from "../../../shared/middleware/auth.middleware";
import { catalogRateLimit } from "../../../shared/middleware/read-rate-limit";

const router = Router();

router.get("/", catalogRateLimit, brandController.getAll);
router.get("/:id", catalogRateLimit, brandController.getById);
router.post("/", authMiddleware, authorizeRole("admin"), brandController.create);
router.patch("/:id", authMiddleware, authorizeRole("admin"), brandController.update);
router.delete("/:id", authMiddleware, authorizeRole("admin"), brandController.remove);
router.post("/:id/restore", authMiddleware, authorizeRole("admin"), brandController.restore);

export default router;
