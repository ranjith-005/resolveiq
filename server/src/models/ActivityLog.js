import mongoose from "mongoose";
import { ACTIVITY_ACTIONS, values } from "../utils/constants.js";

const activityLogSchema = new mongoose.Schema(
  {
    ticketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: [true, "Ticket is required"],
    },
    // null means the system performed the action (e.g. automatic assignment).
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    action: {
      type: String,
      enum: values(ACTIVITY_ACTIONS),
      required: [true, "Action is required"],
    },
    previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    description: { type: String, trim: true },
  },
  // Logs are never edited, so only createdAt.
  { timestamps: { createdAt: true, updatedAt: false } }
);

activityLogSchema.index({ ticketId: 1, createdAt: 1 });

export const ActivityLog = mongoose.model("ActivityLog", activityLogSchema);
