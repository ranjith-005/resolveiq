import mongoose from "mongoose";
import { CATEGORIES, PRIORITIES, STATUSES, CHANNELS, values } from "../utils/constants.js";
import { getNextSequence } from "./Counter.js";

const TICKET_SEQUENCE = "ticket";
const TICKET_ID_OFFSET = 1000; // first ticket is TKT-1001

const ticketSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
    },
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: [150, "Title cannot exceed 150 characters"],
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: [5000, "Description cannot exceed 5000 characters"],
    },
    category: {
      type: String,
      enum: values(CATEGORIES),
      required: [true, "Category is required"],
    },
    suggestedCategory: {
      type: String,
      enum: values(CATEGORIES),
    },
    priority: {
      type: String,
      enum: values(PRIORITIES),
      required: [true, "Priority is required"],
    },
    suggestedPriority: {
      type: String,
      enum: values(PRIORITIES),
    },
    status: {
      type: String,
      enum: values(STATUSES),
      default: STATUSES.OPEN,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Customer is required"],
    },
    assignedAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    firstResponseAt: { type: Date, default: null },
    firstResponseDeadline: { type: Date },
    resolutionDeadline: { type: Date },
    resolvedAt: { type: Date, default: null },
    // Set when the system could not find an eligible agent (SPEC 9.3).
    needsAttention: { type: Boolean, default: false },
    // Where the ticket came from (web form, inbound email, or opened by the system).
    channel: { type: String, enum: values(CHANNELS), default: CHANNELS.WEB },
    // The customer's order this ticket is about, if any. Always one of the customer's own orders.
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
  },
  { timestamps: true }
);

ticketSchema.index({ customerId: 1, createdAt: -1 });
ticketSchema.index({ assignedAgentId: 1, status: 1 });
ticketSchema.index({ status: 1, priority: 1 });
ticketSchema.index({ firstResponseDeadline: 1 });
ticketSchema.index({ orderId: 1, status: 1 });
ticketSchema.index({ title: "text", description: "text" });

// Runs before validation so the required ticketId is present when validators run.
ticketSchema.pre("validate", async function () {
  if (!this.isNew || this.ticketId) return;
  const seq = await getNextSequence(TICKET_SEQUENCE);
  this.ticketId = `TKT-${TICKET_ID_OFFSET + seq}`;
});

export const Ticket = mongoose.model("Ticket", ticketSchema);
