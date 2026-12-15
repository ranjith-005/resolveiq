// Model verification: `npm run verify:models`.
// Runs ONLY against a throwaway database (resolveiq_verify) on the cluster in .env,
// creates its own test data, and drops that database at the end, even if a check fails.
// The dev data is never read or written.
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import {
  User,
  Counter,
  Ticket,
  Comment,
  ActivityLog,
  SLAConfiguration,
} from "../src/models/index.js";

const VERIFY_DB = "resolveiq_verify";
const ALL_MODELS = [User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration];

let passed = 0;
let failed = 0;

function report(ok, label, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `  (${detail})` : ""}`);
}

// fn returns true/false, or { ok, detail }. A thrown error counts as FAIL; the run continues.
async function check(label, fn) {
  try {
    const result = await fn();
    const ok = typeof result === "object" && result !== null ? result.ok : result;
    report(Boolean(ok), label, result?.detail);
  } catch (error) {
    report(false, label, `threw: ${error.message}`);
  }
}

const id = () => new mongoose.Types.ObjectId();
const hasError = (doc, path) => Boolean(doc.validateSync()?.errors?.[path]);
const indexKeys = async (Model) =>
  (await Model.collection.indexes()).map((i) => ({ key: JSON.stringify(i.key), unique: !!i.unique }));
const hasIndex = (keys, key) => keys.some((k) => k.key === JSON.stringify(key));

async function expectDuplicateKey(fn) {
  try {
    await fn();
    return { ok: false, detail: "no error was raised" };
  } catch (error) {
    return { ok: error.code === 11000, detail: error.message };
  }
}

async function runChecks() {
  // ---------- User ----------
  const user = await User.create({
    name: "Verify User",
    email: "  Verify.User@Example.TEST ",
    password: "Secret@123",
  });
  const withPassword = await User.findById(user._id).select("+password");

  await check("User: password stored as bcrypt cost-10 hash", () => ({
    ok: withPassword.password.startsWith("$2b$10$"),
    detail: withPassword.password.slice(0, 7),
  }));
  await check("User: comparePassword accepts the right password", async () =>
    (await withPassword.comparePassword("Secret@123")) === true);
  await check("User: comparePassword rejects a wrong password", async () =>
    (await withPassword.comparePassword("wrong-password")) === false);

  const withoutPassword = await User.findById(user._id);
  await check("User: default findOne does not return password", () => withoutPassword.password === undefined);
  await check("User: comparePassword without +password throws", async () => {
    try {
      await withoutPassword.comparePassword("Secret@123");
      return false;
    } catch {
      return true;
    }
  });
  await check("User: toJSON has no password or __v", () => {
    const json = withPassword.toJSON();
    return { ok: !("password" in json) && !("__v" in json), detail: Object.keys(json).join(",") };
  });
  await check("User: re-saving without a password change keeps the same hash", async () => {
    const before = withPassword.password;
    withPassword.name = "Verify User Renamed";
    await withPassword.save();
    const after = (await User.findById(user._id).select("+password")).password;
    return before === after;
  });
  await check("User: email stored lowercased and trimmed", () => ({
    ok: user.email === "verify.user@example.test",
    detail: user.email,
  }));
  await check("User: defaults are CUSTOMER, AVAILABLE, isActive true, no categories", () =>
    user.role === "CUSTOMER" &&
    user.availabilityStatus === "AVAILABLE" &&
    user.isActive === true &&
    user.supportedCategories.length === 0);
  await check("User: duplicate email rejected (E11000)", () =>
    expectDuplicateKey(() =>
      User.create({ name: "Dup", email: "verify.user@example.test", password: "Secret@123" })));
  await check("User: invalid role rejected", () =>
    hasError(new User({ name: "X", email: "x@y.test", password: "Secret@123", role: "SUPERUSER" }), "role"));
  await check("User: invalid supported category rejected", () =>
    hasError(
      new User({ name: "X", email: "x@y.test", password: "Secret@123", supportedCategories: ["FOOD"] }),
      "supportedCategories.0"
    ));
  await check("User: password shorter than 8 characters rejected", () =>
    hasError(new User({ name: "X", email: "x@y.test", password: "short" }), "password"));
  await check("User: invalid email format rejected", () =>
    hasError(new User({ name: "X", email: "not-an-email", password: "Secret@123" }), "email"));

  // ---------- Ticket ----------
  const baseTicket = {
    title: "Verify ticket",
    description: "Created by verify-models",
    category: "PAYMENT",
    priority: "HIGH",
    customerId: user._id,
  };
  const t1 = await Ticket.create(baseTicket);
  const t2 = await Ticket.create(baseTicket);

  await check("Ticket: first two tickets are TKT-1001 and TKT-1002", () => ({
    ok: t1.ticketId === "TKT-1001" && t2.ticketId === "TKT-1002",
    detail: `${t1.ticketId}, ${t2.ticketId}`,
  }));
  await check("Ticket: defaults are status OPEN, needsAttention false, no agent", () =>
    t1.status === "OPEN" && t1.needsAttention === false && t1.assignedAgentId === null);
  await check("Ticket: has createdAt and updatedAt", () => t1.createdAt instanceof Date && t1.updatedAt instanceof Date);

  await check("Ticket: 20 concurrent creates all get distinct IDs", async () => {
    const created = await Promise.all(Array.from({ length: 20 }, () => Ticket.create(baseTicket)));
    const ids = created.map((t) => t.ticketId);
    return { ok: new Set(ids).size === 20, detail: ids.join(",") };
  });
  await check("Ticket: counter ends at 22 after 22 tickets", async () => {
    const counter = await Counter.findById("ticket").lean();
    return { ok: counter?.seq === 22, detail: `seq=${counter?.seq}` };
  });
  await check("Ticket: all 22 ticketIds in the collection are unique", async () => {
    const ids = await Ticket.distinct("ticketId");
    return { ok: ids.length === 22 && (await Ticket.countDocuments()) === 22, detail: `${ids.length} distinct` };
  });

  await check("Ticket: title over 150 characters rejected", () =>
    hasError(new Ticket({ ...baseTicket, title: "a".repeat(151) }), "title"));
  await check("Ticket: description over 5000 characters rejected", () =>
    hasError(new Ticket({ ...baseTicket, description: "d".repeat(5001) }), "description"));
  await check("Ticket: invalid category rejected", () =>
    hasError(new Ticket({ ...baseTicket, category: "FOOD" }), "category"));
  await check("Ticket: invalid priority rejected", () =>
    hasError(new Ticket({ ...baseTicket, priority: "URGENT" }), "priority"));
  await check("Ticket: invalid status rejected", () =>
    hasError(new Ticket({ ...baseTicket, status: "PENDING" }), "status"));
  await check("Ticket: missing customerId rejected", () =>
    hasError(new Ticket({ ...baseTicket, customerId: undefined }), "customerId"));

  const ticketIndexes = await indexKeys(Ticket);
  for (const key of [
    { customerId: 1, createdAt: -1 },
    { assignedAgentId: 1, status: 1 },
    { status: 1, priority: 1 },
    { firstResponseDeadline: 1 },
  ]) {
    await check(`Ticket: index ${JSON.stringify(key)} exists`, () => hasIndex(ticketIndexes, key));
  }
  await check("Ticket: text index on title + description exists", async () => {
    const text = (await Ticket.collection.indexes()).find((i) => i.key._fts === "text");
    return { ok: !!text && "title" in text.weights && "description" in text.weights, detail: JSON.stringify(text?.weights) };
  });
  await check("Ticket: ticketId index is unique", () =>
    ticketIndexes.some((k) => k.key === JSON.stringify({ ticketId: 1 }) && k.unique));

  // ---------- Comment ----------
  const comment = await Comment.create({ ticketId: t1._id, authorId: user._id, message: "Hello" });
  await check("Comment: visibility defaults to PUBLIC", () => comment.visibility === "PUBLIC");
  await check("Comment: has createdAt and no updatedAt", async () => {
    const raw = await Comment.findById(comment._id).lean();
    return raw.createdAt instanceof Date && !("updatedAt" in raw);
  });
  await check("Comment: message over 2000 characters rejected", () =>
    hasError(new Comment({ ticketId: id(), authorId: id(), message: "m".repeat(2001) }), "message"));
  await check("Comment: invalid visibility rejected", () =>
    hasError(new Comment({ ticketId: id(), authorId: id(), message: "x", visibility: "SECRET" }), "visibility"));
  await check("Comment: index {ticketId:1, createdAt:1} exists", async () =>
    hasIndex(await indexKeys(Comment), { ticketId: 1, createdAt: 1 }));

  // ---------- ActivityLog ----------
  const log = await ActivityLog.create({
    ticketId: t1._id,
    action: "STATUS_CHANGED",
    previousValue: { from: "OPEN" },
    newValue: ["ASSIGNED", 2],
  });
  const rawLog = await ActivityLog.findById(log._id).lean();
  await check("ActivityLog: performedBy defaults to null (system)", () => rawLog.performedBy === null);
  await check("ActivityLog: has createdAt and no updatedAt", () =>
    rawLog.createdAt instanceof Date && !("updatedAt" in rawLog));
  await check("ActivityLog: Mixed values round-trip", () => ({
    ok:
      JSON.stringify(rawLog.previousValue) === JSON.stringify({ from: "OPEN" }) &&
      JSON.stringify(rawLog.newValue) === JSON.stringify(["ASSIGNED", 2]),
    detail: `${JSON.stringify(rawLog.previousValue)} / ${JSON.stringify(rawLog.newValue)}`,
  }));
  await check("ActivityLog: invalid action rejected", () =>
    hasError(new ActivityLog({ ticketId: id(), action: "DELETED" }), "action"));
  await check("ActivityLog: index {ticketId:1, createdAt:1} exists", async () =>
    hasIndex(await indexKeys(ActivityLog), { ticketId: 1, createdAt: 1 }));

  // ---------- SLAConfiguration ----------
  const sla = await SLAConfiguration.create({ priority: "HIGH", firstResponseMinutes: 60, resolutionMinutes: 1440 });
  await check("SLAConfiguration: has updatedAt and no createdAt", async () => {
    const raw = await SLAConfiguration.findById(sla._id).lean();
    return raw.updatedAt instanceof Date && !("createdAt" in raw);
  });
  await check("SLAConfiguration: isActive defaults to true", () => sla.isActive === true);
  await check("SLAConfiguration: duplicate priority rejected (E11000)", () =>
    expectDuplicateKey(() =>
      SLAConfiguration.create({ priority: "HIGH", firstResponseMinutes: 30, resolutionMinutes: 600 })));
  await check("SLAConfiguration: minutes below 1 rejected", () => {
    const doc = new SLAConfiguration({ priority: "LOW", firstResponseMinutes: 0, resolutionMinutes: 0 });
    return hasError(doc, "firstResponseMinutes") && hasError(doc, "resolutionMinutes");
  });
  await check("SLAConfiguration: invalid priority rejected", () =>
    hasError(new SLAConfiguration({ priority: "URGENT", firstResponseMinutes: 5, resolutionMinutes: 5 }), "priority"));
}

async function main() {
  if (env.isProduction) {
    console.error("FAIL  Refusing to run: NODE_ENV is production.");
    process.exitCode = 1;
    return;
  }

  try {
    await mongoose.connect(env.mongodbUri, { dbName: VERIFY_DB });
  } catch (error) {
    console.error(`FAIL  Could not connect to MongoDB: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  // Safety guard: never write anywhere except the throwaway database.
  if (mongoose.connection.name !== VERIFY_DB) {
    console.error(`FAIL  Connected to "${mongoose.connection.name}", expected "${VERIFY_DB}". Nothing was written.`);
    await mongoose.disconnect();
    process.exitCode = 1;
    return;
  }
  console.log(`Using throwaway database "${VERIFY_DB}" (dev data is not touched)\n`);

  try {
    await mongoose.connection.dropDatabase(); // leftovers from an interrupted run
    for (const Model of ALL_MODELS) await Model.syncIndexes();
    await runChecks();
  } catch (error) {
    report(false, "Unexpected error during checks", error.message);
  } finally {
    try {
      await mongoose.connection.dropDatabase();
      const remaining = await mongoose.connection.db.listCollections().toArray();
      report(remaining.length === 0, `Cleanup: "${VERIFY_DB}" dropped`, `${remaining.length} collections left`);
    } catch (error) {
      report(false, `Cleanup: "${VERIFY_DB}" dropped`, error.message);
    }
    await mongoose.disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
}

await main();
