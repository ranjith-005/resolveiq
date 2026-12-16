// SPEC 12.4 SLA testing
import { calculateDeadlines, getSlaState } from "../services/sla.service.js";
import { getOverview } from "../services/analytics.service.js";
import { Ticket } from "../models/index.js";
import { api, auth, startDb, clearDb, stopDb, createCustomer, createAgent, createAdmin, MIN } from "./helpers.js";

beforeAll(startDb);
afterEach(clearDb);
afterAll(stopDb);

const minutes = (from, to) => (new Date(to) - new Date(from)) / MIN;

test("deadlines are calculated from the default targets", async () => {
  const from = new Date("2026-12-01T10:00:00Z");
  const expected = { CRITICAL: [15, 240], HIGH: [60, 1440], MEDIUM: [240, 4320], LOW: [1440, 10080] };
  for (const [priority, [fr, res]] of Object.entries(expected)) {
    const d = await calculateDeadlines(priority, from);
    expect(minutes(from, d.firstResponseDeadline)).toBe(fr);
    expect(minutes(from, d.resolutionDeadline)).toBe(res);
  }
});

test("a created ticket stores deadlines for its priority", async () => {
  const customer = await createCustomer();
  await createAgent();
  const res = await api()
    .post("/api/v1/tickets")
    .set(auth(customer))
    .send({ title: "Payment failed", description: "My payment was deducted, but my order was not confirmed" });
  expect(res.body.data.priority).toBe("HIGH");
  expect(minutes(res.body.data.createdAt, res.body.data.firstResponseDeadline)).toBe(60);
  expect(minutes(res.body.data.createdAt, res.body.data.resolutionDeadline)).toBe(1440);
});

test("first public staff reply records the first response; internal notes and later replies do not", async () => {
  const customer = await createCustomer();
  const agent = await createAgent();
  const created = await api()
    .post("/api/v1/tickets")
    .set(auth(customer))
    .send({ title: "Refund", description: "I have not received my refund" });
  const id = created.body.data.ticketId;

  await api().post(`/api/v1/tickets/${id}/comments`).set(auth(agent)).send({ message: "note", visibility: "INTERNAL" });
  expect((await Ticket.findOne({ ticketId: id })).firstResponseAt).toBeNull();

  await api().post(`/api/v1/tickets/${id}/comments`).set(auth(agent)).send({ message: "Hello, checking now" });
  const first = (await Ticket.findOne({ ticketId: id })).firstResponseAt;
  expect(first).toBeInstanceOf(Date);

  await api().post(`/api/v1/tickets/${id}/comments`).set(auth(agent)).send({ message: "Update" });
  expect((await Ticket.findOne({ ticketId: id })).firstResponseAt.getTime()).toBe(first.getTime());
});

test("SLA breach detection", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const base = { status: "IN_PROGRESS", firstResponseAt: null };
  const past = new Date("2026-12-01T11:00:00Z");
  const future = new Date("2026-12-01T13:00:00Z");
  expect(getSlaState({ ...base, firstResponseDeadline: past, resolutionDeadline: future }, now)).toEqual({
    isFirstResponseOverdue: true,
    isResolutionOverdue: false,
  });
  // Responded: first response no longer overdue even though its deadline passed
  expect(getSlaState({ ...base, firstResponseAt: past, firstResponseDeadline: past, resolutionDeadline: past }, now)).toEqual({
    isFirstResponseOverdue: false,
    isResolutionOverdue: true,
  });
});

test("resolved tickets are excluded from active overdue counts", async () => {
  const customer = await createCustomer();
  const longAgo = new Date(Date.now() - 10 * 24 * 60 * MIN);
  const base = {
    title: "t", description: "d", category: "GENERAL", priority: "LOW", customerId: customer._id,
    createdAt: longAgo, firstResponseDeadline: longAgo, resolutionDeadline: longAgo,
  };
  await Ticket.create([
    { ...base, status: "IN_PROGRESS" },
    { ...base, status: "RESOLVED", resolvedAt: new Date() },
    { ...base, status: "CLOSED", resolvedAt: new Date() },
  ]);
  const overview = await getOverview({ role: "ADMIN" });
  expect(overview.overdue).toBe(1);
  const tickets = await Ticket.find().lean();
  const overdueFlags = tickets.map((t) => getSlaState(t).isResolutionOverdue).sort();
  expect(overdueFlags).toEqual([false, false, true]);
});

describe("priority change policy", () => {
  async function createTicket() {
    const customer = await createCustomer();
    const agent = await createAgent();
    const admin = await createAdmin();
    const res = await api()
      .post("/api/v1/tickets")
      .set(auth(customer))
      .send({ title: "Refund", description: "I have not received my refund" });
    return { agent, admin, ticket: res.body.data };
  }

  test("before the first response, deadlines are recalculated from createdAt", async () => {
    const { admin, ticket } = await createTicket();
    const res = await api().patch(`/api/v1/tickets/${ticket.ticketId}`).set(auth(admin)).send({ priority: "CRITICAL" });
    expect(res.status).toBe(200);
    expect(minutes(res.body.data.createdAt, res.body.data.firstResponseDeadline)).toBe(15);
    expect(minutes(res.body.data.createdAt, res.body.data.resolutionDeadline)).toBe(240);
  });

  test("after the first response, deadlines are kept", async () => {
    const { agent, admin, ticket } = await createTicket();
    await api().post(`/api/v1/tickets/${ticket.ticketId}/comments`).set(auth(agent)).send({ message: "On it" });
    const res = await api().patch(`/api/v1/tickets/${ticket.ticketId}`).set(auth(admin)).send({ priority: "CRITICAL" });
    expect(res.status).toBe(200);
    expect(res.body.data.priority).toBe("CRITICAL");
    expect(res.body.data.firstResponseDeadline).toBe(ticket.firstResponseDeadline);
    expect(res.body.data.resolutionDeadline).toBe(ticket.resolutionDeadline);
  });
});
