import { CATEGORIES } from "../utils/constants.js";
import { CATEGORY_RULES, CLASSIFICATION } from "../intelligence/rules.js";
import { normalize, firstMatch } from "../intelligence/text.js";

/**
 * Classifier interface. Any implementation (rule-based today, ML/LLM later) must provide:
 *   name: string
 *   classify({ title, description }) => Promise<{
 *     category: string,        // one of CATEGORIES
 *     confidence: number,      // 0..1
 *     lowConfidence: boolean,  // true when the category is a GENERAL fallback
 *     matchedRules: { id, category, weight, keyword }[],
 *   }>
 * Callers only use classifyTicket(), so swapping the implementation never touches them.
 */

const round2 = (n) => Math.round(n * 100) / 100;

export function createRuleBasedClassifier(rules = CATEGORY_RULES, settings = CLASSIFICATION) {
  return {
    name: "rule-based",
    async classify({ title = "", description = "" }) {
      const text = normalize(`${title} ${description}`);

      const matchedRules = [];
      const scores = {};
      for (const rule of rules) {
        const keyword = firstMatch(text, rule.keywords);
        if (!keyword) continue;
        matchedRules.push({ id: rule.id, category: rule.category, weight: rule.weight, keyword });
        scores[rule.category] = (scores[rule.category] ?? 0) + rule.weight;
      }

      const total = Object.values(scores).reduce((a, b) => a + b, 0);
      // Highest score wins; on a tie the category whose first rule appears earlier in the rules file.
      let best = null;
      for (const rule of rules) {
        const score = scores[rule.category];
        if (score !== undefined && (best === null || score > scores[best])) best = rule.category;
      }

      // Confidence = share of all evidence pointing at the winner, scaled down when the winning
      // evidence is thin (a single weak keyword is not enough on its own).
      const top = best ? scores[best] : 0;
      const confidence = total === 0 ? 0 : round2((top / total) * Math.min(1, top / settings.saturation));

      if (!best || confidence < settings.threshold) {
        return { category: CATEGORIES.GENERAL, confidence, lowConfidence: true, matchedRules };
      }
      return { category: best, confidence, lowConfidence: false, matchedRules };
    },
  };
}

export const ruleBasedClassifier = createRuleBasedClassifier();

let activeClassifier = ruleBasedClassifier;

// Replace the classifier (e.g. with an ML/LLM implementation, or a stub in tests).
export function setClassifier(classifier) {
  if (!classifier || typeof classifier.classify !== "function") {
    throw new Error("A classifier must implement classify({ title, description })");
  }
  activeClassifier = classifier;
}

export function getClassifier() {
  return activeClassifier;
}

export function classifyTicket({ title, description }) {
  return activeClassifier.classify({ title, description });
}
