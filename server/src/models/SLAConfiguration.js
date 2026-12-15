import mongoose from "mongoose";
import { PRIORITIES, values } from "../utils/constants.js";

const slaConfigurationSchema = new mongoose.Schema(
  {
    priority: {
      type: String,
      enum: values(PRIORITIES),
      required: [true, "Priority is required"],
      unique: true,
    },
    firstResponseMinutes: {
      type: Number,
      required: [true, "First response target is required"],
      min: [1, "First response target must be at least 1 minute"],
    },
    resolutionMinutes: {
      type: Number,
      required: [true, "Resolution target is required"],
      min: [1, "Resolution target must be at least 1 minute"],
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const SLAConfiguration = mongoose.model("SLAConfiguration", slaConfigurationSchema);
