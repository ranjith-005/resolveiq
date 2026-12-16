import { matchedData } from "express-validator";
import { listOrders } from "../services/order.service.js";
import { sendSuccess } from "../utils/response.js";

export async function list(req, res) {
  sendSuccess(res, 200, await listOrders(req.user, matchedData(req, { locations: ["query"] })));
}
