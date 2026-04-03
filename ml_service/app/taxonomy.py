"""taxonomy - single source of truth for category / tag / wants_* mappings
==========================================================================

Every dictionary that maps between PostgreSQL ``tags`` values,
the DeepFM model's 71 ``wants_*`` features, the 30 ``tag_*`` features,
and the 8 onboarding swipe cards lives here.  All other modules import
from this file instead of defining their own copies.

Consumers
---------
* ``app.main``                         → SWIPE_CARD_TAGS, expand helpers
* ``app.feature_aggregator``           → CATEGORY_TO_WANTS, VALID_WANTS_FEATURES, normalise_category
* ``model.deepfm_predict``             → SEMANTIC_MAP, CUISINE_KEYWORDS, CATEGORY_KEYWORDS
* ``data.synthetic.generate_users_with_swipes`` → SWIPE_CARDS, ALL_WANTS_TAGS
* ``data.synthetic.generate_realistic_behavior`` → SEMANTIC_MAP
* ``data.data_fetch.runtime.*``        → UK_CITY_NAMES, UK_CITY_COORDS_STR
* ``data.data_fetch.training.*``       → UK_CITY_CONFIGS, UK_CITY_CENTERS
"""

from typing import Dict, List, Set, Tuple

# ==========================================================================
#  0. CITY CATALOG - canonical ML-service city definitions
#
#  These are the supported UK cities used across data fetch, synthetic
#  generation, and runtime context enrichment.
# ==========================================================================
UK_CITY_NAMES: List[str] = [
    "Nottingham",
    "London",
    "Manchester",
    "Birmingham",
    "Edinburgh",
    "Bristol",
    "Glasgow",
    "Liverpool",
    "Leeds",
    "Cardiff",
]

# Used as a fallback in multiple places across the app
DEFAULT_CITY: str = "London"

# Canonical lat/lon pairs for supported cities.
UK_CITY_COORDS: Dict[str, Tuple[float, float]] = {
    "Nottingham": (52.9547832, -1.1581086),
    "London": (51.5074456, -0.1277653),
    "Manchester": (53.480759, -2.242631),
    "Birmingham": (52.486243, -1.890401),
    "Edinburgh": (55.953251, -3.188267),
    "Bristol": (51.454514, -2.58791),
    "Glasgow": (55.864239, -4.251806),
    "Liverpool": (53.408371, -2.991573),
    "Leeds": (53.799732, -1.549226),
    "Cardiff": (51.481583, -3.17909),
}

# City-center structure used by distance-to-center feature engineering.
UK_CITY_CENTERS: Dict[str, Dict[str, float]] = {
    city: {"lat": coords[0], "lon": coords[1]}
    for city, coords in UK_CITY_COORDS.items()
}

# String-encoded coordinates for API clients that expect "lat,lon".
UK_CITY_COORDS_STR: Dict[str, str] = {
    city: f"{coords[0]},{coords[1]}"
    for city, coords in UK_CITY_COORDS.items()
}

# Overpass fetch format.
UK_CITY_CONFIGS: List[Dict[str, str]] = [
    {"name": city, "country": "UK"}
    for city in UK_CITY_NAMES
]

# Runtime heuristic subset for high event density.
HIGH_EVENT_DENSITY_CITIES: Set[str] = {
    "London", "Manchester", "Birmingham"
}

# Used when fetching to know when to split into chunks
OVERPASS_LARGE_CITY_NAMES: Set[str] = {
    "London", "Manchester", "Birmingham", "Glasgow", "Leeds"
}

