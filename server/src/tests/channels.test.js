// Multichannel intake (email-to-ticket), orders inside tickets, and proactive outreach.
import {
  api,
  auth,
  startDb,
  stopDb,
  clearDb,
  createCustomer,
  createAdmin,
  createAgent,
  createOrder,
  inboundHeaders,
} from "./helpers.js";
import { Ticket, Comment, ActivityLog } from "../models/index.js";
import { parseAddress, cleanSubject, stripQuotedReply } from "../services/inbound.service.js";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const sendEmail = (body, headers = inboundHeaders()) => api().post("/api/v1/inbound/email").set(headers).send(body);
const sendOrderEvent = (body) => api().post("/api/v1/inbound/order-events").set(inboundHeaders()).send(body);

async function setup() {
  const customer = await createCustomer();
  const other = await createCustomer({ name: "Olga Other", email: "olga@test.dev" });
  const admin = await createAdmin();
  const payAgent = await createAgent();
  const deliveryAgent = await createAgent({
    name: "Dina Delivery",
    email: "dina@test.dev",
    supportedCategories: ["DELIVERY"],
  });
  return { customer, other, admin, payAgent, deliveryAgent };
}

describe("email parsing helpers", () => {
  test("parseAddress takes the address out of a display name", () => {
    expect(parseAddress("Carlos C <Carlos@Test.dev>")).toBe("carlos@test.dev");
    expect(parseAddress(" carlos@test.dev ")).toBe("carlos@test.dev");
  });
  test("cleanSubject drops reply/forward prefixes", () => {
    expect(cleanSubject("Re: Fwd: RE: Payment failed")).toBe("Payment failed");
  });
  test("stripQuotedReply keeps only the new text", () => {
    const text = "Still not received.\nThanks\n\nOn Mon, 14 Dec 2026, Support wrote:\n> Your order is on its way";
    expect(stripQuotedReply(text)).toBe("Still not received.\nThanks");
  });
});

describe("POST /inbound/email", () => {
  test("needs the shared secret", async () => {
    await setup();
    const res = await sendEmail({ from: "carlos@test.dev", subject: "Hi", text: "Hello" }, { "X-Inbound-Secret": "wrong" });
    expect(res.status).toBe(401);
    const none = await api().post("/api/v1/inbound/email").send({ from: "carlos@test.dev", subject: "Hi" });
    expect(none.status).toBe(401);
    expect(await Ticket.countDocuments()).toBe(0);
  });

  test("validates the payload", async () => {
    const res = await sendEmail({ from: "carlos@test.dev" });
    expect(res.status).toBe(400);
  });

  test("creates an EMAIL ticket through the normal pipeline and links the order it mentions", async () => {
    const { customer, payAgent } = await setup();
    const order = await createOrder(customer, { paymentStatus: "FAILED" });
    const res = await sendEmail({
      from: `Carlos <${customer.email}>`,
      subject: "Money deducted but order not confirmed",
      text: `My UPI payment was debited but order ${order.orderNumber} shows as failed.`,
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ action: "TICKET_CREATED", orderNumber: order.orderNumber });

    const ticket = await Ticket.findOne({ ticketId: res.body.data.ticketId });
    expect(ticket).toMatchObject({ channel: "EMAIL", category: "PAYMENT", priority: "HIGH", status: "ASSIGNED" });
    expect(String(ticket.customerId)).toBe(String(customer._id));
    expect(String(ticket.assignedAgentId)).toBe(String(payAgent._id));
    expect(String(ticket.orderId)).toBe(String(order._id));
    const created = await ActivityLog.findOne({ ticketId: ticket._id, action: "TICKET_CREATED" });
    expect(String(created.performedBy)).toBe(String(customer._id));
    expect(created.newValue.channel).toBe("EMAIL");
  });

  test("rejects unknown senders without creating anything", async () => {
    await setup();
    const res = await sendEmail({ from: "stranger@else.dev", subject: "Refund now", text: "Give me a refund" });
    expect(res.status).toBe(200);
    expect(res.body.data.action).toBe("REJECTED");
    expect(await Ticket.countDocuments()).toBe(0);
  });

  test("rejects deactivated customers", async () => {
    const { customer } = await setup();
    customer.isActive = false;
    await customer.save();
    const res = await sendEmail({ from: customer.email, subject: "Hello", text: "Anyone there?" });
    expect(res.body.data.action).toBe("REJECTED");
  });

  test("does not link another customer's order", async () => {
    const { customer, other } = await setup();
    const theirs = await createOrder(other);
    const res = await sendEmail({ from: customer.email, subject: `Where is ${theirs.orderNumber}?`, text: "Not delivered yet" });
    const ticket = await Ticket.findOne({ ticketId: res.body.data.ticketId });
    expect(ticket.orderId).toBeNull();
    expect(res.body.data.orderNumber).toBeUndefined();
  });

  test("a reply with [TKT-xxxx] in the subject becomes the customer's comment and resumes the ticket", async () => {
    const { customer } = await setup();
    const first = await sendEmail({ from: customer.email, subject: "Card charged twice", text: "I was charged twice for one order." });
    const ticketId = first.body.data.ticketId;
    await Ticket.updateOne({ ticketId }, { $set: { status: "WAITING_FOR_CUSTOMER" } });

    const reply = await sendEmail({
      from: customer.email,
      subject: `Re: [${ticketId}] Card charged twice`,
      text: "Here is the second transaction id: 7781.\n\nOn Tue, Support wrote:\n> Please share the transaction id",
    });
    expect(reply.body.data).toEqual({ action: "COMMENT_ADDED", ticketId });
    expect(await Ticket.countDocuments()).toBe(1);

    const ticket = await Ticket.findOne({ ticketId });
    expect(ticket.status).toBe("IN_PROGRESS");
    const comment = await Comment.findOne({ ticketId: ticket._id });
    expect(comment.message).toBe("Here is the second transaction id: 7781.");
    expect(comment.visibility).toBe("PUBLIC");
    const log = await ActivityLog.findOne({ ticketId: ticket._id, action: "COMMENT_ADDED" });
    expect(log.newValue.channel).toBe("EMAIL");
  });

  test("a reference to someone else's ticket opens a new ticket instead", async () => {
    const { customer, other } = await setup();
    const theirs = await sendEmail({ from: other.email, subject: "App crash", text: "The app crashes on login" });
    const res = await sendEmail({ from: customer.email, subject: `Re: [${theirs.body.data.ticketId}] App crash`, text: "Me too" });
    expect(res.body.data.action).toBe("TICKET_CREATED");
    expect(res.body.data.ticketId).not.toBe(theirs.body.data.ticketId);
    expect(await Comment.countDocuments()).toBe(0);
  });
});

