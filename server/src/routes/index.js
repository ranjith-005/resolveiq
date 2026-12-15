import { Router } from "express";
import healthRoutes from "./healthRoutes.js";
import authRoutes from "./authRoutes.js";
import ticketRoutes from "./ticketRoutes.js";

// Mounted at /api/v1 in app.js. Add new route modules here.
const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/tickets", ticketRoutes);

export default router;
