// SPEC 12.5 Integration: registration -> login -> create ticket -> classification -> priority ->
// assignment -> agent response -> resolution -> analytics update.
import { api, startDb, stopDb, createAgent, createAdmin } from "./helpers.js";

beforeAll(startDb);
afterAll(stopDb);

test("full support workflow", async () => {
  await createAgent({ name: "Tom Tech", email: "tom@test.dev", password: "Agent@1234", supportedCategories: ["TECHNICAL"] });
  await createAdmin();
  const bearer = (token) => ({ Authorization: `Bearer ${token}` });
  const login = async (email, password) =>
    (await api().post("/api/v1/auth/login").send({ email, password })).body.data.token;

  // 1. Customer registers and logs in
  const reg = await api().post("/api/v1/auth/register").send({ name: "Rita", email: "rita@test.dev", password: "Rita12345" });
  expect(reg.status).toBe(201);
  const customer = await login("rita@test.dev", "Rita12345");
  const agent = await login("tom@test.dev", "Agent@1234");
  const admin = await login("admin@test.dev", "Admin@1234");

  const before = await api().get("/api/v1/analytics/overview").set(bearer(admin));
  expect(before.body.data.total).toBe(0);

  // 2. Preview, then create: classified, prioritised and auto-assigned
  const preview = await api()
    .post("/api/v1/tickets/classify-preview")
    .set(bearer(customer))
    .send({ title: "App keeps crashing", description: "The app crashes whenever I open my orders page" });
  expect(preview.body.data.suggestedCategory).toBe("TECHNICAL");

  const created = await api()
    .post("/api/v1/tickets")
    .set(bearer(customer))
    .send({ title: "App keeps crashing", description: "The app crashes whenever I open my orders page" });
  expect(created.status).toBe(201);
  const t = created.body.data;
  expect(t).toMatchObject({ category: "TECHNICAL", status: "ASSIGNED" });
  expect(t.priority).toEqual(expect.any(String));

  // 3. Agent sees it, starts work and replies (first response)
  const mine = await api().get("/api/v1/agents/me/tickets").set(bearer(agent));
  expect(mine.body.data.items.map((x) => x.ticketId)).toContain(t.ticketId);
  expect((await api().patch(`/api/v1/tickets/${t.ticketId}`).set(bearer(agent)).send({ status: "IN_PROGRESS" })).status).toBe(200);
  await api().post(`/api/v1/tickets/${t.ticketId}/comments`).set(bearer(agent)).send({ message: "Fixed in the latest release" });

  // 4. Agent resolves, customer confirms by closing
  const resolved = await api().patch(`/api/v1/tickets/${t.ticketId}`).set(bearer(agent)).send({ status: "RESOLVED" });
  expect(resolved.body.data.resolvedAt).toEqual(expect.any(String));
  expect((await api().patch(`/api/v1/tickets/${t.ticketId}`).set(bearer(customer)).send({ status: "CLOSED" })).status).toBe(200);

  // 5. History and analytics reflect the whole flow
  const activity = await api().get(`/api/v1/tickets/${t.ticketId}/activity`).set(bearer(admin));
  const actions = activity.body.data.map((a) => a.action);
  expect(actions).toEqual(expect.arrayContaining(["TICKET_CREATED", "TICKET_ASSIGNED", "COMMENT_ADDED", "STATUS_CHANGED"]));

  const after = await api().get("/api/v1/analytics/overview").set(bearer(admin));
  expect(after.body.data).toMatchObject({ total: 1, closed: 1, overdue: 0 });
  expect(after.body.data.avgFirstResponseMinutes).toEqual(expect.any(Number));
  expect(after.body.data.avgResolutionMinutes).toEqual(expect.any(Number));

  const sla = await api().get("/api/v1/analytics/sla-performance").set(bearer(admin));
  expect(sla.body.data.overall.firstResponse).toMatchObject({ met: 1, breached: 0 });
  expect(sla.body.data.overall.resolution).toMatchObject({ met: 1, breached: 0 });

  const perf = await api().get("/api/v1/analytics/agent-performance").set(bearer(agent));
  expect(perf.body.data).toHaveLength(1);
  expect(perf.body.data[0]).toMatchObject({ resolved: 1, active: 0 });
});