describe("orders", () => {
  test("customers list only their own orders; agents can't list orders", async () => {
    const { customer, other, payAgent, admin } = await setup();
    await createOrder(customer);
    await createOrder(other);
    const mine = await api().get("/api/v1/orders").set(auth(customer));
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(1);
    const forCustomer = await api().get(`/api/v1/orders?customerId=${other._id}`).set(auth(admin));
    expect(forCustomer.body.data).toHaveLength(1);
    expect((await api().get("/api/v1/orders").set(auth(payAgent))).status).toBe(403);
  });

  test("web tickets can link the customer's own order, never someone else's", async () => {
    const { customer, other } = await setup();
    const own = await createOrder(customer);
    const theirs = await createOrder(other);
    const body = { title: "Wrong size delivered", description: "I received size M instead of L" };

    const bad = await api().post("/api/v1/tickets").set(auth(customer)).send({ ...body, orderId: String(theirs._id) });
    expect(bad.status).toBe(400);
    expect(bad.body.errors[0].field).toBe("orderId");

    const ok = await api().post("/api/v1/tickets").set(auth(customer)).send({ ...body, orderId: String(own._id) });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ channel: "WEB", orderId: String(own._id) });
  });

  test("ticket detail includes the order for the customer and the assigned agent", async () => {
    const { customer, payAgent } = await setup();
    const order = await createOrder(customer, { paymentStatus: "FAILED", paymentReference: "UPI-777" });
    const created = await api()
      .post("/api/v1/tickets")
      .set(auth(customer))
      .send({ title: "Payment failed", description: "Amount debited but payment failed", orderId: String(order._id) });
    const id = created.body.data.ticketId;

    for (const viewer of [customer, payAgent]) {
      const res = await api().get(`/api/v1/tickets/${id}`).set(auth(viewer));
      expect(res.status).toBe(200);
      expect(res.body.data.orderId).toMatchObject({ orderNumber: order.orderNumber, paymentStatus: "FAILED", paymentReference: "UPI-777" });
      expect(res.body.data.orderId.customerId).toBeUndefined();
    }
  });
});

