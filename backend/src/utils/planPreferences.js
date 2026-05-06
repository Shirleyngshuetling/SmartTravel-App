export const PLAN_PREFERENCE_KEYS = Object.freeze([
  "chill_cafe",
  "dining_nightlife",
  "art_history",
  "entertainment",
  "nature",
  "shopping",
  "accommodation",
  "attractions",
]);

const PLAN_PREFERENCE_KEY_SET = new Set(PLAN_PREFERENCE_KEYS);

export function normalizePreferenceKey(preferenceKey) {
  if (typeof preferenceKey !== "string") {
    return null;
  }

  const normalized = preferenceKey.trim().toLowerCase();
  if (!normalized) {
    return null;
  }

  if (PLAN_PREFERENCE_KEY_SET.has(normalized)) {
    return normalized;
  }

  return null;
}

export function normalizeSelectedPreferences(selectedPreferences) {
  if (!Array.isArray(selectedPreferences)) {
    return [];
  }

  const normalized = [];
  const seen = new Set();

  for (const preference of selectedPreferences) {
    const normalizedKey = normalizePreferenceKey(preference);
    if (normalizedKey && !seen.has(normalizedKey)) {
      seen.add(normalizedKey);
      normalized.push(normalizedKey);
    }
  }

  return normalized;
}

export const PLAN_PREFERENCE_TO_INSIGHT_TAG = Object.freeze({
  chill_cafe: "chill_cafe",
  dining_nightlife: "nightlife",
  art_history: "culture",
  entertainment: "entertainment",
  nature: "nature",
  shopping: "shopping",
  attractions: "attractions",
});

export const INSIGHT_TAG_PRIORITY = Object.freeze([
  "chill_cafe",
  "culture",
  "entertainment",
  "nature",
  "nightlife",
  "shopping",
  "attractions",
]);

export function selectedPreferencesToInsightTags(selectedPreferences) {
  return normalizeSelectedPreferences(selectedPreferences)
    .map((preferenceKey) => PLAN_PREFERENCE_TO_INSIGHT_TAG[preferenceKey])
    .filter(Boolean);
}