# ==========================================================================
#  1. SWIPE CARDS - 8 onboarding cards → fine-grained tags
#
#  The onboarding UI presents 8 swipe cards.  PostgreSQL stores these as
#  normalized rows in travel_plan_preferences (one row per selected card).
#  The DeepFM model
#  expects 71 fine-grained wants_* features.  This mapping expands the 8
#  high-level cards into the 71 tags the model was trained on.
# ==========================================================================
SWIPE_CARDS: Dict[str, Dict] = {
    "chill_cafe": {
        "name": "Chill & Cafe",
        "tags": [
            "cafe", "bakery", "library", "books", "casual_dining", "sweet",
        ],
    },
    "dining_nightlife": {
        "name": "Dining & Nightlife",
        "tags": [
            "restaurant", "bar", "nightlife", "social", "food", "dining",
            "pub", "quick_service", "fast_food", "takeaway",
        ],
    },
    "art_history": {
        "name": "Art & History",
        "tags": [
            "museum", "art", "church", "historic", "cultural", "gallery",
            "place_of_worship", "monument", "memorial", "archaeological_site",
            "stately_home", "ruins", "manor", "townhall", "courthouse",
            "windmill", "dovecote", "folly", "locomotive", "ship", "aircraft",
            "tomb", "optical_telegraph", "technical_monument",
        ],
    },
    "entertainment": {
        "name": "Entertainment",
        "tags": [
            "entertainment", "cinema", "theatre", "nightclub", "social",
            "amusement_arcade", "aquarium", "casino", "theme_park",
        ],
    },
    "nature": {
        "name": "Nature & Parks",
        "tags": [
            "park", "outdoor", "nature", "recreation", "family", "garden",
            "scenic", "viewpoint",
        ],
    },
    "shopping": {
        "name": "Shopping & Indoor",
        "tags": ["shopping", "market", "mall", "marketplace"],
    },
    "accommodation": {
        "name": "Accommodation",
        "tags": [
            "hotel", "accommodation", "wellness", "guest_house", "apartment",
            "room", "house",
        ],
    },
    "attractions": {
        "name": "Tourist Attractions",
        "tags": ["attraction", "tourist_attraction", "point_of_interest", "zoo"],
    },
}

# Flat version: card_id → tags list  (used by expand_swipe_preferences)
SWIPE_CARD_TAGS: Dict[str, List[str]] = {
    card_id: info["tags"] for card_id, info in SWIPE_CARDS.items()
}

# Consolidated unique tag set  (used by generate_users_with_swipes)
ALL_WANTS_TAGS: List[str] = list(
    {tag for card in SWIPE_CARDS.values() for tag in card["tags"]}
)


# ==========================================================================
#  2. VALID_WANTS_FEATURES - the 71 wants_* feature names the model uses
#
#  Extracted from model_config_multilabel.pkl.  Used to validate that
#  mapped features actually exist in the trained model.
# ==========================================================================
VALID_WANTS_FEATURES: Set[str] = {
    "art", "archaeological_site", "library", "accommodation", "fast_food",
    "ship", "recreation", "room", "outdoor", "bar", "casual_dining",
    "cinema", "theatre", "ruins", "place_of_worship", "tourist_attraction",
    "memorial", "locomotive", "gallery", "scenic", "guest_house", "market",
    "windmill", "stately_home", "wellness", "technical_monument", "apartment",
    "family", "restaurant", "garden", "viewpoint", "hotel", "attraction",
    "dovecote", "pub", "books", "aircraft", "quick_service", "shopping",
    "sweet", "amusement_arcade", "mall", "courthouse", "optical_telegraph",
    "social", "takeaway", "manor", "entertainment", "point_of_interest",
    "park", "museum", "church", "nature", "historic", "casino",
    "marketplace", "house", "tomb", "monument", "theme_park", "food",
    "zoo", "townhall", "nightclub", "aquarium", "bakery", "cultural",
    "dining", "nightlife", "folly", "cafe",
}


