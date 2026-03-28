export const normalizeLabelArray = (value) => {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => String(item).trim())
    .filter(Boolean);
};

export const normalizeCuisineArray = normalizeLabelArray;
export const normalizeTagArray = normalizeLabelArray;

/**
 * Normalizes a single Ollama-generated tag/label:
 * replaces underscores with spaces and title-cases each word.
 * e.g. "local_favourite" → "Local Favourite"
 */
export const normalizeOllamaLabel = (str) => {
  if (!str || typeof str !== 'string') return str;
  return str
    .replace(/_/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

/**
 * Normalizes prose text from Ollama (descriptions, tips, vibe):
 * strips underscores used as emphasis markers and cleans up spacing.
 * e.g. "_great_ place" → "great place"
 */
export const normalizeOllamaText = (str) => {
  if (!str || typeof str !== 'string') return str;
  return str
    .replace(/_/g, ' ')          // replace underscores with spaces
    .replace(/\s{2,}/g, ' ')     // collapse multiple spaces
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
};

/**
 * Normalizes a full Ollama insights object in-place, returning a new object.
 * Handles dynamic_tags, pro_tips, short_description, and crowd_vibe_guess.
 */
export const normalizeOllamaInsights = (insights) => {
  if (!insights || typeof insights !== 'object') return insights;

  const result = { ...insights };

  if (Array.isArray(result.dynamic_tags)) {
    result.dynamic_tags = result.dynamic_tags.map(normalizeOllamaLabel);
  }

  if (Array.isArray(result.pro_tips)) {
    result.pro_tips = result.pro_tips.map(normalizeOllamaText);
  }

  if (result.short_description) {
    result.short_description = normalizeOllamaText(result.short_description);
  }

  if (result.crowd_vibe_guess) {
    result.crowd_vibe_guess = normalizeOllamaText(result.crowd_vibe_guess);
  }

  return result;
};
