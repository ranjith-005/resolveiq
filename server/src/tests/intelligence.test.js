// SPEC 12.3 Intelligent processing testing
import { classifyTicket } from "../services/classification.service.js";
import { recommendPriority } from "../services/priority.service.js";
import { recommendAgent } from "../services/assignment.service.js";
import { Ticket } from "../models/index.js";
import { api, auth, startDb, clearDb, stopDb, createCustomer, createAgent } from "./helpers.js";

beforeAll(startDb);
afterEach(clearDb);
afterAll(stopDb);

const analyze = async (title, description) => {
  const c = await classifyTicket({ title, description });
  const p = recommendPriority({ description: `${title}\n${description}`, category: c.category });
  return { ...c, priority: p.priority, reason: p.reason };
};

describe("Classification", () => {
  test("payment-related complaint -> PAYMENT, HIGH (spec example)", async () => {
    const r = await analyze("Order problem", "My payment was deducted, but my order was not confirmed");
    expect(r.category).toBe("PAYMENT");
    expect(r.priority).toBe("HIGH");
    expect(r.matchedRules.length).toBeGreaterThan(0);
    expect(r.reason).toEqual(expect.any(String));
  });

  test("technical issue -> TECHNICAL", async () => {
    const r = await analyze("App crash", "The app crashes every time I open the cart page");
    expect(r.category).toBe("TECHNICAL");
  });

  test("unknown complaint -> GENERAL with low confidence", async () => {
    const r = await analyze("Hello", "qwerty asdf zxcv");
    expect(r.category).toBe("GENERAL");
    expect(r.lowConfidence).toBe(true);
  });

  test("service completely unavailable -> CRITICAL", async () => {
    const r = await analyze("Website down", "Your website is completely down, nothing loads for anyone");
    expect(r.priority).toBe("CRITICAL");
  });

  test("general information request -> LOW", async () => {
    const r = await analyze("Question", "What are your working hours?");
    expect(r.priority).toBe("LOW");
  });

  test("classification is deterministic", async () => {
    const a = await analyze("Refund", "I returned the item and have not received my refund");
    const b = await analyze("Refund", "I returned the item and have not received my refund");
    expect(a).toEqual(b);
  });
});

describe("Agent assignment", () => {
  test("recommends the agent whose expertise matches the category", async () => {
    await createAgent({ name: "Tom Tech", email: "tom@test.dev", supportedCategories: ["TECHNICAL"] });
    const paula = await createAgent(); // PAYMENT, REFUND
    const rec = await recommendAgent("PAYMENT");
    expect(String(rec.agent._id)).toBe(String(paula._id));
  });

  test("recommends the less loaded agent when expertise is equal", async () => {
    const customer = await createCustomer();
    const busy = await createAgent({ name: "Busy Bee", email: "bee@test.dev" });
    const free = await createAgent({ name: "Free Fay", email: "fay@test.dev" });
    const base = { title: "t", description: "d", category: "PAYMENT", priority: "LOW", customerId: customer._id };
    await Ticket.create([
      { ...base, assignedAgentId: busy._id, status: "IN_PROGRESS" },
      { ...base, assignedAgentId: busy._id, status: "ASSIGNED" },
    ]);
    const rec = await recommendAgent("PAYMENT");
    expect(String(rec.agent._id)).toBe(String(free._id));
    expect(rec.candidates.map((c) => c.workload)).toEqual([0, 2]);
  });

  test("resolved tickets do not count as workload", async () => {
    const customer = await createCustomer();
    const older = await createAgent({ name: "Older", email: "older@test.dev" });
    await createAgent({ name: "Newer", email: "newer@test.dev" });
    await Ticket.create({
      title: "t", description: "d", category: "PAYMENT", priority: "LOW", customerId: customer._id,
      assignedAgentId: older._id, status: "RESOLVED",
    });
    // Equal workload (0) -> tie broken by the older account
    expect(String((await recommendAgent("PAYMENT")).agent._id)).toBe(String(older._id));
  });

  test("no eligible agent: ticket stays OPEN, unassigned and flagged", async () => {
    const customer = await createCustomer();
    await createAgent({ availabilityStatus: "OFFLINE" });
    await createAgent({ name: "Inactive", email: "inactive@test.dev", isActive: false });
    expect((await recommendAgent("PAYMENT")).agent).toBeNull();

    const res = await api()
      .post("/api/v1/tickets")
      .set(auth(customer))
      .send({ title: "Charged twice", description: "I was charged twice for one order" });
    expect(res.status).toBe(201);
    const stored = await Ticket.findById(res.body.data._id).lean();
    expect(stored).toMatchObject({ status: "OPEN", assignedAgentId: null, needsAttention: true });
  });
});
