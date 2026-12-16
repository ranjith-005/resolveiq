import { Router } from "express";
import * as orders from "../controllers/orderController.js";
import { listOrdersRules } from "../validators/orderValidators.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { ROLES } from "../utils/constants.js";

// Mounted at /api/v1/orders. Agents see orders only inside the tickets assigned to them.
const router = Router();

router.get("/", authenticate, requireRole(ROLES.CUSTOMER, ROLES.ADMIN), listOrdersRules, validate, orders.list);

export default router;
