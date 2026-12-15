import { isDbConnected } from "../config/db.js";

export function getHealth(req, res) {
  res.status(200).json({
    success: true,
    status: "ok",
    db: isDbConnected() ? "connected" : "disconnected",
  });
}
