import { rateLimit } from "express-rate-limit";
import { ROLES } from "../utils/constants.js";

const WINDOW_MS = 15 * 60 * 1000;

// Same JSON 429 body for every limiter: { success: false, message }.
const jsonHandler = (message) =>
  function handler(req, res, next, options) {
    res.status(options.statusCode).json({ success: false, message });
  };

// Memory store (all limiters): per process and reset on restart, which is fine for a single
// instance.

// One shared budget for register + login: 10 requests per 15 minutes per client IP.
// Behind Render's proxy this relies on app.set("trust proxy", 1) in app.js.
export const authLimiter = rateLimit({
  windowMs: WINDOW_MS,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonHandler("Too many attempts, please try again in 15 minutes"),
});

// Per logged-in user, keyed by user id (not IP, so users behind one network don't share a
// budget). Must run after authenticate. Admins are exempt: they are trusted staff and may enter
// tickets in bulk on customers' behalf.
function perUserLimiter({ limit, noun }) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `user:${req.user._id}`,
    skip: (req) => req.user?.role === ROLES.ADMIN,
    handler: jsonHandler(`Too many ${noun}, please try again in 15 minutes`),
  });
}

// Separate budgets: the ticket form calls classify-preview while the customer types, which must
// not use up the ticket-creation budget.
export const ticketCreateLimiter = perUserLimiter({ limit: 20, noun: "tickets created" });
export const classifyPreviewLimiter = perUserLimiter({ limit: 60, noun: "classification previews" });

// Machine endpoints (/inbound/*), per calling IP. Generous: a provider may forward bursts of
// email, but a leaked secret still can't flood the ticket queue.
export const inboundLimiter = rateLimit({
  windowMs: WINDOW_MS,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonHandler("Too many inbound requests, please try again in 15 minutes"),
});
