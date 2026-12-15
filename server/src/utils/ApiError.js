// An expected, client-facing error. Throw it (or pass it to next()) anywhere in the request
// chain; the central error handler turns it into { success: false, message, errors? }.
export class ApiError extends Error {
  /**
   * @param {number} statusCode HTTP status, 4xx or 5xx
   * @param {string} message    Safe to show to the client
   * @param {{ field: string, message: string }[]} [errors] Per-field details (validation)
   */
  constructor(statusCode, message, errors) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    if (errors) this.errors = errors;
  }
}
