// SPEC 12.2 Ticket testing
import { Ticket } from "../models/index.js";
import { api, auth, startDb, clearDb, stopDb, createCustomer, createAgent, createAdmin } from "./helpers.js";

beforeAll(startDb);
afterEach(clearDb);
afterAll(stopDb);

const complaint = { title: "Payment failed", description: "My payment was deducted, but my order was not confirmed" };

async function setup() {
  const customer = await createCustomer();
  const other = await createCustomer({ name: "Chen", email: "chen@test.dev" });
  const agent = await createAgent();
  const admin = await createAdmin();
  return { customer, other, agent, admin };
}

test("successful ticket creation: 201, TKT id, classified, prioritised, assigned", async () => {
  const { customer, agent } = await setup();
  const res = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint);
  expect(res.status).toBe(201);
  expect(res.body.data).toMatchObject({ category: "PAYMENT", priority: "HIGH", status: "ASSIGNED" });
  expect(res.body.data.ticketId).toMatch(/^TKT-\d{4,}$/);
  expect(String(res.body.data.assignedAgentId)).toBe(String(agent._id));
  // Staff-only triage fields are hidden from the customer
  expect(res.body.data.suggestedCategory).toBeUndefined();
});

test("empty ticket title returns 400", async () => {
  const { customer } = await setup();
  const res = await api().post("/api/v1/tickets").set(auth(customer)).send({ ...complaint, title: "   " });
  expect(res.status).toBe(400);
  expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "title" })]));
});

test("invalid priority returns 400", async () => {
  const { admin, customer } = await setup();
  const res = await api()
    .post("/api/v1/tickets")
    .set(auth(admin))
    .send({ ...complaint, customerId: String(customer._id), priority: "URGENT" });
  expect(res.status).toBe(400);
  expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "priority" })]));
});

test("customer accessing another customer's ticket gets 404", async () => {
  const { customer, other } = await setup();
  const created = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint);
  const id = created.body.data.ticketId;
  expect((await api().get(`/api/v1/tickets/${id}`).set(auth(other))).status).toBe(404);
  expect((await api().get(`/api/v1/tickets/${id}/comments`).set(auth(other))).status).toBe(404);
  const list = await api().get("/api/v1/tickets").set(auth(other));
  expect(list.body.data.total).toBe(0);
});

test("agent updating a ticket not assigned to them gets 404", async () => {
  const { customer } = await setup();
  const otherAgent = await createAgent({ name: "Tom Tech", email: "tom@test.dev", supportedCategories: ["TECHNICAL"] });
  const created = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint); // goes to the PAYMENT agent
  const res = await api()
    .patch(`/api/v1/tickets/${created.body.data.ticketId}`)
    .set(auth(otherAgent))
    .send({ status: "IN_PROGRESS" });
  expect(res.status).toBe(404);
});

test("unauthorised ticket deletion is refused", async () => {
  const { customer, other, agent } = await setup();
  const created = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint);
  const id = created.body.data.ticketId;
  expect((await api().delete(`/api/v1/tickets/${id}`).set(auth(agent))).status).toBe(403); // agents never delete
  expect((await api().delete(`/api/v1/tickets/${id}`).set(auth(other))).status).toBe(404); // not theirs
  expect((await api().delete(`/api/v1/tickets/${id}`).set(auth(customer))).status).toBe(400); // already assigned
  expect(await Ticket.countDocuments()).toBe(1);
});

test("invalid status transition returns 400 with the allowed statuses", async () => {
  const { customer, agent } = await setup();
  const created = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint); // ASSIGNED
  const res = await api()
    .patch(`/api/v1/tickets/${created.body.data.ticketId}`)
    .set(auth(agent))
    .send({ status: "RESOLVED" }); // ASSIGNED -> RESOLVED skips IN_PROGRESS
  expect(res.status).toBe(400);
  expect(res.body.errors[0].message).toContain("IN_PROGRESS");
});

test("customer cannot change priority (400)", async () => {
  const { customer } = await setup();
  const created = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint);
  const res = await api().patch(`/api/v1/tickets/${created.body.data.ticketId}`).set(auth(customer)).send({ priority: "CRITICAL" });
  expect(res.status).toBe(400);
});

test("customers never receive internal notes", async () => {
  const { customer, agent } = await setup();
  const created = await api().post("/api/v1/tickets").set(auth(customer)).send(complaint);
  const id = created.body.data.ticketId;
  await api().post(`/api/v1/tickets/${id}/comments`).set(auth(agent)).send({ message: "Checking with the bank", visibility: "INTERNAL" });
  await api().post(`/api/v1/tickets/${id}/comments`).set(auth(agent)).send({ message: "We are looking into it" });
  const asCustomer = await api().get(`/api/v1/tickets/${id}/comments`).set(auth(customer));
  const asAgent = await api().get(`/api/v1/tickets/${id}/comments`).set(auth(agent));
  expect(asCustomer.body.data.map((c) => c.message)).toEqual(["We are looking into it"]);
  expect(asAgent.body.data).toHaveLength(2);
});
