import { Router } from "express";
import { register, login, me, logout, updateMe } from "../controllers/authController.js";
import { registerRules, loginRules, updateMeRules } from "../validators/authValidators.js";
import { validate } from "../middleware/validate.js";
import { authLimiter } from "../middleware/rateLimiter.js";
import { authenticate } from "../middleware/auth.js";

// Mounted at /api/v1/auth.
const router = Router();

router.post("/register", authLimiter, registerRules, validate, register);
router.post("/login", authLimiter, loginRules, validate, login);
router.get("/me", authenticate, me);
router.patch("/me", authenticate, updateMeRules, validate, updateMe);
router.post("/logout", authenticate, logout);

export default router;
