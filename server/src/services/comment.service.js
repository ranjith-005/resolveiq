import { Comment, Ticket } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES, STATUSES, VISIBILITY, ACTIVITY_ACTIONS as A } from "../utils/constants.js";
import { findAccessibleTicket } from "./ticketAccess.service.js";
import { resolveTransition } from "./ticketStatus.service.js";
import { logActivity } from "./activity.service.js";

const STAFF = new Set([ROLES.AGENT, ROLES.ADMIN]);
const AUTHOR_FIELDS = "name role";

function toCommentJSON(comment) {
  const json = typeof comment.toJSON === "function" ? comment.toJSON() : { ...comment };
  delete json.__v;
  return json;
}

// `channel` is set when the comment didn't come from the app (EMAIL: a customer's email reply).
export async function addComment(user, id, { message, visibility = VISIBILITY.PUBLIC }, { channel } = {}) {
  const ticket = await findAccessibleTicket(id, user);

  if (user.role === ROLES.CUSTOMER && visibility !== VISIBILITY.PUBLIC) {
    throw new ApiError(400, "Validation failed", [
      { field: "visibility", message: "Customers can only post PUBLIC comments" },
    ]);
  }
  if (ticket.status === STATUSES.CLOSED) {
    throw new ApiError(400, "Cannot comment on a closed ticket");
  }

  const comment = await Comment.create({ ticketId: ticket._id, authorId: user._id, message, visibility });
  const isInternal = visibility === VISIBILITY.INTERNAL;
  await logActivity({
    ticketId: ticket._id,
    performedBy: user._id,
    action: A.COMMENT_ADDED,
    newValue: { commentId: comment._id, visibility, ...(channel ? { channel } : {}) },
    description: `${isInternal ? "Internal note" : "Comment"} added by ${user.name}${channel === "EMAIL" ? " by email" : ""}`,
  });

  if (!isInternal && STAFF.has(user.role)) {
    // First public staff reply = first response. Conditional, so only the first one counts.
    await Ticket.updateOne({ _id: ticket._id, firstResponseAt: null }, { $set: { firstResponseAt: comment.createdAt } });
  }

  if (!isInternal && user.role === ROLES.CUSTOMER && ticket.status === STATUSES.WAITING_FOR_CUSTOMER) {
    const { to } = resolveTransition(ticket, user, STATUSES.IN_PROGRESS, new Date(), "customerReply");
    const result = await Ticket.updateOne(
      { _id: ticket._id, status: STATUSES.WAITING_FOR_CUSTOMER },
      { $set: { status: to } }
    );
    if (result.modifiedCount === 1) {
      await logActivity({
        ticketId: ticket._id,
        performedBy: user._id,
        action: A.STATUS_CHANGED,
        previousValue: STATUSES.WAITING_FOR_CUSTOMER,
        newValue: to,
        description: `Customer replied; status changed from ${STATUSES.WAITING_FOR_CUSTOMER} to ${to}`,
      });
    }
  }

  await comment.populate("authorId", AUTHOR_FIELDS);
  return toCommentJSON(comment);
}

export async function listComments(user, id) {
  const ticket = await findAccessibleTicket(id, user);
  const filter = { ticketId: ticket._id };
  // Filtered in the query itself: internal notes never leave the database for customers.
  if (user.role === ROLES.CUSTOMER) filter.visibility = VISIBILITY.PUBLIC;

  const comments = await Comment.find(filter).sort({ createdAt: 1, _id: 1 }).populate("authorId", AUTHOR_FIELDS).lean();
  return comments.map(({ __v, ...comment }) => comment);
}
