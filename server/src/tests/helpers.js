import mongoose from "mongoose";
import request from "supertest";
import { env } from "../config/env.js";
import app from "../app.js";
import { User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration, Order } from "../models/index.js";
import { signToken } from "../services/authService.js";
import { ROLES, AVAILABILITY } from "../utils/constants.js";

const MODELS = [User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration, Order];
// Every test file connects to the throwaway database "resolveiq_test" on the configured cluster,
// starts from an empty database and drops it at the end. Jest runs files one at a time
// (--runInBand), so files never share data.
export const TEST_DB = "resolveiq_test";

export async function startDb() {
  await mongoose.connect(env.mongodbUri, { dbName: TEST_DB });
  if (mongoose.connection.name !== TEST_DB) throw new Error(`Refusing to run tests against "${mongoose.connection.name}"`);
  await mongoose.connection.dropDatabase();
  for (const Model of MODELS) await Model.syncIndexes();
}

export async function clearDb() {
  await Promise.all(MODELS.map((Model) => Model.deleteMany({})));
}

export async function stopDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

export const api = () => request(app);
export const auth = (user) => ({ Authorization: `Bearer ${signToken(user)}` });

export function createCustomer(overrides = {}) {
  return User.create({ name: "Carlos Customer", email: "carlos@test.dev", password: "Customer@123", ...overrides });
}

export function createAdmin(overrides = {}) {
  return User.create({ name: "Ada Admin", email: "admin@test.dev", password: "Admin@1234", role: ROLES.ADMIN, ...overrides });
}

export function createAgent(overrides = {}) {
  return User.create({
    name: "Paula Payments",
    email: "paula@test.dev",
    password: "Agent@1234",
    role: ROLES.AGENT,
    supportedCategories: ["PAYMENT", "REFUND"],
    availabilityStatus: AVAILABILITY.AVAILABLE,
    ...overrides,
  });
}

export const MIN = 60 * 1000;

// Matches INBOUND_SECRET set in setupEnv.js.
export const inboundHeaders = () => ({ "X-Inbound-Secret": process.env.INBOUND_SECRET });

let orderSeq = 9000;
export function createOrder(customer, overrides = {}) {
  orderSeq += 1;
  return Order.create({
    orderNumber: `ORD-${orderSeq}`,
    customerId: customer._id,
    items: [{ name: "Test item", quantity: 1, price: 999 }],
    totalAmount: 999,
    paymentMethod: "UPI",
    paymentStatus: "PAID",
    paymentReference: "UPI-TEST-1",
    deliveryStatus: "SHIPPED",
    ...overrides,
  });
}