describe("POST /inbound/order-events and proactive outreach", () => {
  test("a delay opens a SYSTEM ticket for the customer, once", async () => {
    const { customer, deliveryAgent } = await setup();
    const order = await createOrder(customer, { deliveryStatus: "SHIPPED", expectedDeliveryAt: new Date() });

    const res = await sendOrderEvent({ orderNumber: order.orderNumber, deliveryStatus: "DELAYED", location: "Pune hub", note: "Weather delay" });
    expect(res.status).toBe(200);
    expect(res.body.data.order.deliveryStatus).toBe("DELAYED");
    expect(res.body.data.order.trackingEvents.at(-1)).toMatchObject({ status: "DELAYED", location: "Pune hub" });
    expect(res.body.data.outreach).toMatchObject({ action: "TICKET_CREATED", rule: "outreach.delivery_delayed" });

    const ticket = await Ticket.findOne({ ticketId: res.body.data.outreach.ticketId });
    expect(ticket).toMatchObject({ channel: "SYSTEM", category: "DELIVERY", priority: "MEDIUM", status: "ASSIGNED" });
    expect(String(ticket.assignedAgentId)).toBe(String(deliveryAgent._id));
    expect(ticket.description).toContain("Weather delay");
    const created = await ActivityLog.findOne({ ticketId: ticket._id, action: "TICKET_CREATED" });
    expect(created.performedBy).toBeNull();

    // The customer sees it in their own list.
    const list = await api().get("/api/v1/tickets").set(auth(customer));
    expect(list.body.data.items.map((t) => t.ticketId)).toContain(ticket.ticketId);

    // Same state again: not a change, nothing new.
    const again = await sendOrderEvent({ orderNumber: order.orderNumber, deliveryStatus: "DELAYED" });
    expect(again.body.data.outreach).toBeNull();
    expect(await Ticket.countDocuments()).toBe(1);
  });

  test("no second ticket while the order already has an open one", async () => {
    const { customer } = await setup();
    const order = await createOrder(customer, { deliveryStatus: "OUT_FOR_DELIVERY" });
    const existing = await api()
      .post("/api/v1/tickets")
      .set(auth(customer))
      .send({ title: "Where is my parcel", description: "Not delivered yet", orderId: String(order._id) });

    const res = await sendOrderEvent({ orderNumber: order.orderNumber, deliveryStatus: "DELIVERY_FAILED" });
    expect(res.body.data.outreach).toMatchObject({ action: "SKIPPED", ticketId: existing.body.data.ticketId });
    expect(await Ticket.countDocuments()).toBe(1);
  });

  test("a failed payment opens a HIGH payment ticket routed to the payments agent", async () => {
    const { customer, payAgent } = await setup();
    const order = await createOrder(customer, { paymentStatus: "PENDING", paymentReference: "UPI-5550001", deliveryStatus: "PROCESSING" });
    const res = await sendOrderEvent({ orderNumber: order.orderNumber, paymentStatus: "FAILED" });
    const ticket = await Ticket.findOne({ ticketId: res.body.data.outreach.ticketId });
    expect(ticket).toMatchObject({ channel: "SYSTEM", category: "PAYMENT", priority: "HIGH" });
    expect(String(ticket.assignedAgentId)).toBe(String(payAgent._id));
    expect(ticket.description).toContain("UPI-5550001");
  });

  test("normal progress (e.g. DELIVERED) opens nothing; unknown orders are 404", async () => {
    const { customer } = await setup();
    const order = await createOrder(customer);
    const res = await sendOrderEvent({ orderNumber: order.orderNumber, deliveryStatus: "DELIVERED" });
    expect(res.body.data.outreach).toBeNull();
    expect((await sendOrderEvent({ orderNumber: "ORD-1", deliveryStatus: "DELAYED" })).status).toBe(404);
    expect((await sendOrderEvent({ orderNumber: order.orderNumber })).status).toBe(400);
  });
});

describe("channel in lists and analytics", () => {
  test("filter tickets by channel and count them per channel", async () => {
    const { customer, admin } = await setup();
    await api().post("/api/v1/tickets").set(auth(customer)).send({ title: "App bug", description: "Button does nothing" });
    await sendEmail({ from: customer.email, subject: "Refund question", text: "When will my refund arrive?" });

    const email = await api().get("/api/v1/tickets?channel=EMAIL").set(auth(admin));
    expect(email.body.data.items).toHaveLength(1);
    expect(email.body.data.items[0].channel).toBe("EMAIL");
    expect((await api().get("/api/v1/tickets?channel=FAX").set(auth(admin))).status).toBe(400);

    const counts = await api().get("/api/v1/analytics/tickets-by-channel").set(auth(admin));
    expect(counts.body.data).toEqual([
      { channel: "WEB", count: 1 },
      { channel: "EMAIL", count: 1 },
      { channel: "SYSTEM", count: 0 },
    ]);
  });
});
