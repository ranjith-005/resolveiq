// Development seed: wipes the ResolveIQ collections and fills them with demo data.
// Run with `npm run seed`. Running it again always gives the same clean result.
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectDB } from "../config/db.js";
import {
  User,
  Counter,
  Ticket,
  Comment,
  ActivityLog,
  SLAConfiguration,
  Order,
} from "../models/index.js";
import { ACTIVITY_ACTIONS, VISIBILITY } from "../utils/constants.js";
import { DEMO_PASSWORDS, users, slaConfigurations, orders, tickets, comments } from "./data.js";

if (env.isProduction) {
  console.error("Refusing to seed: NODE_ENV is production.");
  process.exit(1);
}

const MINUTE = 60 * 1000;
const ALL_MODELS = [User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration, Order];

const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * MINUTE);
const daysAgo = (now, days) => addMinutes(now, -days * 24 * 60);

// Saves a document with the dates we set ourselves instead of "now".
const saveWithDates = (doc) => doc.save({ timestamps: false });

async function clearDatabase() {
  for (const Model of ALL_MODELS) {
    await Model.deleteMany({});
    await Model.syncIndexes();
  }
}

async function seedUsers() {
  const byKey = {};
  // One at a time with create() so the password-hashing pre-save hook runs.
  for (const { key, ...data } of users) {
    byKey[key] = await User.create({ ...data, password: DEMO_PASSWORDS[data.role] });
  }
  return byKey;
}

async function seedSla() {
  await SLAConfiguration.insertMany(slaConfigurations);
  return Object.fromEntries(slaConfigurations.map((sla) => [sla.priority, sla]));
}

async function seedOrders(userByKey) {
  const now = new Date();
  const byNumber = {};
  for (const o of orders) {
    const createdAt = daysAgo(now, o.createdDaysAgo);
    const order = new Order({
      orderNumber: o.orderNumber,
      customerId: userByKey[o.customer]._id,
      items: o.items,
      totalAmount: o.items.reduce((sum, i) => sum + i.price * i.quantity, 0),
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      paymentReference: o.paymentReference,
      deliveryStatus: o.deliveryStatus,
      courier: o.courier,
      trackingNumber: o.trackingNumber,
      expectedDeliveryAt: o.expectedDeliveryDaysAgo != null ? daysAgo(now, o.expectedDeliveryDaysAgo) : undefined,
      trackingEvents: o.events.map((e) => ({ status: e.status, location: e.location, note: e.note, at: daysAgo(now, e.daysAgo) })),
      createdAt,
      updatedAt: createdAt,
    });
    await saveWithDates(order);
    byNumber[o.orderNumber] = order;
  }
  return byNumber;
}

function describeEvent(event, userByKey) {
  const A = ACTIVITY_ACTIONS;
  switch (event.action) {
    case A.TICKET_ASSIGNED:
      return `Assigned to ${event.agentName}`;
    case A.NEEDS_ATTENTION_FLAGGED:
      return `Flagged for administrator attention: ${event.reason}`;
    case A.STATUS_CHANGED:
      return `Status changed from ${event.from} to ${event.to}`;
    case A.PRIORITY_CHANGED:
      return `Priority changed from ${event.from} to ${event.to}`;
    case A.TICKET_REOPENED:
      return `Ticket reopened by ${userByKey[event.by]?.name ?? "the system"}`;
    default:
      return event.action;
  }
}

