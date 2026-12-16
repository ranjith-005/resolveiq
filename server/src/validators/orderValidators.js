import { query } from "express-validator";

export const listOrdersRules = [
  query("customerId")
    .optional()
    .isString().withMessage("customerId must be a single value").bail()
    .isMongoId().withMessage("customerId must be a valid id"),
];
