import { validationResult } from "express-validator";
import { ApiError } from "../utils/ApiError.js";

// Place after a list of express-validator rules. Collects the results into a single 400
// with one entry per field (its first failing rule): { field, message }.
export function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const errors = result
    .array({ onlyFirstError: true })
    .map((error) => ({ field: error.path, message: error.msg }));

  next(new ApiError(400, "Validation failed", errors));
}
