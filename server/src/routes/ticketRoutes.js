import { Router } from "express";
import * as tickets from "../controllers/ticketController.js";
import * as comments from "../controllers/commentController.js";
import {
  ticketIdParam,
  createTicketRules,
  updateTicketRules,
  listTicketsRules,
  classifyPreviewRules,
  assignRules,
} from "../validators/ticketValidators.js";
import { createCommentRules } from "../validators/commentValidators.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { ticketCreateLimiter, classifyPreviewLimiter } from "../middleware/rateLimiter.js";
import { ROLES } from "../utils/constants.js";

// Mounted at /api/v1/tickets. Every endpoint requires login. Routes only gate by role; ownership
// and assignment rules are enforced in the services (customers/agents get 404 for tickets
// outside their scope).
const router = Router();
const { CUSTOMER, ADMIN } = ROLES;

router.use(authenticate);

// Rate limiters sit after authenticate + requireRole: the key is always a real user id, and a
// 403 never counts against anyone's budget.
router.post("/", requireRole(CUSTOMER, ADMIN), ticketCreateLimiter, createTicketRules, validate, tickets.create);
// Declared before the /:id routes. Suggests category + priority for a draft; saves nothing.
router.post(
  "/classify-preview",
  requireRole(CUSTOMER, ADMIN),
  classifyPreviewLimiter,
  classifyPreviewRules,
  validate,
  tickets.classifyPreview
);
router.post("/:id/recommend-assignment", requireRole(ADMIN), ticketIdParam, validate, tickets.recommend);
router.post("/:id/assign", requireRole(ADMIN), assignRules, validate, tickets.assign);
router.get("/", listTicketsRules, validate, tickets.list);
router.get("/:id", ticketIdParam, validate, tickets.getOne);
router.patch("/:id", updateTicketRules, validate, tickets.update);
router.delete("/:id", requireRole(CUSTOMER, ADMIN), ticketIdParam, validate, tickets.remove);
router.get("/:id/activity", ticketIdParam, validate, tickets.activity);

router.post("/:id/comments", createCommentRules, validate, comments.create);
router.get("/:id/comments", ticketIdParam, validate, comments.list);

export default router;
