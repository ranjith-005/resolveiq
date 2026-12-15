// The one success shape used by every endpoint: { success: true, data, message? }.
// Errors go through ApiError and the central error handler instead.
export function sendSuccess(res, statusCode, data, message) {
  const body = { success: true, data };
  if (message) body.message = message;
  return res.status(statusCode).json(body);
}