async function seedTickets(userByKey, slaByPriority, orderByNumber) {
  const now = new Date();
  const created = [];
  const logs = [];

  // Sequential so the counter hands out TKT-1001, TKT-1002, ... in order.
  for (const t of tickets) {
    const createdAt = addMinutes(now, -t.createdMinutesAgo);
    const sla = slaByPriority[t.priority];
    const agent = t.agent ? userByKey[t.agent] : null;
    const lastEventAt = Math.max(0, ...t.events.map((e) => e.at));

    const ticket = new Ticket({
      title: t.title,
      description: t.description,
      category: t.category,
      suggestedCategory: t.suggestedCategory,
      priority: t.priority,
      suggestedPriority: t.suggestedPriority,
      status: t.status,
      customerId: userByKey[t.customer]._id,
      assignedAgentId: agent?._id ?? null,
      firstResponseAt: t.firstResponseAfter != null ? addMinutes(createdAt, t.firstResponseAfter) : null,
      firstResponseDeadline: addMinutes(createdAt, sla.firstResponseMinutes),
      resolutionDeadline: addMinutes(createdAt, sla.resolutionMinutes),
      resolvedAt: t.resolvedAfter != null ? addMinutes(createdAt, t.resolvedAfter) : null,
      needsAttention: t.needsAttention ?? false,
      orderId: t.order ? orderByNumber[t.order]._id : null,
      createdAt,
      updatedAt: addMinutes(createdAt, lastEventAt),
    });
    await saveWithDates(ticket);
    created.push(ticket);

    logs.push({
      ticketId: ticket._id,
      performedBy: userByKey[t.customer]._id,
      action: ACTIVITY_ACTIONS.TICKET_CREATED,
      newValue: { category: t.category, priority: t.priority },
      description: t.createdDescription ?? "Ticket created",
      createdAt,
    });

    for (const event of t.events) {
      const isAssignment = event.action === ACTIVITY_ACTIONS.TICKET_ASSIGNED;
      const isFlag = event.action === ACTIVITY_ACTIONS.NEEDS_ATTENTION_FLAGGED;
      logs.push({
        ticketId: ticket._id,
        performedBy: event.by ? userByKey[event.by]._id : null,
        action: event.action,
        previousValue: isAssignment || isFlag ? null : event.from ?? null,
        // Same shapes the API writes: { agentId, name } for assignments, { reason } for flags.
        newValue: isAssignment
          ? { agentId: agent._id, name: agent.name }
          : isFlag
            ? { reason: event.reason }
            : event.to ?? null,
        description: describeEvent({ ...event, agentName: agent?.name }, userByKey),
        createdAt: addMinutes(createdAt, event.at),
      });
    }
  }

  return { created, logs };
}

async function seedComments(createdTickets, userByKey, logs) {
  for (const c of comments) {
    const ticket = createdTickets[c.ticket];
    const createdAt = addMinutes(ticket.createdAt, c.at);
    const author = userByKey[c.author];

    await saveWithDates(
      new Comment({
        ticketId: ticket._id,
        authorId: author._id,
        message: c.message,
        visibility: c.visibility,
        createdAt,
      })
    );

    logs.push({
      ticketId: ticket._id,
      performedBy: author._id,
      action: ACTIVITY_ACTIONS.COMMENT_ADDED,
      newValue: { visibility: c.visibility },
      description: `${c.visibility === VISIBILITY.INTERNAL ? "Internal note" : "Comment"} added by ${author.name}`,
      createdAt,
    });
  }
}

async function seedActivityLogs(logs) {
  logs.sort((a, b) => a.createdAt - b.createdAt);
  for (const log of logs) {
    await saveWithDates(new ActivityLog(log));
  }
}

async function printSummary(userByKey) {
  const counts = {};
  for (const Model of ALL_MODELS) {
    counts[Model.modelName] = await Model.countDocuments();
  }
  console.log("\nSeed complete. Documents per collection:");
  console.table(counts);

  console.log("Demo logins (development only):");
  console.table(
    users.map(({ key, email, role, supportedCategories, availabilityStatus }) => ({
      name: userByKey[key].name,
      role,
      email,
      password: DEMO_PASSWORDS[role],
      categories: supportedCategories?.join(", ") ?? "",
      availability: availabilityStatus ?? "",
    }))
  );
}

async function seed() {
  await connectDB();
  console.log("Clearing collections...");
  await clearDatabase();

  const userByKey = await seedUsers();
  const slaByPriority = await seedSla();
  const orderByNumber = await seedOrders(userByKey);
  const { created, logs } = await seedTickets(userByKey, slaByPriority, orderByNumber);
  await seedComments(created, userByKey, logs);
  await seedActivityLogs(logs);

  await printSummary(userByKey);
}

try {
  await seed();
} catch (error) {
  console.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
