import { ApiError } from "../utils/ApiError.js";

// Use after authenticate: router.get("/x", authenticate, requireRole(ROLES.ADMIN), handler).
// The role comes from the database user loaded by authenticate, not from the token or body.
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, "Authentication required: no token provided"));
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, "You do not have permission to perform this action"));
    }
    next();
  };
}