# ==========================================================================
#  3. CATEGORY_TO_WANTS - display category → fine-grained wants_* features
#
#  Maps the display category arriving from user_events (entity.category)
#  into the wants_* feature names the model consumes.
#
#  Most categories map 1:1 (pub → ["pub"]).  Compound tag payloads like
#  "attraction;castle" are split by normalise_category(); only the first
#  token is looked up here.  Categories not in this dict are used as-is
#  if they match a known wants_* feature (see _resolve_wants_features).
# ==========================================================================
CATEGORY_TO_WANTS: Dict[str, List[str]] = {
    # --- Direct 1:1 mappings (tag value == wants_* name) ---
    "pub":               ["pub"],
    "park":              ["park"],
    "library":           ["library"],
    "hotel":             ["hotel"],
    "museum":            ["museum"],
    "theatre":           ["theatre"],
    "restaurant":        ["restaurant"],
    "attraction":        ["attraction"],
    "cinema":            ["cinema"],
    "garden":            ["garden"],
    "marketplace":       ["marketplace"],
    "gallery":           ["gallery"],
    "mall":              ["mall"],
    "nightclub":         ["nightclub"],
    "cafe":              ["cafe"],
    "bar":               ["bar"],
    "books":             ["books"],
    "historic":          ["historic"],
    "art":               ["art"],
    "memorial":          ["memorial"],
    "fast_food":         ["fast_food"],
    "viewpoint":         ["viewpoint"],
    "zoo":               ["zoo"],
    "church":            ["church"],
    "castle":            ["historic"],
    "manor":             ["manor"],
    "apartment":         ["apartment"],
    "aquarium":          ["aquarium"],
    "casino":            ["casino"],
    "theme_park":        ["theme_park"],
    "amusement_arcade":  ["amusement_arcade"],

    # --- DB categories that need remapping ---
    "hostel":            ["accommodation"],
    "tea":               ["cafe"],
    "coffee":            ["cafe"],
    "sports_centre":     ["recreation"],
    "stadium":           ["entertainment"],
    "arts_centre":       ["art", "cultural"],
    "golf_course":       ["outdoor", "recreation"],
    "fitness_centre":    ["recreation"],
    "swimming_pool":     ["recreation"],
    "marina":            ["outdoor", "scenic"],
    "gift":              ["shopping"],
    "playground":        ["family", "park"],
    "archaeological_site": ["archaeological_site"],
    "social_club":       ["social", "bar"],
    "wine":              ["food", "dining"],
    "deli":              ["food"],
    "confectionery":     ["sweet", "bakery"],
    "ice_cream":         ["sweet", "cafe"],
    "cheese":            ["food"],
    "seafood":           ["restaurant", "food"],
    "florist":           ["shopping"],
    "guest_house":       ["guest_house"],
    "leisure":           ["recreation", "outdoor"],
    "information":       ["attraction"],
}


