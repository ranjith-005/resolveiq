import { Router } from "express";
import healthRoutes from "./healthRoutes.js";

// Mounted at /api/v1 in app.js. Add new route modules here.
const router = Router();

router.use("/health", healthRoutes);

export default router;
