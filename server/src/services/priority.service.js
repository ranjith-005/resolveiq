import { PRIORITY_RULES, DEFAULT_PRIORITY, PRIORITY_RANK } from "../intelligence/rules.js";
import { normalize, firstMatch } from "../intelligence/text.js";
import { PRIORITIES } from "../utils/constants.js";

// Recommends a priority from the ticket text and its (final) category.
// Callers pass the title and description together as `description`.
// Returns { priority, reason, matchedConditions: [{ id, priority, reason, keywords }] }.
export function recommendPriority({ description = "", category }, rules = PRIORITY_RULES) {
  const text = normalize(description);

  const matchedConditions = [];
  for (const rule of rules) {
    if (rule.categories && !rule.categories.includes(category)) continue;
    const keywords = rule.all.map((group) => firstMatch(text, group));
    if (keywords.some((k) => k === undefined)) continue;
    matchedConditions.push({ id: rule.id, priority: rule.priority, reason: rule.reason, keywords });
  }

  if (matchedConditions.length === 0) {
    const priority = DEFAULT_PRIORITY[category] ?? PRIORITIES.MEDIUM;
    return { priority, reason: `Default priority for ${category ?? "unknown category"}`, matchedConditions };
  }

  // Highest priority wins; its reason comes from the first rule (in file order) at that level.
  const winner = matchedConditions.reduce((best, c) =>
    PRIORITY_RANK[c.priority] > PRIORITY_RANK[best.priority] ? c : best
  );
  return { priority: winner.priority, reason: winner.reason, matchedConditions };
}
