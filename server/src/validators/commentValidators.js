import { body } from "express-validator";
import { VISIBILITY, values } from "../utils/constants.js";
import { ticketIdParam } from "./ticketValidators.js";

export const createCommentRules = [
  ...ticketIdParam,
  body("message")
    .exists().withMessage("Message is required").bail()
    .isString().withMessage("Message must be a string").bail()
    .trim()
    .isLength({ min: 1 }).withMessage("Message is required").bail()
    .isLength({ max: 2000 }).withMessage("Message cannot exceed 2000 characters"),
  body("visibility")
    .optional()
    .isString().withMessage("visibility must be a string").bail()
    .isIn(values(VISIBILITY)).withMessage(`visibility must be one of: ${values(VISIBILITY).join(", ")}`),
];
