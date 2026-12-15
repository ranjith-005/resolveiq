import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { ROLES, CATEGORIES, AVAILABILITY, values } from "../utils/constants.js";

const SALT_ROUNDS = 10;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      maxlength: [100, "Name cannot exceed 100 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Email is not valid"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false, // never returned unless explicitly requested with .select("+password")
    },
    role: {
      type: String,
      enum: values(ROLES),
      default: ROLES.CUSTOMER,
    },
    // Only meaningful for agents: the categories they can handle.
    supportedCategories: {
      type: [{ type: String, enum: values(CATEGORIES) }],
      default: [],
    },
    availabilityStatus: {
      type: String,
      enum: values(AVAILABILITY),
      default: AVAILABILITY.AVAILABLE,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Hash the password only when it is new or changed (Mongoose 9: async, no next()).
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

userSchema.methods.comparePassword = async function (plain) {
  if (!this.password) {
    throw new Error("Password not loaded: query the user with .select('+password')");
  }
  return bcrypt.compare(plain, this.password);
};

export const User = mongoose.model("User", userSchema);
