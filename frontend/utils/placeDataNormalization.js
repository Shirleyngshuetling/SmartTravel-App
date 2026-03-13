export const normalizeLabelArray = (value) => {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => String(item).trim())
    .filter(Boolean);
};

export const normalizeCuisineArray = normalizeLabelArray;
export const normalizeTagArray = normalizeLabelArray;