# ==========================================================================
#  4. SEMANTIC_MAP - unified semantic tag matching
#
#  Maps a wants_* or category name to related tag names for computing
#  tag-matching features at inference time (deepfm_predict) and for
#  preference-boost scoring in synthetic behaviour generation.
#
#  Merged from the two previously-separate SEMANTIC_MAPs.
# ==========================================================================
SEMANTIC_MAP: Dict[str, List[str]] = {
    # -----------------------------------------------------------------
    # Food & Dining - Casual & Quick Service
    # -----------------------------------------------------------------
    "cafe":              ["cafe", "food", "social", "casual_dining", "quick_service", "bakery", "sweet"],
    "coffee":            ["cafe", "coffee", "food", "quick_service", "social"],
    "bakery":            ["bakery", "food", "quick_service", "casual_dining", "sweet", "cafe"],
    "fast_food":         ["fast_food", "food", "quick_service", "takeaway"],
    "ice_cream":         ["ice_cream", "food", "quick_service", "casual_dining", "sweet"],
    "patisserie":        ["patisserie", "bakery", "food", "quick_service", "casual_dining", "sweet"],
    "confectionery":     ["confectionery", "food", "shopping", "quick_service", "sweet"],
    "tea":               ["tea", "cafe", "food", "social", "casual_dining"],
    "casual_dining":     ["casual_dining", "cafe", "restaurant", "food"],
    "quick_service":     ["quick_service", "fast_food", "takeaway", "food"],
    "sweet":             ["sweet", "bakery", "ice_cream", "confectionery", "cafe"],
    "takeaway":          ["takeaway", "fast_food", "quick_service", "food"],

    # -----------------------------------------------------------------
    # Food & Dining - Restaurants & Specialty
    # -----------------------------------------------------------------
    "restaurant":        ["restaurant", "food", "dining", "social", "casual_dining"],
    "deli":              ["deli", "food", "quick_service", "shopping"],
    "seafood":           ["seafood", "restaurant", "food", "dining"],
    "cheese":            ["cheese", "food", "shopping", "deli"],
    "wine":              ["wine", "shopping", "food"],
    "food":              ["restaurant", "cafe", "food", "dining", "casual_dining", "quick_service"],
    "dining":            ["restaurant", "food", "dining", "casual_dining"],

    # -----------------------------------------------------------------
    # Nightlife & Social
    # -----------------------------------------------------------------
    "bar":               ["bar", "nightlife", "social", "entertainment"],
    "pub":               ["pub", "nightlife", "social", "food", "casual_dining"],
    "nightclub":         ["nightclub", "nightlife", "entertainment", "social"],
    "nightlife":         ["bar", "pub", "nightclub", "nightlife", "social"],
    "social":            ["cafe", "bar", "pub", "social", "restaurant", "nightlife"],

    # -----------------------------------------------------------------
    # Art / Culture / History - Museums & Galleries
    # -----------------------------------------------------------------
    "museum":            ["museum", "cultural", "historic", "art", "attraction"],
    "art_gallery":       ["art_gallery", "gallery", "art", "cultural", "attraction"],
    "gallery":           ["gallery", "art_gallery", "art", "cultural"],
    "art":               ["art", "gallery", "art_gallery", "cultural", "museum"],
    "cultural":          ["museum", "gallery", "art", "cultural", "historic", "theatre", "library"],

    # -----------------------------------------------------------------
    # Art / Culture / History - Entertainment Venues
    # -----------------------------------------------------------------
    "theatre":           ["theatre", "entertainment", "cultural", "attraction"],
    "theater":           ["theatre", "entertainment", "cultural", "attraction"],
    "cinema":            ["cinema", "entertainment", "social"],
    "arts_centre":       ["arts_centre", "cultural", "entertainment", "art"],

    # -----------------------------------------------------------------
    # Art / Culture / History - Educational & Information
    # -----------------------------------------------------------------
    "library":           ["library", "cultural", "books", "attraction"],
    "books":             ["library", "books", "cultural", "shopping"],
    "university":        ["university", "cultural", "historic", "attraction"],
    "college":           ["college", "cultural", "attraction"],

    # -----------------------------------------------------------------
    # Art / Culture / History - Religious & Heritage Sites
    # -----------------------------------------------------------------
    "church":            ["church", "place_of_worship", "historic", "cultural", "attraction"],
    "place_of_worship":  ["place_of_worship", "historic", "cultural", "church"],
    "castle":            ["castle", "historic", "attraction", "cultural", "museum"],
    "historic":          ["historic", "museum", "cultural", "attraction", "monument"],
    "monument":          ["monument", "historic", "attraction", "cultural"],
    "memorial":          ["memorial", "historic", "attraction"],
    "archaeological_site": ["archaeological_site", "historic", "attraction", "cultural"],
    "stately_home":      ["stately_home", "historic", "attraction", "cultural"],
    "ruins":             ["ruins", "historic", "attraction"],
    "manor":             ["manor", "historic", "attraction", "cultural"],
    "townhall":          ["townhall", "historic", "cultural", "attraction"],
    "courthouse":        ["courthouse", "historic", "cultural"],
    "windmill":          ["windmill", "historic", "attraction"],
    "dovecote":          ["dovecote", "historic", "attraction"],
    "folly":             ["folly", "historic", "attraction"],
    "locomotive":        ["locomotive", "historic", "attraction", "museum"],
    "ship":              ["ship", "historic", "attraction", "museum"],
    "aircraft":          ["aircraft", "historic", "attraction", "museum"],
    "tomb":              ["tomb", "historic", "attraction"],
    "optical_telegraph": ["optical_telegraph", "historic", "attraction"],
    "technical_monument": ["technical_monument", "historic", "attraction", "museum"],

    # -----------------------------------------------------------------
    # Entertainment
    # -----------------------------------------------------------------
    "entertainment":     ["cinema", "theatre", "nightclub", "entertainment", "attraction", "amusement_arcade"],
    "amusement_arcade":  ["amusement_arcade", "entertainment", "casino", "recreation"],
    "aquarium":          ["aquarium", "attraction", "entertainment", "family"],
    "casino":            ["casino", "entertainment", "nightlife"],
    "theme_park":        ["theme_park", "attraction", "entertainment", "family", "recreation"],

    # -----------------------------------------------------------------
    # Nature / Outdoors
    # -----------------------------------------------------------------
    "park":              ["park", "outdoor", "nature", "recreation", "family"],
    "garden":            ["garden", "nature", "outdoor", "recreation", "scenic"],
    "playground":        ["playground", "outdoor", "recreation", "family"],
    "viewpoint":         ["viewpoint", "outdoor", "scenic", "nature", "attraction"],
    "outdoor":           ["park", "nature", "recreation", "outdoor", "scenic", "garden"],
    "nature":            ["park", "garden", "nature", "outdoor", "scenic", "zoo"],
    "recreation":        ["park", "recreation", "outdoor", "sports_centre"],
    "family":            ["park", "zoo", "aquarium", "theme_park", "family", "playground"],
    "scenic":            ["viewpoint", "park", "garden", "nature", "scenic", "outdoor"],

    # -----------------------------------------------------------------
    # Recreation & Sports
    # -----------------------------------------------------------------
    "sports_centre":     ["sports_centre", "recreation", "fitness_centre"],
    "fitness_centre":    ["fitness_centre", "sports_centre", "recreation"],
    "stadium":           ["stadium", "entertainment", "attraction"],
    "golf_course":       ["golf_course", "outdoor", "recreation"],
    "swimming_pool":     ["swimming_pool", "recreation", "family"],
    "social_club":       ["social_club", "social", "recreation"],

    # -----------------------------------------------------------------
    # Attractions
    # -----------------------------------------------------------------
    "attraction":        ["attraction", "tourist_attraction", "point_of_interest", "entertainment"],
    "tourist_attraction": ["tourist_attraction", "attraction", "museum", "monument"],
    "point_of_interest": ["point_of_interest", "attraction", "tourist_attraction"],
    "zoo":               ["zoo", "attraction", "family", "outdoor", "nature"],

    # -----------------------------------------------------------------
    # Shopping
    # -----------------------------------------------------------------
    "shopping":          ["mall", "market", "shopping", "marketplace"],
    "market":            ["market", "shopping", "food"],
    "mall":              ["mall", "shopping"],
    "marketplace":       ["marketplace", "market", "shopping"],
    "department_store":  ["department_store", "shopping"],
    "florist":           ["florist", "shopping", "nature"],
    "gift":              ["gift", "shopping"],
    "shoes":             ["shoes", "shopping", "clothes"],
    "clothes":           ["clothes", "shopping"],
    "camera":            ["camera", "shopping"],

    # -----------------------------------------------------------------
    # Accommodation
    # -----------------------------------------------------------------
    "hotel":             ["hotel", "accommodation"],
    "hostel":            ["hostel", "accommodation"],
    "accommodation":     ["hotel", "hostel", "guest_house", "accommodation"],
    "wellness":          ["wellness", "accommodation", "hotel"],
    "guest_house":       ["guest_house", "accommodation"],
    "apartment":         ["apartment", "accommodation"],
    "room":              ["room", "accommodation"],
    "house":             ["house", "guest_house", "accommodation"],

    # -----------------------------------------------------------------
    # Venues & Event Spaces
    # -----------------------------------------------------------------
    "conference_centre": ["conference_centre"],
    "exhibition_centre": ["exhibition_centre", "cultural", "entertainment"],
    "studio":            ["studio", "art", "entertainment"],

    # -----------------------------------------------------------------
    # Waterfront
    # -----------------------------------------------------------------
    "marina":            ["marina", "outdoor", "scenic", "recreation"],

    # -----------------------------------------------------------------
    # Misc / Catch-all
    # -----------------------------------------------------------------
    "building":          ["building", "attraction"],
    "yes":               ["attraction"],
}

