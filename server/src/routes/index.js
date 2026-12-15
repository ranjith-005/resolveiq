import { Router } from "express";
import healthRoutes from "./healthRoutes.js";
import authRoutes from "./authRoutes.js";

// Mounted at /api/v1 in app.js. Add new route modules here.
const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);

export default router;
