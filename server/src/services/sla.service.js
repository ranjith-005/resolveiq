import { SLAConfiguration } from "../models/index.js";
import { PRIORITIES, STATUSES } from "../utils/constants.js";

const MINUTE = 60 * 1000;

// Used when no active SLAConfiguration exists for a priority (e.g. a fresh production database,
// where the seed script never runs). Same values as SPEC 4.6 and seed/data.js; an active database
// configuration always takes precedence.
export const DEFAULT_SLA_MINUTES = Object.freeze({
  [PRIORITIES.CRITICAL]: { firstResponseMinutes: 15, resolutionMinutes: 240 },
  [PRIORITIES.HIGH]: { firstResponseMinutes: 60, resolutionMinutes: 1440 },
  [PRIORITIES.MEDIUM]: { firstResponseMinutes: 240, resolutionMinutes: 4320 },
  [PRIORITIES.LOW]: { firstResponseMinutes: 1440, resolutionMinutes: 10080 },
});

const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * MINUTE);

// Calendar-time deadlines (no business-hours calendar, SPEC 4.6).
export async function calculateDeadlines(priority, fromDate = new Date()) {
  const config =
    (await SLAConfiguration.findOne({ priority, isActive: true }).lean()) ?? DEFAULT_SLA_MINUTES[priority];
  if (!config) throw new Error(`No SLA targets for priority "${priority}"`);

  const from = new Date(fromDate);
  return {
    firstResponseDeadline: addMinutes(from, config.firstResponseMinutes),
    resolutionDeadline: addMinutes(from, config.resolutionMinutes),
  };
}

const DONE = new Set([STATUSES.RESOLVED, STATUSES.CLOSED]);

// Computed on every read from the stored deadlines; never stored, so it can't go stale.
// Resolved and closed tickets are never overdue. First response counts as overdue only while
// no first response has been sent.
export function getSlaState(ticket, now = new Date()) {
  if (DONE.has(ticket.status)) {
    return { isFirstResponseOverdue: false, isResolutionOverdue: false };
  }
  const at = now.getTime();
  return {
    isFirstResponseOverdue:
      !ticket.firstResponseAt && !!ticket.firstResponseDeadline && at > new Date(ticket.firstResponseDeadline).getTime(),
    isResolutionOverdue: !!ticket.resolutionDeadline && at > new Date(ticket.resolutionDeadline).getTime(),
  };
}

// Priority-change policy:
// - No first response sent yet: recalculate BOTH deadlines from the ticket's createdAt using the
//   new priority, as if the ticket had been created with it.
// - A first response already exists: keep the existing deadlines; the commitment made to the
//   customer is not moved retroactively.
export function shouldRecalculateOnPriorityChange(ticket) {
  return !ticket.firstResponseAt;
}
