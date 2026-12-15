import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import routes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";

const app = express();

// On Render the app sits behind one reverse proxy. Trusting exactly one hop makes req.ip the
// real client address (from X-Forwarded-For), which the auth rate limiter keys on.
if (env.isProduction) app.set("trust proxy", 1);

// Security middleware
app.use(helmet());
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json({ limit: "100kb" }));

// API routes
app.use("/api/v1", routes);

// Unknown routes, then the central error handler (must be last)
app.use(notFound);
app.use(errorHandler);

export default app;
