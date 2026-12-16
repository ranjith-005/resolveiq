import crypto from "node:crypto";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const digest = (value) => crypto.createHash("sha256").update(String(value)).digest();

// Machine-to-machine endpoints (/api/v1/inbound/*) are called by the email provider and the order
// system, not by logged-in users. They must send the shared INBOUND_SECRET in X-Inbound-Secret.
// Compared in constant time (hashing first makes both sides the same length).
export function requireInboundSecret(req, res, next) {
  if (!env.inboundSecret) {
    return next(new ApiError(503, "Inbound integrations are not configured on this server"));
  }
  const sent = req.get("x-inbound-secret");
  if (!sent || !crypto.timingSafeEqual(digest(sent), digest(env.inboundSecret))) {
    return next(new ApiError(401, "Invalid or missing inbound secret"));
  }
  next();
}
