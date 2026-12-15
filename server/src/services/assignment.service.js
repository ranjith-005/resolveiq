import { User, Ticket } from "../models/index.js";
import { ROLES, STATUSES, AVAILABILITY } from "../utils/constants.js";

// Scoring (SPEC 9.3: score = expertise match score - workload penalty).
//   EXPERTISE_MATCH   every eligible agent supports the category, so every candidate gets this.
//   SPECIALIST_BONUS  agents covering at most SPECIALIST_MAX_CATEGORIES categories are treated as
//                     specialists and get a small bonus.
//   WORKLOAD_PENALTY  per active ticket. Deliberately larger than SPECIALIST_BONUS, so one extra
//                     open ticket outweighs being a specialist: balancing load wins.
export const EXPERTISE_MATCH = 10;
export const SPECIALIST_BONUS = 2;
export const SPECIALIST_MAX_CATEGORIES = 2;
export const WORKLOAD_PENALTY = 3;

export const ACTIVE_STATUSES = Object.freeze([
  STATUSES.ASSIGNED,
  STATUSES.IN_PROGRESS,
  STATUSES.WAITING_FOR_CUSTOMER,
]);

// Active ticket count per agent id (string), for the given agents. One aggregate query.
export async function getWorkloads(agentIds) {
  if (agentIds.length === 0) return new Map();
  const rows = await Ticket.aggregate([
    { $match: { assignedAgentId: { $in: agentIds }, status: { $in: ACTIVE_STATUSES } } },
    { $group: { _id: "$assignedAgentId", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

// Total order: higher score, then lower workload, then older account, then _id ascending.
// The same data therefore always produces the same ranking.
function compareCandidates(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (a.workload !== b.workload) return a.workload - b.workload;
  const ta = new Date(a.createdAt).getTime();
  const tb = new Date(b.createdAt).getTime();
  if (ta !== tb) return ta - tb;
  return String(a.agentId) < String(b.agentId) ? -1 : String(a.agentId) > String(b.agentId) ? 1 : 0;
}

export async function recommendAgent(category) {
  // Eligible: active AVAILABLE agents that support the category.
  const agents = await User.find({
    role: ROLES.AGENT,
    isActive: true,
    availabilityStatus: AVAILABILITY.AVAILABLE,
    supportedCategories: category,
  })
    .select("name email supportedCategories createdAt")
    .lean();

  if (agents.length === 0) {
    return { agent: null, score: null, workload: null, reason: `No available agent supports ${category}`, candidates: [] };
  }

  const workloads = await getWorkloads(agents.map((a) => a._id));
  const candidates = agents
    .map((a) => {
      const workload = workloads.get(String(a._id)) ?? 0;
      const specialist = a.supportedCategories.length <= SPECIALIST_MAX_CATEGORIES;
      const score = EXPERTISE_MATCH + (specialist ? SPECIALIST_BONUS : 0) - WORKLOAD_PENALTY * workload;
      return { agentId: a._id, name: a.name, email: a.email, score, workload, specialist, createdAt: a.createdAt };
    })
    .sort(compareCandidates);

  const best = candidates[0];
  const reason =
    `Supports ${category}${best.specialist ? " (specialist)" : ""} with ${best.workload} active ticket(s); ` +
    `highest score ${best.score} of ${candidates.length} eligible agent(s)`;

  return {
    agent: { _id: best.agentId, name: best.name, email: best.email },
    score: best.score,
    workload: best.workload,
    reason,
    candidates: candidates.map(({ createdAt, email, ...c }) => c),
  };
}
