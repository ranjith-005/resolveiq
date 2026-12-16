import { matchedData } from "express-validator";
import { handleInboundEmail } from "../services/inbound.service.js";
import { applyOrderEvent } from "../services/order.service.js";
import { sendSuccess } from "../utils/response.js";

const bodyData = (req) => matchedData(req, { locations: ["body"] });

export async function email(req, res) {
  const result = await handleInboundEmail(bodyData(req));
  sendSuccess(res, 200, result, result.action === "REJECTED" ? "Email rejected" : "Email processed");
}

export async function orderEvent(req, res) {
  sendSuccess(res, 200, await applyOrderEvent(bodyData(req)), "Order event processed");
}
