import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import {
  findUserById,
  JWT_ALGORITHM,
  JWT_EXPIRES_IN,
  ACCOUNT_DEACTIVATED,
} from "../services/authService.js";

// Requires "Authorization: Bearer <token>". Verifies the JWT, then loads the user from the
// database on every request, so a deactivated or deleted account is blocked immediately rather
// than when its token expires. Sets req.user (a User document; password is never selected).
export async function authenticate(req, res, next) {
  const header = req.get("authorization") || "";
  const [scheme, token] = header.split(" ");

  if (!header) {
    throw new ApiError(401, "Authentication required: no token provided");
  }
  if (scheme !== "Bearer" || !token) {
    throw new ApiError(401, 'Invalid authorization header: expected "Bearer <token>"');
  }

  let payload;
  try {
    // maxAge also rejects tokens older than 1 day that lack an exp claim.
    payload = jwt.verify(token, env.jwtSecret, { algorithms: [JWT_ALGORITHM], maxAge: JWT_EXPIRES_IN });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new ApiError(401, "Token has expired, please log in again");
    }
    throw new ApiError(401, "Invalid token");
  }

  if (!mongoose.isValidObjectId(payload.sub)) {
    throw new ApiError(401, "Invalid token");
  }

  const user = await findUserById(payload.sub);
  if (!user) throw new ApiError(401, "User no longer exists");
  if (!user.isActive) throw new ApiError(403, ACCOUNT_DEACTIVATED);

  req.user = user;
  next();
}
