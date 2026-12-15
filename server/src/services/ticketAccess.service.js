import { Ticket } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/constants.js";

// Access rules, enforced here in the service layer for every ticket and comment operation:
//   CUSTOMER - only tickets they own
//   AGENT    - only tickets assigned to them
//   ADMIN    - everything
// A ticket outside the user's scope is reported exactly like a missing one (404), so its
// existence is never revealed.
export function scopeFilter(user) {
  switch (user.role) {
    case ROLES.CUSTOMER:
      return { customerId: user._id };
    case ROLES.AGENT:
      return { assignedAgentId: user._id };
    case ROLES.ADMIN:
      return {};
    default:
      throw new ApiError(403, "You do not have permission to perform this action");
  }
}

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
export const TICKET_CODE = /^TKT-\d+$/i;

// Accepts a Mongo _id or a human ticket id such as TKT-1024 (the validator has already checked
// that it is one of the two).
export function idFilter(id) {
  if (OBJECT_ID.test(id)) return { _id: id };
  if (TICKET_CODE.test(id)) return { ticketId: id.toUpperCase() };
  throw new ApiError(404, "Ticket not found");
}

export async function findAccessibleTicket(id, user) {
  const ticket = await Ticket.findOne({ ...idFilter(id), ...scopeFilter(user) });
  if (!ticket) throw new ApiError(404, "Ticket not found");
  return ticket;
}
