import { Router } from "express";
import * as bannerController from "../controllers/banner.controller";
import authMiddleware, { authorizeRole } from "../../../shared/middleware/auth.middleware";

const router = Router();

router.use(authMiddleware, authorizeRole("admin"));

router.get("/", bannerController.listAll);
router.put("/order", bannerController.reorder);
router.get("/:id", bannerController.getById);
router.post("/", bannerController.create);
router.patch("/:id", bannerController.update);
router.delete("/:id", bannerController.remove);

export default router;
