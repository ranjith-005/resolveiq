import { Router } from "express";
import * as inbound from "../controllers/inboundController.js";
import { inboundEmailRules, orderEventRules } from "../validators/inboundValidators.js";
import { validate } from "../middleware/validate.js";
import { requireInboundSecret } from "../middleware/inboundAuth.js";
import { inboundLimiter } from "../middleware/rateLimiter.js";

// Mounted at /api/v1/inbound. Called by other systems, not by users: no JWT, the shared
// X-Inbound-Secret header instead.
const router = Router();

router.use(inboundLimiter, requireInboundSecret);
router.post("/email", inboundEmailRules, validate, inbound.email);
router.post("/order-events", orderEventRules, validate, inbound.orderEvent);

export default router;