# Cuisine keywords used for wants_* → cuisine_* matching at inference time
CUISINE_KEYWORDS: List[str] = [
    "italian", "chinese", "indian", "japanese", "mexican", "french",
    "pizza", "burger", "asian", "thai", "greek", "spanish", "turkish",
    "vietnamese", "korean", "american", "british", "mediterranean",
    "vegan", "vegetarian", "seafood", "steakhouse", "sushi",
]

# High-level category keywords (used as a fallback matching layer)
CATEGORY_KEYWORDS: List[str] = [
    "outdoor", "indoor", "cultural", "historic", "social", "entertainment",
    "recreation", "nature", "food", "dining", "nightlife", "shopping",
    "accommodation", "lodging", "attraction", "sports",
]


# ==========================================================================
#  5. POI environment groups - used by synthetic rating logic & runtime boost
# ==========================================================================
OUTDOOR_POI_TAGS: Set[str] = {
    "park", "outdoor", "nature", "garden", "zoo", "viewpoint",
    "scenic", "recreation", "playground", "beach", "golf_course", "marina",
}

INDOOR_POI_TAGS: Set[str] = {
    "museum", "gallery", "mall", "cafe", "restaurant", "cinema",
    "theatre", "library", "shopping", "casino", "amusement_arcade",
    "aquarium", "exhibition_centre",
}

