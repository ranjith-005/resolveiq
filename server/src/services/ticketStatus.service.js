import { ApiError } from "../utils/ApiError.js";
import { ROLES, STATUSES } from "../utils/constants.js";

const { OPEN, ASSIGNED, IN_PROGRESS, WAITING_FOR_CUSTOMER, RESOLVED, CLOSED } = STATUSES;
const { CUSTOMER, AGENT, ADMIN } = ROLES;
const STAFF = [AGENT, ADMIN];

// Pseudo-role for changes the system makes on its own (auto-assignment on ticket creation).
export const SYSTEM_ACTOR = Object.freeze({ _id: null, role: "SYSTEM", name: "the system" });

export const REOPEN_WINDOW_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

// How a transition can be triggered:
//   "manual"        - PATCH /tickets/:id by a user with one of `roles`
//   "assignment"    - only by the assignment flow (admin assign endpoint or system auto-assign),
//                     never by PATCH
//   "customerReply" - a PUBLIC customer comment on a ticket waiting for the customer
//
// `reopen: true` entries have no fixed target: a reopened ticket goes to IN_PROGRESS when an agent
// is assigned, otherwise back to OPEN. Customers may reopen only within REOPEN_WINDOW_DAYS of
// resolvedAt; admins have no limit (`reopenWindow: false`).
//
// THE single source of truth for ticket status changes.
export const TRANSITIONS = Object.freeze({
  [OPEN]: [
    { to: ASSIGNED, via: "assignment", roles: [ADMIN, SYSTEM_ACTOR.role] },
    { to: CLOSED, via: "manual", roles: [ADMIN] },
  ],
  [ASSIGNED]: [{ to: IN_PROGRESS, via: "manual", roles: STAFF }],
  [IN_PROGRESS]: [
    { to: WAITING_FOR_CUSTOMER, via: "manual", roles: STAFF },
    { to: RESOLVED, via: "manual", roles: STAFF },
  ],
  [WAITING_FOR_CUSTOMER]: [
    { to: IN_PROGRESS, via: "manual", roles: STAFF },
    { to: IN_PROGRESS, via: "customerReply", roles: [CUSTOMER] },
    { to: RESOLVED, via: "manual", roles: STAFF },
  ],
  [RESOLVED]: [
    { to: CLOSED, via: "manual", roles: [CUSTOMER, AGENT, ADMIN] },
    { reopen: true, via: "manual", roles: [CUSTOMER], reopenWindow: true },
    { reopen: true, via: "manual", roles: [ADMIN], reopenWindow: false },
  ],
  [CLOSED]: [],
});

export function reopenTarget(ticket) {
  return ticket.assignedAgentId ? IN_PROGRESS : OPEN;
}

function withinReopenWindow(ticket, now) {
  if (!ticket.resolvedAt) return false;
  return now.getTime() - new Date(ticket.resolvedAt).getTime() <= REOPEN_WINDOW_DAYS * DAY;
}

// Entries this user may use on this ticket right now, via the given trigger.
function usableEntries(ticket, user, now, via) {
  return (TRANSITIONS[ticket.status] ?? []).filter(
    (entry) =>
      entry.via === via &&
      entry.roles.includes(user.role) &&
      (!entry.reopenWindow || withinReopenWindow(ticket, now))
  );
}

// Statuses this user may move the ticket to now (reopen shown as its concrete target).
export function allowedNextStatuses(ticket, user, now = new Date(), via = "manual") {
  const targets = usableEntries(ticket, user, now, via).map((e) => (e.reopen ? reopenTarget(ticket) : e.to));
  return [...new Set(targets)];
}

// Validates a requested status change and returns { to, isReopen }, or throws 400 listing the
// allowed next statuses. From RESOLVED, asking for OPEN or IN_PROGRESS means "reopen"; the server
// picks the actual target.
export function resolveTransition(ticket, user, requested, now = new Date(), via = "manual") {
  const from = ticket.status;
  for (const entry of usableEntries(ticket, user, now, via)) {
    if (entry.reopen && (requested === OPEN || requested === IN_PROGRESS)) {
      return { to: reopenTarget(ticket), isReopen: true };
    }
    if (!entry.reopen && entry.to === requested) {
      return { to: requested, isReopen: false };
    }
  }

  const allowed = allowedNextStatuses(ticket, user, now, via);
  let message = `Cannot change status from ${from} to ${requested}`;
  if (from === requested) message = `Ticket is already ${from}`;
  else if (
    from === RESOLVED &&
    user.role === CUSTOMER &&
    (requested === OPEN || requested === IN_PROGRESS) &&
    !withinReopenWindow(ticket, now)
  ) {
    message = `Tickets can only be reopened within ${REOPEN_WINDOW_DAYS} days of being resolved`;
  }
  throw new ApiError(400, message, [
    { field: "status", message: `Allowed next statuses: ${allowed.length ? allowed.join(", ") : "none"}` },
  ]);
}
