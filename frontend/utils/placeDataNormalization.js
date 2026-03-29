const flattenToStringArray = (value) => {
  if (typeof value === 'string' || typeof value === 'number') {
    return [String(value)];
  }

  if (Array.isArray(value)) {
    return value.flatMap(flattenToStringArray);
  }

  if (value && typeof value === 'object') {
    return Object.values(value).flatMap(flattenToStringArray);
  }

  return [];
};

export const normalizeLabelArray = (value) => {
  if (!Array.isArray(value)) return [];

  return value
    .flatMap(flattenToStringArray)
    .map((item) => item.trim())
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

  if (result.dynamic_tags && typeof result.dynamic_tags === 'object') {
    const normalizedTags = flattenToStringArray(result.dynamic_tags)
      .map(normalizeOllamaLabel)
      .filter(Boolean);

    result.dynamic_tags = normalizedTags;
  }

  if (result.pro_tips && typeof result.pro_tips === 'object') {
    const normalizedTips = flattenToStringArray(result.pro_tips)
      .map(normalizeOllamaText)
      .filter(Boolean);

    result.pro_tips = normalizedTips;
  }

  if (result.short_description) {
    result.short_description = normalizeOllamaText(result.short_description);
  }

  if (result.crowd_vibe_guess) {
    result.crowd_vibe_guess = normalizeOllamaText(result.crowd_vibe_guess);
  }

  return result;
};
