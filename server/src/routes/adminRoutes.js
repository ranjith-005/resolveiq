import { Router } from "express";
import * as admin from "../controllers/adminController.js";
import {
  listUsersRules,
  userStatusRules,
  listAgentsRules,
  createAgentRules,
  updateAgentRules,
  availabilityRules,
  userIdParam,
  updateSlaRules,
  analyticsRangeRules,
} from "../validators/adminValidators.js";
import { listTicketsRules } from "../validators/ticketValidators.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { ROLES } from "../utils/constants.js";

const { AGENT, ADMIN } = ROLES;

// /api/v1/users (admin only)
export const userRouter = Router();
userRouter.use(authenticate, requireRole(ADMIN));
userRouter.get("/", listUsersRules, validate, admin.listUsers);
userRouter.patch("/:id/status", userStatusRules, validate, admin.setUserStatus);

// /api/v1/agents (SPEC 8.3). Self-access rules for workload/availability are in the service.
export const agentRouter = Router();
agentRouter.use(authenticate);
agentRouter.get("/", requireRole(ADMIN), listAgentsRules, validate, admin.listAgents);
agentRouter.post("/", requireRole(ADMIN), createAgentRules, validate, admin.createAgent);
// Declared before /:id routes.
agentRouter.get("/me/tickets", requireRole(AGENT), listTicketsRules, validate, admin.myTickets);
agentRouter.patch("/:id", requireRole(ADMIN), updateAgentRules, validate, admin.updateAgent);
agentRouter.get("/:id/workload", requireRole(AGENT, ADMIN), userIdParam, validate, admin.workload);
agentRouter.patch("/:id/availability", requireRole(AGENT, ADMIN), availabilityRules, validate, admin.setAvailability);

// /api/v1/sla-configurations (admin only)
export const slaRouter = Router();
slaRouter.use(authenticate, requireRole(ADMIN));
slaRouter.get("/", admin.listSla);
slaRouter.put("/:priority", updateSlaRules, validate, admin.updateSla);

// /api/v1/analytics (SPEC 8.6): admin sees everything, agents only their own tickets, customers 403.
export const analyticsRouter = Router();
analyticsRouter.use(authenticate, requireRole(AGENT, ADMIN), analyticsRangeRules, validate);
analyticsRouter.get("/overview", admin.overview);
analyticsRouter.get("/tickets-by-category", admin.byCategory);
analyticsRouter.get("/tickets-by-priority", admin.byPriority);
analyticsRouter.get("/tickets-by-channel", admin.byChannel);
analyticsRouter.get("/agent-performance", admin.agentPerformance);
analyticsRouter.get("/sla-performance", admin.slaPerformance);
