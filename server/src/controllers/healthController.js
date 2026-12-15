import { isDbConnected } from "../config/db.js";
import { sendSuccess } from "../utils/response.js";

export function getHealth(req, res) {
  sendSuccess(res, 200, {
    status: "ok",
    db: isDbConnected() ? "connected" : "disconnected",
  });
}
