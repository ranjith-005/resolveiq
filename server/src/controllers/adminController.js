import { matchedData } from "express-validator";
import * as users from "../services/user.service.js";
import * as sla from "../services/slaConfig.service.js";
import * as analytics from "../services/analytics.service.js";
import { listTickets } from "../services/ticket.service.js";
import { sendSuccess } from "../utils/response.js";

// Only validated values reach the services (see ticketController.js).
const bodyData = (req) => matchedData(req, { locations: ["body"] });
const queryData = (req) => matchedData(req, { locations: ["query"] });
const paramData = (req) => matchedData(req, { locations: ["params"] });

// ---------- Users ----------
export async function listUsers(req, res) {
  sendSuccess(res, 200, await users.listUsers(queryData(req)));
}

export async function setUserStatus(req, res) {
  const { user, flaggedTickets } = await users.setUserActive(req.user, paramData(req).id, bodyData(req).isActive);
  const note = flaggedTickets ? `; ${flaggedTickets} active ticket(s) flagged for reassignment` : "";
  sendSuccess(res, 200, { user, flaggedTickets }, `User ${user.isActive ? "activated" : "deactivated"}${note}`);
}

// ---------- Agents ----------
export async function listAgents(req, res) {
  sendSuccess(res, 200, await users.listAgents(queryData(req)));
}

export async function createAgent(req, res) {
  sendSuccess(res, 201, await users.createAgent(bodyData(req)), "Agent created");
}

export async function updateAgent(req, res) {
  sendSuccess(res, 200, await users.updateAgent(paramData(req).id, bodyData(req)), "Agent updated");
}

export async function setAvailability(req, res) {
  const agent = await users.setAvailability(req.user, paramData(req).id, bodyData(req).availabilityStatus);
  sendSuccess(res, 200, agent, "Availability updated");
}

export async function workload(req, res) {
  sendSuccess(res, 200, await users.getWorkload(req.user, paramData(req).id));
}

// The ticket list service already scopes agents to their own tickets.
export async function myTickets(req, res) {
  sendSuccess(res, 200, await listTickets(req.user, queryData(req)));
}

// ---------- SLA configuration ----------
export async function listSla(req, res) {
  sendSuccess(res, 200, await sla.listSlaConfigurations());
}

export async function updateSla(req, res) {
  const row = await sla.updateSlaConfiguration(paramData(req).priority, bodyData(req));
  sendSuccess(res, 200, row, "SLA targets updated. They apply to new tickets; existing deadlines are unchanged.");
}

// ---------- Analytics ----------
const range = (req) => {
  const { from, to } = queryData(req);
  return { from, to };
};

export async function overview(req, res) {
  sendSuccess(res, 200, await analytics.getOverview(req.user, range(req)));
}
export async function byCategory(req, res) {
  sendSuccess(res, 200, await analytics.getTicketsByCategory(req.user, range(req)));
}
export async function byPriority(req, res) {
  sendSuccess(res, 200, await analytics.getTicketsByPriority(req.user, range(req)));
}
export async function byChannel(req, res) {
  sendSuccess(res, 200, await analytics.getTicketsByChannel(req.user, range(req)));
}
export async function agentPerformance(req, res) {
  sendSuccess(res, 200, await analytics.getAgentPerformance(req.user, range(req)));
}
export async function slaPerformance(req, res) {
  sendSuccess(res, 200, await analytics.getSlaPerformance(req.user, range(req)));
}
