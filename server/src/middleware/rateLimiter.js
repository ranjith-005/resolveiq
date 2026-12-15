import { rateLimit } from "express-rate-limit";

// One shared budget for register + login: 10 requests per 15 minutes per client IP.
// Memory store: per process and reset on restart, which is fine for a single instance.
// Behind Render's proxy this relies on app.set("trust proxy", 1) in app.js.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler(req, res, next, options) {
    res.status(options.statusCode).json({
      success: false,
      message: "Too many attempts, please try again in 15 minutes",
    });
  },
});
