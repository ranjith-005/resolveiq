import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/constants.js";

export const JWT_ALGORITHM = "HS256";
export const JWT_EXPIRES_IN = "1d";

const INVALID_CREDENTIALS = "Invalid email or password";
export const ACCOUNT_DEACTIVATED = "Account is deactivated";

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, {
    algorithm: JWT_ALGORITHM,
    expiresIn: JWT_EXPIRES_IN,
  });
}

// Takes only name, email and password: role and isActive from the request body never reach the
// model. Every self-registered account is a CUSTOMER.
export async function registerUser({ name, email, password }) {
  if (await User.exists({ email })) {
    throw new ApiError(409, "Email is already registered", [
      { field: "email", message: "Email is already registered" },
    ]);
  }
  // A simultaneous registration can still slip past the check above; the unique index then
  // raises E11000, which the error handler also turns into 409.
  const user = await User.create({ name, email, password, role: ROLES.CUSTOMER });
  return { token: signToken(user), user };
}

// Compared against when the email is unknown, so both failure paths spend the same bcrypt time
// (cost 10, as in the User model) and response timing does not reveal which emails exist.
const DUMMY_HASH = await bcrypt.hash("timing-equaliser-not-a-real-password", 10);

// Unknown email and wrong password get the same message so the response does not reveal which
// emails are registered.
export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select("+password");
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new ApiError(401, INVALID_CREDENTIALS);
  }
  if (!(await user.comparePassword(password))) {
    throw new ApiError(401, INVALID_CREDENTIALS);
  }
  if (!user.isActive) throw new ApiError(403, ACCOUNT_DEACTIVATED);
  return { token: signToken(user), user };
}

export function findUserById(id) {
  return User.findById(id);
}

const UPDATABLE_SELF_FIELDS = ["name", "currentPassword", "newPassword"];

// PATCH /auth/me. Name, and password with the current password. Role, email and isActive can
// never be changed here; sending them is a 400 rather than being silently ignored.
// A wrong current password is 400 (not 401), so the frontend does not treat it as a logout.
export async function updateOwnProfile(userId, sentFields, { name, currentPassword, newPassword }) {
  const rejected = sentFields.filter((f) => !UPDATABLE_SELF_FIELDS.includes(f));
  if (rejected.length) {
    throw new ApiError(
      400,
      "Some fields cannot be changed",
      rejected.map((field) => ({ field, message: `${field} cannot be changed here` }))
    );
  }
  if (name === undefined && newPassword === undefined) throw new ApiError(400, "No fields to update");

  const user = await User.findById(userId).select("+password");
  if (!user) throw new ApiError(401, "User no longer exists");

  if (newPassword !== undefined) {
    if (!currentPassword) {
      throw new ApiError(400, "Validation failed", [{ field: "currentPassword", message: "Current password is required" }]);
    }
    if (!(await user.comparePassword(currentPassword))) {
      throw new ApiError(400, "Validation failed", [{ field: "currentPassword", message: "Current password is incorrect" }]);
    }
    user.password = newPassword; // hashed by the pre-save hook
  }
  if (name !== undefined) user.name = name;
  await user.save();
  return user;
}
