import mongoose from "mongoose";
import { VISIBILITY, values } from "../utils/constants.js";

const commentSchema = new mongoose.Schema(
  {
    ticketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: [true, "Ticket is required"],
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Author is required"],
    },
    message: {
      type: String,
      required: [true, "Message is required"],
      trim: true,
      maxlength: [2000, "Message cannot exceed 2000 characters"],
    },
    // INTERNAL comments are staff-only notes and must never reach customers.
    visibility: {
      type: String,
      enum: values(VISIBILITY),
      default: VISIBILITY.PUBLIC,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

commentSchema.index({ ticketId: 1, createdAt: 1 });

export const Comment = mongoose.model("Comment", commentSchema);
