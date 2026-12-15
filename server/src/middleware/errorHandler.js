import { env } from "../config/env.js";

// Runs after every route: anything that reaches here matched no route.
export function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
}

// Central error handler. Express recognises it by its four arguments.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || "Internal server error";
  // Per-field details, [{ field, message }]: set by ApiError (validate middleware) or below.
  let errors = Array.isArray(err.errors) ? err.errors : undefined;

  // Errors raised by express.json() while reading the request body
  if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Request body is not valid JSON";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body is too large";
  } else if (err.name === "ValidationError" && err.errors) {
    // Mongoose schema validation that got past the request validators
    statusCode = 400;
    message = "Validation failed";
    errors = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err.code === 11000) {
    // Unique index violation, e.g. two registrations with the same email at the same moment
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0];
    statusCode = 409;
    message = field === "email" ? "Email is already registered" : "Duplicate value";
    errors = field ? [{ field, message }] : undefined;
  }

  if (statusCode < 400 || statusCode > 599) statusCode = 500;

  // Unexpected server errors: log the details, hide them from clients in production
  if (statusCode >= 500) {
    console.error(err);
    if (env.isProduction) message = "Internal server error";
  }

  const body = { success: false, message };
  if (errors && statusCode < 500) body.errors = errors;
  if (!env.isProduction) body.stack = err.stack;

  res.status(statusCode).json(body);
}
