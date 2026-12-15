import { matchedData } from "express-validator";
import {
  createTicket,
  listTickets,
  getTicket,
  updateTicket,
  deleteTicket,
  getActivity,
  previewClassification,
  toTicketJSON,
} from "../services/ticket.service.js";
import { recommendForTicket, assignByAdmin } from "../services/ticketAssignment.service.js";
import { sendSuccess } from "../utils/response.js";

// Inputs are read with matchedData(): only validated (and sanitized) values reach the services.
// This also matters on Express 5, where req.query is read-only and is not sanitized in place.
const bodyData = (req) => matchedData(req, { locations: ["body"] });
const ticketId = (req) => matchedData(req, { locations: ["params"] }).id;

export async function create(req, res) {
  const ticket = await createTicket(req.user, bodyData(req));
  sendSuccess(res, 201, ticket, "Ticket created");
}

export async function list(req, res) {
  const result = await listTickets(req.user, matchedData(req, { locations: ["query"] }));
  sendSuccess(res, 200, result);
}

export async function getOne(req, res) {
  sendSuccess(res, 200, await getTicket(req.user, ticketId(req)));
}

export async function update(req, res) {
  // Every key the client sent, so the service can reject fields this role may not change.
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const ticket = await updateTicket(req.user, ticketId(req), Object.keys(body), bodyData(req));
  sendSuccess(res, 200, ticket, "Ticket updated");
}

export async function remove(req, res) {
  await deleteTicket(req.user, ticketId(req));
  sendSuccess(res, 200, null, "Ticket deleted");
}

export async function activity(req, res) {
  sendSuccess(res, 200, await getActivity(req.user, ticketId(req)));
}

export async function classifyPreview(req, res) {
  sendSuccess(res, 200, await previewClassification(req.user, bodyData(req)));
}

export async function recommend(req, res) {
  sendSuccess(res, 200, await recommendForTicket(req.user, ticketId(req)));
}

export async function assign(req, res) {
  const ticket = await assignByAdmin(req.user, ticketId(req), bodyData(req));
  sendSuccess(res, 200, toTicketJSON(ticket, new Date(), req.user), "Ticket assigned");
}
