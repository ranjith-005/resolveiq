import { body } from "express-validator";
import { PAYMENT_STATUSES, DELIVERY_STATUSES, values } from "../utils/constants.js";

const optionalText = (name, max) =>
  body(name)
    .optional()
    .isString().withMessage(`${name} must be a string`).bail()
    .isLength({ max }).withMessage(`${name} cannot exceed ${max} characters`);

// Shape most inbound-email providers can be configured to post. Long subjects/bodies are
// accepted and trimmed to the ticket limits by the service.
export const inboundEmailRules = [
  body("from")
    .exists().withMessage("from is required").bail()
    .isString().withMessage("from must be a string").bail()
    .trim()
    .isLength({ min: 3, max: 320 }).withMessage("from must be an email address"),
  optionalText("subject", 1000),
  optionalText("text", 50000),
  body().custom((b) => Boolean(String(b?.subject ?? "").trim() || String(b?.text ?? "").trim()))
    .withMessage("subject or text is required"),
];

export const orderEventRules = [
  body("orderNumber")
    .exists().withMessage("orderNumber is required").bail()
    .isString().withMessage("orderNumber must be a string").bail()
    .trim()
    .matches(/^ORD-\d+$/i).withMessage("orderNumber must look like ORD-1234"),
  body("paymentStatus")
    .optional()
    .isIn(values(PAYMENT_STATUSES)).withMessage(`paymentStatus must be one of: ${values(PAYMENT_STATUSES).join(", ")}`),
  body("deliveryStatus")
    .optional()
    .isIn(values(DELIVERY_STATUSES)).withMessage(`deliveryStatus must be one of: ${values(DELIVERY_STATUSES).join(", ")}`),
  optionalText("location", 200).trim(),
  optionalText("note", 500).trim(),
  body().custom((b) => Boolean(b?.paymentStatus || b?.deliveryStatus))
    .withMessage("paymentStatus or deliveryStatus is required"),
];
