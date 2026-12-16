import { SLAConfiguration } from "../models/index.js";
import { PRIORITIES, values } from "../utils/constants.js";
import { DEFAULT_SLA_MINUTES } from "./sla.service.js";

// Every priority, from the database when configured, otherwise the built-in defaults
// (source: "default"), so the admin page always shows four rows.
export async function listSlaConfigurations() {
  const rows = await SLAConfiguration.find({ isActive: true }).lean();
  const byPriority = new Map(rows.map((r) => [r.priority, r]));
  return values(PRIORITIES).map((priority) => {
    const row = byPriority.get(priority);
    if (row) {
      return {
        priority,
        firstResponseMinutes: row.firstResponseMinutes,
        resolutionMinutes: row.resolutionMinutes,
        source: "database",
        updatedAt: row.updatedAt ?? null,
      };
    }
    return { priority, ...DEFAULT_SLA_MINUTES[priority], source: "default", updatedAt: null };
  });
}

// New targets apply to tickets created (or re-prioritised before their first response) from now
// on. Existing deadlines are not rewritten: they were the commitment made when the ticket came in.
export async function updateSlaConfiguration(priority, { firstResponseMinutes, resolutionMinutes }) {
  const row = await SLAConfiguration.findOneAndUpdate(
    { priority },
    { $set: { firstResponseMinutes, resolutionMinutes, isActive: true } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  return {
    priority: row.priority,
    firstResponseMinutes: row.firstResponseMinutes,
    resolutionMinutes: row.resolutionMinutes,
    source: "database",
    updatedAt: row.updatedAt ?? null,
  };
}
