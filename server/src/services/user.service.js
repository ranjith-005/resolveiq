import { User, Ticket } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES, AVAILABILITY } from "../utils/constants.js";
import { ACTIVE_STATUSES, getWorkloads } from "./assignment.service.js";
import { getAgentWorkload } from "./analytics.service.js";
import { flagNeedsAttention } from "./ticketAssignment.service.js";

const forbidden = () => new ApiError(403, "You do not have permission to perform this action");
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------- Users (admin) ----------

export async function listUsers({ role, q, isActive, page = 1, limit = 20 }) {
  const filter = {};
  if (role) filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive;
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

// Deactivating blocks the user's next request (authenticate re-reads the user) and removes an
// agent from auto-assignment. The agent's active tickets stay assigned but are flagged so an admin
// reassigns them.
export async function setUserActive(admin, userId, isActive) {
  if (String(admin._id) === String(userId) && !isActive) {
    throw new ApiError(400, "You cannot deactivate your own account");
  }
  const user = await User.findByIdAndUpdate(userId, { $set: { isActive } }, { returnDocument: "after" });
  if (!user) throw new ApiError(404, "User not found");

  let flaggedTickets = 0;
  if (!isActive && user.role === ROLES.AGENT) {
    const tickets = await Ticket.find({ assignedAgentId: user._id, status: { $in: ACTIVE_STATUSES } });
    for (const ticket of tickets) {
      await flagNeedsAttention(ticket, admin, `Assigned agent ${user.name} was deactivated; reassign this ticket`);
    }
    flaggedTickets = tickets.length;
  }
  return { user, flaggedTickets };
}

// ---------- Agents ----------

async function findAgent(id) {
  const agent = await User.findOne({ _id: id, role: ROLES.AGENT });
  if (!agent) throw new ApiError(404, "Agent not found");
  return agent;
}

// Admin, or the agent looking at / changing their own record.
function requireAdminOrSelf(user, agentId) {
  if (user.role === ROLES.ADMIN) return;
  if (user.role === ROLES.AGENT && String(user._id) === String(agentId)) return;
  throw forbidden();
}

export async function listAgents({ category, availability, isActive }) {
  const filter = { role: ROLES.AGENT };
  if (category) filter.supportedCategories = category;
  if (availability) filter.availabilityStatus = availability;
  if (isActive !== undefined) filter.isActive = isActive;
  const agents = await User.find(filter).sort({ name: 1, _id: 1 });
  const workloads = await getWorkloads(agents.map((a) => a._id));
  return agents.map((a) => ({ ...a.toJSON(), activeWorkload: workloads.get(String(a._id)) ?? 0 }));
}

export async function createAgent({ name, email, password, supportedCategories, availabilityStatus }) {
  if (await User.exists({ email })) {
    throw new ApiError(409, "Email is already registered", [{ field: "email", message: "Email is already registered" }]);
  }
  return User.create({
    name,
    email,
    password,
    role: ROLES.AGENT,
    supportedCategories,
    availabilityStatus: availabilityStatus ?? AVAILABILITY.AVAILABLE,
  });
}

export async function updateAgent(id, { name, supportedCategories }) {
  const set = {};
  if (name !== undefined) set.name = name;
  if (supportedCategories !== undefined) set.supportedCategories = supportedCategories;
  if (Object.keys(set).length === 0) throw new ApiError(400, "No fields to update");
  const agent = await User.findOneAndUpdate({ _id: id, role: ROLES.AGENT }, { $set: set }, {
    returnDocument: "after",
    runValidators: true,
  });
  if (!agent) throw new ApiError(404, "Agent not found");
  return agent;
}

// OFFLINE/BUSY agents are skipped by auto-assignment; their current tickets stay assigned.
export async function setAvailability(user, id, availabilityStatus) {
  requireAdminOrSelf(user, id);
  const agent = await findAgent(id);
  agent.availabilityStatus = availabilityStatus;
  await agent.save();
  return agent;
}

export async function getWorkload(user, id) {
  requireAdminOrSelf(user, id);
  const agent = await findAgent(id);
  return {
    agent: { _id: agent._id, name: agent.name, availabilityStatus: agent.availabilityStatus, supportedCategories: agent.supportedCategories },
    ...(await getAgentWorkload(agent._id)),
  };
}

