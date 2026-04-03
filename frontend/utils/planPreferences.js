export const PLAN_PREFERENCE_KEYS = Object.freeze([
  'chill_cafe',
  'dining_nightlife',
  'art_history',
  'entertainment',
  'nature',
  'shopping',
  'accommodation',
  'attractions',
]);

const PLAN_PREFERENCE_KEY_SET = new Set(PLAN_PREFERENCE_KEYS);

const EMPTY_PREFERENCE_VIBES = PLAN_PREFERENCE_KEYS.reduce((acc, preferenceKey) => {
  acc[preferenceKey] = false;
  return acc;
}, {});

export const buildEmptyPreferenceVibes = () => ({ ...EMPTY_PREFERENCE_VIBES });

export const normalizeSelectedPreferences = (selectedPreferences) => {
  if (!Array.isArray(selectedPreferences)) {
    return [];
  }

  const normalized = [];
  const seen = new Set();

  selectedPreferences.forEach((preference) => {
    const raw = String(preference || '').trim().toLowerCase();
    if (!raw) return;

    if (PLAN_PREFERENCE_KEY_SET.has(raw) && !seen.has(raw)) {
      seen.add(raw);
      normalized.push(raw);
    }
  });

  return normalized;
};

export const selectedPreferencesFromVibes = (vibes = {}) => {
  return PLAN_PREFERENCE_KEYS.filter((preferenceKey) => !!vibes[preferenceKey]);
};

export const vibesFromSelectedPreferences = (selectedPreferences = []) => {
  const vibes = buildEmptyPreferenceVibes();
  normalizeSelectedPreferences(selectedPreferences).forEach((preferenceKey) => {
    vibes[preferenceKey] = true;
  });
  return vibes;
};

export const PREFERENCE_SWIPE_CARDS = Object.freeze([
  {
    id: '1',
    key: 'chill_cafe',
    label: 'Chill Cafe',
    subtitle: 'Relaxing coffee time',
    image: require('../assets/tindercards/chill_cafe.png')
  },
  {
    id: '2',
    key: 'dining_nightlife',
    label: 'Dining & Nightlife',
    subtitle: 'Local food & party',
    image: require('../assets/tindercards/dining_nightlife.png')
  },
  {
    id: '3',
    key: 'art_history',
    label: 'Art & History',
    subtitle: 'Museums & culture',
    image: require('../assets/tindercards/art_history.png')
  },
  {
    id: '4',
    key: 'entertainment',
    label: 'Entertainment',
    subtitle: 'Fun & shows',
    image: require('../assets/tindercards/entertainment.png')
  },
  {
    id: '5',
    key: 'nature',
    label: 'Nature',
    subtitle: 'Parks & hiking',
    image: require('../assets/tindercards/nature.png')
  },
  {
    id: '6',
    key: 'shopping',
    label: 'Shopping',
    subtitle: 'Malls & boutiques',
    image: require('../assets/tindercards/shopping.png')
  },
  {
    id: '7',
    key: 'accommodation',
    label: 'Accommodation',
    subtitle: 'Cozy stays',
    image: require('../assets/tindercards/accommodation.png')
  },
  {
    id: '8',
    key: 'attractions',
    label: 'Top Attractions',
    subtitle: 'Must-see spots',
    image: require('../assets/tindercards/attraction.png')
  },
]);

export const PREFERENCE_TO_OSM_TAGS = Object.freeze({
  chill_cafe: 'amenity=cafe',
  dining_nightlife: 'amenity=restaurant|amenity=bar|amenity=pub',
  art_history: 'tourism=museum|tourism=gallery|historic=monument',
  entertainment: 'leisure=park|amenity=theatre|amenity=cinema',
  nature: 'leisure=garden|natural=peak|leisure=nature_reserve',
  shopping: 'shop=mall|shop=clothes|shop=gift',
  attractions: 'tourism=attraction|tourism=viewpoint',
});