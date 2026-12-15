// Text helpers shared by the rule-based classifier and the priority service.

// lowercase -> drop apostrophes ("can't" -> "cant") -> every other non-alphanumeric run becomes a
// space -> collapse whitespace.
export function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Whole-word / whole-phrase match on already-normalized text. Keywords are normalized the same
// way, so rules may be written naturally ("can't log in", "e-mail").
export function containsKeyword(normalizedText, keyword) {
  const k = normalize(keyword);
  if (!k) return false;
  return ` ${normalizedText} `.includes(` ${k} `);
}

// First keyword of the list found in the text, or undefined.
export function firstMatch(normalizedText, keywords) {
  return keywords.find((k) => containsKeyword(normalizedText, k));
}