EVENING_POI_TAGS: Set[str] = {
    "restaurant", "bar", "nightclub", "pub", "nightlife", "entertainment",
}

MORNING_POI_TAGS: Set[str] = {
    "cafe", "bakery",
}


# ==========================================================================
#  6. Helpers
# ==========================================================================
def normalise_category(raw: str) -> str:
    """Normalise a category string arriving from user_events.

    Handles two transformations the frontend may apply:

    * ``formatCategoryType()`` replaces underscores with spaces and
      title-cases (e.g. ``fast_food`` → ``Fast Food``).  We reverse this.
        * Tripbag / Roadmap screens may pass compound tag payloads
            (e.g. ``attraction;castle`` or ``attraction|castle``).
            We take only the **first** token.
    """
    if not raw:
        return ""
    token = str(raw).split(";")[0].split("|")[0]
    return token.lower().strip().replace(" ", "_")

# ==========================================================================
#  7. EVENT_CATEGORY_TO_POI_TAGS - runtime event boost mapping
#
#  Maps event category strings returned by event providers to sets of POI
#  tags.  When events of a given category are active in a city, POIs whose
#  tags overlap with the mapped set receive a small score boost.
#
#  Only Ticketmaster returns a ``category`` column (from its ``segment``
#  classification).  The Ticketmaster Discovery API defines these segments:
#    Music, Sports, Arts & Theatre, Film, Miscellaneous, Undefined
#  Refer: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/
#
#  Wikidata and UK Local event fetchers do not return a category column,
#  so the boost is only applied when Ticketmaster is the event source.
# ==========================================================================
EVENT_CATEGORY_TO_POI_TAGS: Dict[str, Set[str]] = {
    # Ticketmaster segments
    "Music":           {"pub", "bar", "nightclub", "entertainment", "restaurant"},
    "Sports":          {"recreation", "outdoor", "park"},
    "Arts & Theatre":  {"theatre", "art", "gallery", "museum", "cultural"},
    "Film":            {"cinema", "entertainment"},
    "Miscellaneous":   {"attraction", "entertainment"},
    "Event":           {"attraction", "entertainment"},  # fallback for uncategorized events
}