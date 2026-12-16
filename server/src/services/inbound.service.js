import { Ticket, User } from "../models/index.js";
import { CHANNELS, ROLES, STATUSES } from "../utils/constants.js";
import { openTicket } from "./ticket.service.js";
import { addComment } from "./comment.service.js";
import { findCustomerOrderInText } from "./order.service.js";

// Email-to-ticket. Each email arrives at POST /api/v1/inbound/email as { from, subject, text }.
// Providers (SendGrid Inbound Parse, Mailgun Routes, Postmark Inbound) each post their own format,
// so a small adapter in front maps their fields to these three.
//   - Sender must be an active registered customer; anyone else is rejected (no accounts are
//     created from email, so strangers can't fill the queue or impersonate a customer by name).
//   - "[TKT-1234]" in the subject, on a ticket of that customer that isn't CLOSED: the email is
//     added to that ticket as the customer's reply (email threading).
//   - Otherwise a new ticket is opened through the same pipeline as the web form, channel EMAIL.
//     An "ORD-1234" of that customer anywhere in the email links the order.
// Every outcome is a normal 200 result: providers retry on errors, and a rejected sender is not
// an error worth retrying.

const TITLE_MAX = 150;
const DESCRIPTION_MAX = 5000;
const COMMENT_MAX = 2000;
const TICKET_REF = /\bTKT-(\d+)\b/i;

// "Asha Rao <asha@example.com>" or "asha@example.com" -> "asha@example.com"
export function parseAddress(from) {
  const raw = String(from ?? "");
  const angled = raw.match(/<([^<>\s]+@[^<>\s]+)>/);
  return (angled ? angled[1] : raw).trim().toLowerCase();
}

// Drops "Re:", "Fwd:" (repeated) from the front of a subject.
export function cleanSubject(subject) {
  return String(subject ?? "")
    .replace(/^\s*((re|fw|fwd)\s*:\s*)+/i, "")
    .trim();
}

// Keeps only the new part of a reply: stops at the quoted history ("On ... wrote:", lines starting
// with ">", or an "-----Original Message-----" separator).
export function stripQuotedReply(text) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  const kept = [];
  for (const line of lines) {
    if (/^\s*>/.test(line)) break;
    if (/^\s*On .+wrote:\s*$/i.test(line)) break;
    if (/^\s*-{2,}\s*Original Message\s*-{2,}\s*$/i.test(line)) break;
    kept.push(line);
  }
  return kept.join("\n").trim();
}

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export async function handleInboundEmail({ from, subject = "", text = "" }) {
  const email = parseAddress(from);
  const customer = await User.findOne({ email, role: ROLES.CUSTOMER, isActive: true });
  if (!customer) {
    if (process.env.NODE_ENV !== "test") console.warn("[inbound email] rejected: sender is not an active customer");
    return { action: "REJECTED", reason: "Sender is not a registered customer" };
  }

  const title = cleanSubject(subject);
  const body = stripQuotedReply(text);

  // Reply to an existing ticket of this customer.
  const ref = title.match(TICKET_REF) ?? String(subject).match(TICKET_REF);
  if (ref) {
    const ticket = await Ticket.findOne({ ticketId: `TKT-${ref[1]}`, customerId: customer._id });
    if (ticket && ticket.status !== STATUSES.CLOSED) {
      if (!body) return { action: "IGNORED", ticketId: ticket.ticketId, reason: "Reply has no new text" };
      await addComment(customer, ticket.ticketId, { message: truncate(body, COMMENT_MAX) }, { channel: CHANNELS.EMAIL });
      return { action: "COMMENT_ADDED", ticketId: ticket.ticketId };
    }
    // Closed, someone else's, or unknown: treated as a new conversation below. A ticket that
    // isn't theirs is never mentioned, so ticket numbers can't be probed by email.
  }

  const ticketTitle = truncate(title.replace(/\[?\bTKT-\d+\b\]?/gi, "").trim() || body.split("\n")[0].trim(), TITLE_MAX);
  const description = truncate(body || title, DESCRIPTION_MAX);
  if (!ticketTitle || !description) {
    return { action: "REJECTED", reason: "Email has no subject or text" };
  }

  const order = await findCustomerOrderInText(`${subject}\n${text}`, customer._id);
  const ticket = await openTicket({
    actor: customer,
    customerId: customer._id,
    title: ticketTitle,
    description,
    channel: CHANNELS.EMAIL,
    orderId: order?._id ?? null,
    createdDescription: "Ticket created from an email",
  });
  return {
    action: "TICKET_CREATED",
    ticketId: ticket.ticketId,
    ...(order ? { orderNumber: order.orderNumber } : {}),
  };
}
