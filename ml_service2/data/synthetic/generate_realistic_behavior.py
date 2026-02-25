"""
SmartTravel - Realistic UK Travel Behavior Simulator
-----------------------------------------------------

Generates structured synthetic user interactions for DeepFM model training.

This module creates realistic user-POI interaction data by:
  - Using actual POI features from deepfm_training_dataset.csv
    (tag_*, cuisine_*, popularity_score, etc.)
  - Matching user wants_* preferences with POI tag_* features
  - Incorporating POI quality signals (destination_quality, osm_completeness,
    Wikipedia metrics)
  - Applying context-aware scoring (weather, season, time of day, distance)
  - Supporting optional survey calibration for realistic behavior patterns

Output Files:
    feedback.csv: DeepFM training data containing user-POI interactions

Required Input Files:
    deepfm_training_dataset.csv: POI data with tag_* features
    users.csv: User data with wants_* features (from generate_users_with_swipes.py)
    
Optional Input Files:
    poi_calibration.pkl: POI statistics calibration
    survey_calibration.pkl: User behavior calibration from survey responses
"""

import random
import pandas as pd
import numpy as np
import pickle
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Any
import math

# Path setup for imports
import sys
from pathlib import Path
current_dir = Path(__file__).parent
project_root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(current_dir))
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from calibration import load_survey
from calibration.load_survey import (
    get_tag_match_weight,
    get_negative_tag_penalty,
    get_weather_sensitivity,
    get_event_boost,
    get_trip_style_weight,
    get_poi_ranking_weight,
    get_popularity_preference,
    get_preferred_time_periods,
    get_exploration_radius,
)

# Geopy for distance calculations
try:
    from geopy.distance import geodesic
except ImportError:
    print("[ERROR] geopy not installed. Install with: pip install geopy")
    raise

from app.taxonomy import SEMANTIC_MAP, CUISINE_KEYWORDS, ALL_WANTS_TAGS

EARTH_RADIUS_KM = 6371.0

# Stable vocabulary (must match generate_users_with_swipes.py)
WANTS_VOCAB: Dict[str, int] = {tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))}

# ==========================================================
# Path Setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

# Input files
POI_DATASET = PROCESSED_DIR / "deepfm_training_dataset.csv"  # POI data with tag_* features
USER_DATASET = PROCESSED_DIR / "users.csv"  # User data with global persona
TRAVEL_PLANS_DATASET = PROCESSED_DIR / "travel_plans.csv"  # Per-plan preferences
OUTPUT_FEEDBACK = PROCESSED_DIR / "feedback.csv"  # Training data output

# ==========================================================
# Calibration Data
# ==========================================================
SURVEY = load_survey.load_survey_weights()
SURVEY_CATEGORY_WEIGHTS: Dict[str, float] = {}
SURVEY_DISTANCE_MEAN: float | None = None

if SURVEY:
    SURVEY_DISTANCE_MEAN = SURVEY.get("exploration_radius", {}).get("mean")

    combined_weights: Dict[str, float] = {}
    for key in ("trip_style_weights", "poi_category_rankings"):
        for category, weight in SURVEY.get(key, {}).items():
            combined_weights[category] = max(
                combined_weights.get(category, 0.0), float(weight)
            )

    SURVEY_CATEGORY_WEIGHTS = combined_weights


POI_CALIBRATION_PATH = CALIBRATION_DIR / "poi_calibration.pkl"

POI_CALIB = None
if POI_CALIBRATION_PATH.exists():
    with open(POI_CALIBRATION_PATH, "rb") as f:
        POI_CALIB = pickle.load(f)
    print(f"[INFO] Loaded POI calibration: {POI_CALIB['total_pois']} POIs analyzed")
else:
    print("[WARNING] POI calibration not found. Run calibrate_poi_statistics.py first.")
    print("          Behavior generation will use defaults (less realistic).")

# ==========================================================
# UK City Coordinates
# ==========================================================
UK_CITIES = {
    "London": (51.5074, -0.1278),
    "Manchester": (53.4808, -2.2426),
    "Birmingham": (52.4862, -1.8904),
    "Leeds": (53.8008, -1.5491),
    "Liverpool": (53.4084, -2.9916),
    "Edinburgh": (55.9533, -3.1883),
    "Bristol": (51.4545, -2.5879),
    "Glasgow": (55.8642, -4.2518),
    "Newcastle": (54.9783, -1.6178),
    "Nottingham": (52.9548, -1.1581),
    "Cardiff": (51.4816, -3.1791),
    "Sheffield": (53.3811, -1.4701),
}

# ==========================================================
# User Personas (with preferred_categories)
# ==========================================================
PERSONAS: Dict[str, Dict[str, Any]] = {
    "budget_tourist": {
        "age_range": (18, 28),
        "explore_radius_km": 150,
        "price_max": 2,
        "preferred_categories": ["museum", "park", "cafe", "attraction"],
        "trip_frequency": 0.8,
        "interactions_per_trip": (15, 30),
        "booking_rate": 0.15,
    },
    "family_traveler": {
        "age_range": (32, 50),
        "explore_radius_km": 80,
        "price_max": 4,
        "preferred_categories": ["park", "museum", "attraction", "zoo", "aquarium"],  
        "trip_frequency": 0.5,
        "interactions_per_trip": (10, 20),
        "booking_rate": 0.35,
    },
    "foodie_explorer": {
        "age_range": (25, 45),
        "explore_radius_km": 120,
        "price_max": 5,
        "preferred_categories": ["restaurant", "cafe", "bar", "pub", "food"],  # ADDED
        "trip_frequency": 0.9,
        "interactions_per_trip": (20, 40),
        "booking_rate": 0.25,
    },
    "business_traveler": {
        "age_range": (28, 55),
        "explore_radius_km": 50,
        "price_max": 5,
        "preferred_categories": ["restaurant", "hotel", "cafe", "bar"],  # ADDED
        "trip_frequency": 0.4,
        "interactions_per_trip": (5, 12),
        "booking_rate": 0.45,
    },
    "culture_enthusiast": {
        "age_range": (30, 65),
        "explore_radius_km": 100,
        "price_max": 4,
        "preferred_categories": ["museum", "gallery", "theater", "attraction", "historic"],  # ADDED
        "trip_frequency": 0.6,
        "interactions_per_trip": (12, 25),
        "booking_rate": 0.30,
    },
    "local_explorer": {
        "age_range": (20, 70),
        "explore_radius_km": 30,
        "price_max": 3,
        "preferred_categories": ["restaurant", "cafe", "park", "shopping", "bar"],  # ADDED
        "trip_frequency": 0.95,
        "interactions_per_trip": (8, 15),
        "booking_rate": 0.20,
    },
}

# ==========================================================
# Seasons & Temporal Preferences
# ==========================================================
SEASONAL_PREFERENCES = {
    "winter": {"museum": 1.3, "theater": 1.2, "restaurant": 1.1, "park": 0.6},
    "spring": {"park": 1.3, "garden": 1.4, "cafe": 1.2, "museum": 0.9},
    "summer": {"park": 1.5, "beach": 1.6, "outdoor": 1.4, "restaurant": 1.2},
    "autumn": {"museum": 1.2, "cafe": 1.1, "restaurant": 1.1, "park": 0.9},
}


def get_season(date: datetime) -> str:
    month = date.month
    if month in [12, 1, 2]:
        return "winter"
    if month in [3, 4, 5]:
        return "spring"
    if month in [6, 7, 8]:
        return "summer"
    return "autumn"


# ==========================================================
# Distance Calculation
# ==========================================================
def calculate_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate the geographic distance between two points using geopy.

    Parameters
    ----------
    lat1, lon1 : float
        Latitude and longitude of the origin point in decimal degrees.
    lat2, lon2 : float
        Latitude and longitude of the destination point in decimal degrees.

    Returns
    -------
    float
        Distance in kilometres. If a geodesic calculation fails, returns a
        large sentinel value (9999.0).
    """
    try:
        return geodesic((lat1, lon1), (lat2, lon2)).km
    except Exception:
        return 9999.0


def compute_haversine_distances(lat_deg: float, lon_deg: float, poi_lat_rad: np.ndarray, poi_lon_rad: np.ndarray) -> np.ndarray:
    """Vectorized haversine distance from a single origin to many POIs."""
    lat_rad = math.radians(lat_deg)
    lon_rad = math.radians(lon_deg)
    dlat = poi_lat_rad - lat_rad
    dlon = poi_lon_rad - lon_rad
    sin_dlat = np.sin(dlat / 2.0)
    sin_dlon = np.sin(dlon / 2.0)
    a = sin_dlat * sin_dlat + np.cos(lat_rad) * np.cos(poi_lat_rad) * sin_dlon * sin_dlon
    a = np.clip(a, 0.0, 1.0)
    return 2.0 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(a))


# ==========================================================
# Users with Personas
# ==========================================================
def generate_users_with_personas(n: int = 500) -> pd.DataFrame:
    """
    Fallback user generator (should not be needed if you run generate_users_with_swipes.py first)
    """
    users = []
    for i in range(n):
        persona_name = random.choice(list(PERSONAS.keys()))
        persona = PERSONAS[persona_name].copy()

        if SURVEY:
            # Sample exploration radius from survey distribution for this persona
            persona["explore_radius_km"] = get_exploration_radius(
                SURVEY,
                user_persona=persona_name,
                default=persona["explore_radius_km"],
            )

        age = random.randint(*persona["age_range"])
        home_city = random.choice(list(UK_CITIES.keys()))

        users.append(
            {
                "user_id": f"u{i:04d}",
                "age": age,
                "home_city": home_city,
                "persona": persona_name,
                "price_sensitivity": persona["price_max"],
                "explore_radius_km": persona["explore_radius_km"],
            }
        )

    df = pd.DataFrame(users)
    print(f"[INFO] Generated {len(df)} users across {len(PERSONAS)} personas")
    return df


# ==========================================================
# POI Calibration Helpers
# ==========================================================
def get_poi_calibrated_rating(category: str) -> float:
    if not POI_CALIB:
        return random.uniform(3.5, 4.5)

    category_clean = str(category).lower().strip()
    rating_stats = POI_CALIB.get("rating_distributions", {})

    if category_clean in rating_stats:
        mean, std = rating_stats[category_clean]
    else:
        mean, std = rating_stats.get("_global", (4.0, 0.5))

    rating = np.random.normal(mean, std)
    return float(np.clip(rating, 1.0, 5.0))


def get_poi_calibrated_review_count(category: str) -> int:
    if not POI_CALIB:
        return random.randint(10, 200)

    category_clean = str(category).lower().strip()
    review_stats = POI_CALIB.get("review_distributions", {})

    if category_clean in review_stats:
        median, p90 = review_stats[category_clean]
    else:
        median, p90 = review_stats.get("_global", (50, 200))

    log_median = np.log(max(median, 1))
    log_p90 = np.log(max(p90, 10))
    sigma = (log_p90 - log_median) / 1.28

    review_count = int(np.random.lognormal(log_median, sigma))
    return max(1, min(review_count, 5000))


def calculate_social_proof_boost(review_count: int) -> float:
    if review_count < 10:
        return -0.3
    elif review_count < 50:
        return 0.0
    elif review_count < 200:
        return 0.2
    else:
        return 0.4


def calculate_category_popularity_boost(category: str) -> float:
    if not POI_CALIB:
        return 1.0

    category_clean = str(category).lower().strip()
    popularity = POI_CALIB.get("category_popularity", {})

    pop_weight = popularity.get(category_clean, 0.01)
    return 0.5 + (pop_weight * 10.0)


# ==========================================================
# Feature Extraction Helpers
# ==========================================================
def parse_varlen_prefs(
    row: pd.Series,
    wants_col: str = "travel_plan_wants",
    weights_col: str | None = None
) -> Dict[str, float]:
    """Parse pipe-separated wants into {tag: weight} dict.

    For travel_plan_wants: all tags get equal weight (1.0)
    For general_wants/learned_wants: parse actual weights from weights column

    Parameters
    ----------
    row : pd.Series
        Row containing the wants/weights columns.
    wants_col : str
        Column name for the pipe-separated tags.
    weights_col : str | None
        Column name for the pipe-separated weights (only used for general/learned_wants).

    Returns
    -------
    dict
        Mapping from tag name to weight.
        - travel_plan_wants: all weights = 1.0 (equal)
        - general_wants/learned_wants: actual parsed weights from weights_col
    """
    tags_str = str(row.get(wants_col, ""))
    if not tags_str or tags_str == "nan":
        return {}
    
    tags = tags_str.split("|")
    
    # Travel plan preferences: equal weights (no weights column in CSV)
    if wants_col == "travel_plan_wants":
        result = {}
        for tag in tags:
            tag = tag.strip()
            if tag:
                result[tag] = 1.0  # Equal weight for all travel plan tags
        return result
    
    # General wants and learned wants: parse actual weights
    if weights_col is None:
        # Fallback: equal weights if no weights column specified
        return {tag.strip(): 1.0 for tag in tags if tag.strip()}
    
    weights_str = str(row.get(weights_col, ""))
    weights = weights_str.split("|") if weights_str and weights_str != "nan" else []
    result = {}
    for i, tag in enumerate(tags):
        tag = tag.strip()
        if not tag:
            continue
        w = float(weights[i]) if i < len(weights) else 1.0
        result[tag] = w
    return result



def get_wants_fields(users_df: pd.DataFrame) -> List[str]:
    """Extract all wants_* columns from user dataframe (legacy support)."""
    return [col for col in users_df.columns if col.startswith("wants_")]


def get_tag_fields(pois_df: pd.DataFrame) -> List[str]:
    """Extract all tag_* columns from POI dataframe."""
    return [col for col in pois_df.columns if col.startswith("tag_")]


def get_cuisine_fields(pois_df: pd.DataFrame) -> List[str]:
    """Extract all cuisine_* columns from POI dataframe."""
    return [col for col in pois_df.columns if col.startswith("cuisine_")]


# ==========================================================
# Context Generation
# ==========================================================
WEATHER_CONDITIONS = ["Clear", "Clouds", "Rain", "Snow", "Fog"]
WEATHER_TEMPS = {
    "winter": (0, 10),
    "spring": (10, 18),
    "summer": (18, 28),
    "autumn": (8, 16),
}
# Context effect tunables to avoid any single factor dominating
WEATHER_OUTDOOR_PENALTY = 1.5  
WEATHER_INDOOR_BOOST = 0.8   

# ==========================================================
# Noise + Latent Taste Tunables (reduce determinism)
# ==========================================================
# Adds user-specific bias to ratings (hidden from model features)
USER_TASTE_STD = 0.05
# Adds stochasticity to contextual influence
CONTEXT_SCORE_NOISE_STD = 0.05
# Adds noise to the final rating
RATING_NOISE_STD = 0.05
# Adds light measurement noise to context features
CONTEXT_HOUR_JITTER_STD = 1.2
CONTEXT_TEMP_NOISE_STD = 1.5

# ==========================================================
# Stratified Sampling Configuration
# ==========================================================
# Target fraction of sampled interactions that should be with
# "relevant" POIs (at least one tag overlap with user preferences).
# This prevents the training set from being dominated by random
# mismatches and better reflects real recommender behavior where
# candidates are pre-filtered for relevance.
RELEVANT_SAMPLE_RATIO = 0.45


def generate_context(trip_date: datetime, season: str, city: str) -> Dict[str, Any]:
    """
    Generate a lightweight runtime context for a trip date and city.

    Parameters
    ----------
    trip_date : datetime
        Date/time of the trip (used to sample hour and season-dependent values).
    season : str
        Season name (one of 'winter','spring','summer','autumn').
    city : str
        City name (used to approximate event density heuristics).

    Returns
    -------
    dict
        Context dictionary containing `time_of_day`, `hour`, `temperature`,
        `weather_condition`, `event_count`, and `event_rank`.
    """
    # Sample hour based on survey active hours (Q3.2) if available
    if SURVEY and "active_hours" in SURVEY:
        time_periods = list(SURVEY["active_hours"].keys())
        probs = list(SURVEY["active_hours"].values())
        
        # Normalize probabilities
        prob_sum = sum(probs)
        if prob_sum > 0:
            probs = [p / prob_sum for p in probs]
        else:
            probs = [1.0 / len(probs)] * len(probs)
        
        # Sample time period
        time_period = np.random.choice(time_periods, p=probs)
        
        # Map to hour
        hour_map = {
            "6am–9am": random.randint(6, 9),
            "9am–12pm": random.randint(9, 12),
            "12pm–3pm": random.randint(12, 15),
            "3pm–6pm": random.randint(15, 18),
            "6pm–9pm": random.randint(18, 21),
            "9pm–12am": random.randint(21, 24),
            "After 12am": random.randint(0, 3)
        }
        hour = hour_map.get(time_period, random.randint(9, 18))
    else:
        hour = random.randint(6, 22)
    
    if hour < 12:
        time_of_day = "morning"
    elif hour < 17:
        time_of_day = "afternoon"
    else:
        time_of_day = "evening"

    temp_range = WEATHER_TEMPS[season]
    temperature = random.uniform(*temp_range)

    if season == "winter":
        weather_condition = random.choice(["Clear", "Clouds", "Snow", "Fog"])
    elif season == "summer":
        weather_condition = random.choice(["Clear", "Clouds", "Rain"])
    else:
        weather_condition = random.choice(WEATHER_CONDITIONS)

    if city in ["London", "Paris", "Berlin"]:
        event_count = random.randint(30, 80)
    else:
        event_count = random.randint(10, 40)

    event_rank = random.uniform(20, 50)

    return {
        "time_of_day": time_of_day,
        "hour": hour,
        "temperature": round(temperature, 1),
        "weather_condition": weather_condition,
        "event_count": event_count,
        "event_rank": round(event_rank, 2),
    }


def apply_context_noise(context: Dict[str, Any]) -> Dict[str, Any]:
    """
    Add light measurement noise to contextual features to reduce determinism.
    """
    # Hour jitter (recompute time_of_day for consistency)
    if CONTEXT_HOUR_JITTER_STD > 0 and "hour" in context:
        jitter = int(np.round(np.random.normal(0, CONTEXT_HOUR_JITTER_STD)))
        if jitter != 0:
            hour = int(np.clip(context["hour"] + jitter, 0, 23))
            context["hour"] = hour
            if hour < 12:
                context["time_of_day"] = "morning"
            elif hour < 17:
                context["time_of_day"] = "afternoon"
            else:
                context["time_of_day"] = "evening"

    # Temperature noise
    if CONTEXT_TEMP_NOISE_STD > 0 and "temperature" in context:
        context["temperature"] = round(
            float(context["temperature"] + np.random.normal(0, CONTEXT_TEMP_NOISE_STD)), 1
        )

    return context


# ==========================================================
# Preference Matching: wants_* → tag_* / cuisine_*
# ==========================================================
def calculate_preference_boost(
    trip_prefs: Dict[str, float], place: pd.Series, tag_fields: List[str], cuisine_fields: List[str]
) -> float:
    """
    Calculate preference boost using continuous preference strengths.

    Unlike the previous binary version, this function uses the *magnitude*
    of each preference (0.0-1.0) to weight matches, so a strong preference
    for museums (0.9) produces a larger boost than a weak one (0.3).

    Parameters
    ----------
    trip_prefs : dict
        Mapping of tag_name → continuous strength (0.0-1.0).
    place : pandas.Series
        POI row containing ``tag_*`` and ``cuisine_*`` indicator columns.
    tag_fields : list
        List of all ``tag_*`` column names present in the POI dataframe.
    cuisine_fields : list
        List of all ``cuisine_*`` column names present in the POI dataframe.

    Returns
    -------
    float
        Numeric boost; positive values favour the POI, negative values penalize it.
    """
    weighted_matches = 0.0
    total_weight = sum(trip_prefs.values())

    if total_weight < 0.01:
        return 0.0

    for tag_name, strength in trip_prefs.items():
        if strength < 0.05:
            continue

        has_match = False

        # 1. Direct tag match
        tag_col = f"tag_{tag_name}"
        if tag_col in tag_fields and place.get(tag_col, 0) == 1:
            has_match = True

        # 2. Cuisine match
        elif tag_name in CUISINE_KEYWORDS:
            cuisine_col = f"cuisine_{tag_name}"
            if cuisine_col in cuisine_fields and place.get(cuisine_col, 0) == 1:
                has_match = True

        # 3. Semantic mapping
        elif tag_name in SEMANTIC_MAP:
            for category in SEMANTIC_MAP[tag_name]:
                category_col = f"tag_{category}"
                if category_col in tag_fields and place.get(category_col, 0) == 1:
                    has_match = True
                    break

        # 4. Category groups
        elif tag_name in ["outdoor", "indoor", "cultural", "historic", "social",
                          "entertainment", "recreation", "nature", "food", "dining",
                          "nightlife", "shopping", "accommodation", "lodging",
                          "attraction", "sports"]:
            category_col = f"tag_{tag_name}"
            if category_col in tag_fields and place.get(category_col, 0) == 1:
                has_match = True

        if has_match:
            weighted_matches += strength

    match_ratio = weighted_matches / total_weight if total_weight > 0 else 0.0

    if match_ratio >= 0.7:
        boost = 1.5
    elif match_ratio >= 0.3:
        boost = 0.3 + (match_ratio * 1.2)
    elif match_ratio > 0:
        boost = match_ratio * 0.3
    else:
        boost = -0.3

    return float(boost)


def place_matches_negative_tags(
    place: pd.Series,
    negative_tags: List[str],
    tag_fields: List[str],
    cuisine_fields: List[str],
) -> bool:
    """Check if POI contains any tags/cuisines the user dislikes."""
    if not negative_tags:
        return False

    for neg in negative_tags:
        neg = neg.strip()
        if not neg:
            continue

        tag_col = f"tag_{neg}"
        if tag_col in tag_fields and place.get(tag_col, 0) == 1:
            return True

        cuisine_col = f"cuisine_{neg}"
        if cuisine_col in cuisine_fields and place.get(cuisine_col, 0) == 1:
            return True

    return False


def calculate_context_adjustment(
    context: Dict[str, Any], place: pd.Series, season: str
) -> float:
    adjustment = 0.0
    category_str = str(place.get("category", "")).lower()

    # Weather effects
    if context["weather_condition"] in ["Rain", "Snow"]:
        if any(x in category_str for x in ["park", "zoo", "outdoor"]):
            adjustment -= 0.5
        if any(x in category_str for x in ["museum", "mall", "restaurant", "cafe"]):
            adjustment += 0.3

    # Time of day effects
    if context["time_of_day"] == "morning":
        if "cafe" in category_str or "bakery" in category_str:
            adjustment += 0.4
    elif context["time_of_day"] == "evening":
        if any(x in category_str for x in ["restaurant", "bar", "nightclub"]):
            adjustment += 0.4

    # Event effects
    if context["event_count"] > 50:
        if "park" in category_str or "cafe" in category_str:
            adjustment += 0.2

    return float(adjustment)


# ==========================================================
# Rating Generation with Fuzzy Logic (User + POI + Context + Trip Prefs)
# ==========================================================
def calculate_realistic_rating(
    user: pd.Series,
    place: pd.Series,
    distance_km: float,
    season: str,
    is_weekend: bool,
    tag_fields: List[str],
    cuisine_fields: List[str],
    trip_prefs: Dict[str, bool] | None = None,
    context: Dict[str, Any] | None = None,
    negative_tags: List[str] | None = None,
    user_taste_bias: float = 0.0,
) -> float:
    """
    Calculate realistic user rating using fuzzy logic with survey-calibrated uncertainty.
    
    Uses POI quality signals from deepfm_training_dataset:
    - popularity_score (base quality)
    - destination_quality (for attractions)
    - osm_completeness (data quality)
    - has_wikipedia, wikipedia_pageviews_log (credibility)
    
    Fuzzy Logic Approach:
    - Calculates tag_match_ratio (0-1): How well POI matches user preferences
    - Applies survey-calibrated penalties for disliked tags
    - Calculates poi_quality_score (0-1): Objective POI quality metrics
    - Calculates context_score (-1 to 1): Situational factors (weather, distance, season)
    - Passes to FuzzyRatingSystem/ProbabilisticRatingSystem for uncertainty handling
    """
    category_str = str(place.get("category", "")).lower()

    # ============================================
    # 1. Calculate POI Quality Score (0-1)
    # ============================================
    popularity = place.get("popularity_score", 0.5)
    poi_quality_score = 0.4 + (popularity * 0.6)  # Maps to 0.4-1.0 range
    
    # Apply popularity preference from survey (Q9.2)
    # Users who prefer popular destinations get higher scores for popular POIs
    if SURVEY and "destination_preference" in SURVEY:
        pop_pref = SURVEY["destination_preference"].get("popularity_preference", 0.5)
        # Adjust quality score based on preference
        # High pop_pref (1.0) → boost popular POIs more
        # Low pop_pref (0.0) → boost hidden gems (low popularity POIs)
        if pop_pref > 0.5:
            poi_quality_score += (popularity - 0.5) * (pop_pref - 0.5) * 0.2
        else:
            poi_quality_score += (0.5 - popularity) * (0.5 - pop_pref) * 0.2
    
    # Boost for destination attractions
    if place.get("is_destination_attraction", 0) == 1:
        dest_qual = place.get("destination_quality", 0)
        poi_quality_score += dest_qual * 0.15  # Capped boost
    
    # Data completeness adjustment
    osm_complete = place.get("osm_completeness", 0.5)
    if osm_complete > 0.7:
        poi_quality_score += 0.1
    elif osm_complete < 0.3:
        poi_quality_score -= 0.1
    
    # Wikipedia credibility boost
    has_wiki = place.get("has_wikipedia", 0) == 1
    wiki_pageviews = place.get("wikipedia_pageviews_avg", 0)
    if has_wiki and wiki_pageviews > 200:
        poi_quality_score += 0.15
    elif has_wiki and wiki_pageviews > 50:
        poi_quality_score += 0.08
    
    # Normalize to 0-1
    poi_quality_score = float(np.clip(poi_quality_score, 0, 1))
    
    # ============================================
    # 2. Calculate Tag Match Ratio (0-1)
    # ============================================
    tag_match_ratio = 0.5  # Neutral default
    has_trip_prefs = bool(trip_prefs and sum(trip_prefs.values()) > 0)
    pref_boost = 0.0

    if has_trip_prefs:
        pref_boost = calculate_preference_boost(
            trip_prefs, place, tag_fields, cuisine_fields
        )

        # Apply survey-calibrated tag match weight (Q8.1)
        tag_weight = get_tag_match_weight(SURVEY, default=0.5)

        # Apply trip style weight from survey (Q2.1) if available
        trip_style_boost = 1.0
        if SURVEY and "trip_style_weights" in SURVEY:
            for category, weight in SURVEY["trip_style_weights"].items():
                if category in category_str:
                    trip_style_boost = max(trip_style_boost, weight)

        # Apply POI ranking weight from survey (Q4.2) if available
        poi_ranking_boost = 1.0
        if SURVEY and "poi_category_rankings" in SURVEY:
            for category, weight in SURVEY["poi_category_rankings"].items():
                if category in category_str:
                    poi_ranking_boost = max(poi_ranking_boost, weight)
    else:
        tag_weight = trip_style_boost = poi_ranking_boost = 1.0

    negative_penalty_boost = 0.0
    if negative_tags and place_matches_negative_tags(
        place, negative_tags, tag_fields, cuisine_fields
    ):
        negative_penalty_boost = get_negative_tag_penalty(SURVEY, default=-0.5)

    total_boost = pref_boost + negative_penalty_boost

    if has_trip_prefs:
        weighted_boost = total_boost * tag_weight * trip_style_boost * poi_ranking_boost
        tag_match_ratio = 0.5 + (weighted_boost + 0.3) / 3.6
    else:
        tag_match_ratio = 0.5 + (total_boost * 0.2)

    tag_match_ratio = float(np.clip(tag_match_ratio, 0, 1))
    
    # ============================================
    # 3. Calculate Context Score (-1 to 1)
    # ============================================
    context_score = 0.0
    category_str = str(place.get("category", "")).lower()
    explore_radius = user["explore_radius_km"]
    
    # Distance penalty
    if distance_km < explore_radius * 0.3:
        context_score += 0.3
    elif distance_km > explore_radius * 1.2:
        context_score -= 0.6
    elif distance_km > explore_radius * 0.8:
        context_score -= 0.3
    
    # Weather effects (survey-calibrated)
    if context:
        if context["weather_condition"] in ["Rain", "Snow"]:
            if any(x in category_str for x in ["park", "outdoor", "zoo"]):
                weather_sens = get_weather_sensitivity(SURVEY, default=0.5)
                context_score -= weather_sens * WEATHER_OUTDOOR_PENALTY
            elif any(x in category_str for x in ["museum", "mall", "cafe"]):
                context_score += WEATHER_INDOOR_BOOST
        
        # Time of day effects
        if context["time_of_day"] == "morning":
            if "cafe" in category_str or "bakery" in category_str:
                context_score += 0.3
        elif context["time_of_day"] == "evening":
            if any(x in category_str for x in ["restaurant", "bar", "nightclub"]):
                context_score += 0.3
        
        # Event boost (survey-calibrated)
        if context["event_count"] > 50:
            if "park" in category_str or "cafe" in category_str:
                event_interest = get_event_boost(SURVEY, default=0.5)
                context_score += event_interest * 0.4
    
    # Seasonal effects
    seasonal_boost = 0.0
    for cat_type, mul in SEASONAL_PREFERENCES[season].items():
        if cat_type in category_str:
            seasonal_boost += (mul - 1.0) * 0.3
            break
    context_score += seasonal_boost
    
    # Weekend boost for nightlife
    if is_weekend and any(x in category_str for x in ["bar", "nightlife", "entertainment"]):
        context_score += 0.2
    
    # Add stochasticity to context influence
    if CONTEXT_SCORE_NOISE_STD > 0:
        context_score += np.random.normal(0, CONTEXT_SCORE_NOISE_STD)

    # Normalize context to -1 to 1
    context_score = float(np.clip(context_score, -1, 1))
    
    # ============================================
    # 4. Calculate Rating 
    # ============================================
    # Centre at 3.0 (middle of 1-5 scale)
    base_rating = 3.0

    # POI quality shifts the baseline (+/-1.5 stars)
    # quality 0.0 → -1.0, quality 0.5 → 0.0, quality 1.0 → +1.0
    quality_impact = (poi_quality_score - 0.5) * 2.0

    # Tag match is the STRONGEST signal (+/-2.0 stars)
    # ratio 0.0 → -2.0, ratio 0.5 → 0.0, ratio 1.0 → +2.0
    # This preserves raw conflicts: a mismatch genuinely hurts
    match_impact = (tag_match_ratio - 0.5) * 4.0

    # Context contributes moderately (+/-0.5 stars)
    context_impact = context_score * 1.0

    raw_rating = base_rating + quality_impact + match_impact + context_impact

    # Apply hidden user taste bias (single noise source, not exposed as feature)
    raw_rating += float(user_taste_bias)
    if RATING_NOISE_STD > 0:
        raw_rating += np.random.normal(0, RATING_NOISE_STD)

    # Round to nearest 0.5 and clamp to valid range
    rating = np.round(np.clip(raw_rating, 1.0, 5.0) * 2) / 2

    return float(rating)


# ==========================================================
# Stratified POI Sampling (relevance-biased mix)
# ==========================================================
def _weighted_sample(df: pd.DataFrame, n: int) -> pd.DataFrame:
    """Weighted sample with probability capping to avoid dominance."""
    if n <= 0:
        return df.iloc[:0]
    if n >= len(df):
        return df

    w = df["weight"].values.astype(np.float64).copy()
    w = np.clip(w, 1e-6, None)
    w /= w.sum()
    max_prob = (1.0 - 1e-6) / n
    for _ in range(20):
        if w.max() <= max_prob:
            break
        w = np.minimum(w, max_prob)
        w /= w.sum()
    df = df.copy()
    df["weight"] = w
    return df.sample(n=n, weights="weight", replace=False)


def stratified_sample_pois(
    nearby_places: pd.DataFrame,
    n_interactions: int,
) -> pd.DataFrame:
    """Sample POIs with stratification to ensure a healthy relevant/random mix.

    Splits nearby POIs into *relevant* (match_ratio > 0) and *non-relevant*
    pools, then draws ~RELEVANT_SAMPLE_RATIO from the relevant pool and the
    remainder from the non-relevant pool.  Falls back to plain weighted
    sampling when stratification is impossible (no match_ratio column,
    or one of the pools is empty).
    """
    if n_interactions >= len(nearby_places):
        return nearby_places

    has_match = "match_ratio" in nearby_places.columns
    if not has_match:
        return _weighted_sample(nearby_places, n_interactions)

    relevant = nearby_places[nearby_places["match_ratio"] > 0]
    non_relevant = nearby_places[nearby_places["match_ratio"] <= 0]

    if len(relevant) == 0 or len(non_relevant) == 0:
        return _weighted_sample(nearby_places, n_interactions)

    # Target counts
    n_relevant = max(1, int(round(n_interactions * RELEVANT_SAMPLE_RATIO)))
    n_random = n_interactions - n_relevant

    # Clamp to available pool sizes
    n_relevant = min(n_relevant, len(relevant))
    n_random = min(n_random, len(non_relevant))

    # If we have leftover slots (one pool was too small), give to the other
    remaining = n_interactions - (n_relevant + n_random)
    if remaining > 0:
        extra_relevant = min(remaining, len(relevant) - n_relevant)
        n_relevant += extra_relevant
        remaining -= extra_relevant
        if remaining > 0:
            n_random += min(remaining, len(non_relevant) - n_random)

    sampled_relevant = _weighted_sample(relevant, n_relevant)
    sampled_random = _weighted_sample(non_relevant, n_random)

    return pd.concat([sampled_relevant, sampled_random], ignore_index=False)


# ==========================================================
# Main Behavior Generation
# ==========================================================
def generate_realistic_behavior() -> pd.DataFrame:
    """Generate realistic user-POI interactions for DeepFM training.

    This version uses the per-plan architecture:
    - Users have global attributes (age, price_sensitivity, etc.)
    - Travel plans have per-trip interests (travel_plan_wants)
    - Interactions are generated per travel plan, not per user
    """

    # Load data
    print("\n" + "=" * 70)
    print("GENERATING DEEPFM TRAINING DATA (per-plan architecture)")
    print("=" * 70)

    users = pd.read_csv(USER_DATASET)
    places = pd.read_csv(POI_DATASET)

    # Load travel plans (new per-plan architecture)
    if TRAVEL_PLANS_DATASET.exists():
        travel_plans = pd.read_csv(TRAVEL_PLANS_DATASET)
        has_varlen = "travel_plan_wants" in travel_plans.columns
        print(f"[SUCCESS] Loaded {len(travel_plans)} travel plans")
    else:
        print("[WARNING] travel_plans.csv not found! Run generate_users_with_swipes.py first.")
        print("          Falling back to legacy user-based generation...")
        # Fallback: check if users have old format
        has_varlen = "onboarding_wants" in users.columns
        travel_plans = None

    has_legacy = any(col.startswith("wants_") for col in users.columns)
    if travel_plans is None and not has_varlen and not has_legacy:
        print("[WARNING] Users missing preference data! Run generate_users_with_swipes.py first.")
        print("          Generating fallback users without swipes...")
        users = generate_users_with_personas(n=len(users))
        users.to_csv(USER_DATASET, index=False)
        travel_plans = None
        has_varlen = False
        has_legacy = False

    # Clean POI data
    places = places.dropna(subset=["latitude", "longitude"]).reset_index(drop=True)
    print(f"\n[SUCCESS] Loaded {len(users)} users and {len(places)} POIs")

    if POI_CALIB:
        print(f"[SUCCESS] Using POI calibration from {POI_CALIB['total_pois']} real POIs")
    else:
        print("[WARNING] POI calibration not found - using POI features directly")

    # Dynamically extract feature columns
    TAG_FIELDS = get_tag_fields(places)
    CUISINE_FIELDS = get_cuisine_fields(places)

    print(f"\nFeature Analysis:")
    print(f"  Preference format: {'per-plan VarLen' if (travel_plans is not None and has_varlen) else 'legacy'}")
    print(f"  POI tag_* features: {len(TAG_FIELDS)}")
    print(f"  POI cuisine_* features: {len(CUISINE_FIELDS)}")

    # OPTIMIZATION: Pre-compute city coordinates lookup
    city_coords = {city: coords for city, coords in UK_CITIES.items()}

    poi_lat_rad = np.radians(places["latitude"].values)
    poi_lon_rad = np.radians(places["longitude"].values)

    category_series = places["category"].fillna("").str.lower()
    category_mask_cache: Dict[str, pd.Series] = {}

    def get_category_mask(keyword: str) -> pd.Series:
        key = keyword.lower()
        if key not in category_mask_cache:
            category_mask_cache[key] = category_series.str.contains(key, regex=False)
        return category_mask_cache[key]

    print("\n[PROGRESS] Generating interactions...")

    feedback_rows: List[Dict[str, Any]] = []
    start_date = datetime(2024, 9, 1)

    # Hidden per-user taste bias (not exposed in training features)
    user_taste_bias_map = {
        uid: float(np.random.normal(0, USER_TASTE_STD))
        for uid in users["user_id"].tolist()
    }

    # Per-user interaction accumulator for learned_wants computation
    user_interaction_rows: Dict[str, List[Dict[str, Any]]] = {}

    # ==================================================================
    # NEW: Per-plan iteration (if travel_plans available)
    # ==================================================================
    if travel_plans is not None:
        # Merge plans with user info
        plans_with_users = travel_plans.merge(users, on="user_id", how="left")
        print(f"  Processing {len(plans_with_users)} travel plans...")

        for idx, plan in plans_with_users.iterrows():
            uid = plan["user_id"]
            plan_id = plan["plan_id"]

            if uid not in user_interaction_rows:
                user_interaction_rows[uid] = []

            # Determine explore location (destination_city or home_city)
            destination_city = plan.get("destination_city", plan.get("home_city", "London"))
            if destination_city not in city_coords:
                destination_city = plan.get("home_city", "London")
            if destination_city not in city_coords:
                destination_city = "London"

            user_lat, user_lon = city_coords[destination_city]

            # Parse plan preferences (with fallback to general_wants for null plans)
            plan_prefs = parse_varlen_prefs(
                plan,
                wants_col="travel_plan_wants"
            )

            # Check if this is a null plan (empty travel_plan_wants)
            is_null_plan = plan.get("is_null_plan", False) or not plan_prefs
            using_general_wants = False

            if is_null_plan:
                # Fallback to user's general_wants
                plan_prefs = parse_varlen_prefs(
                    plan,  # plan has merged user info
                    wants_col="general_wants",
                    weights_col="general_weights"
                )
                using_general_wants = bool(plan_prefs)

            negative_tags = [
                tag.strip()
                for tag in str(plan.get("negative_wants", "")).split("|")
                if tag.strip()
            ]

            # Generate trip date
            trip_date = start_date + timedelta(days=random.randint(0, 180))
            season = get_season(trip_date)
            is_weekend = trip_date.weekday() >= 5
            context = generate_context(trip_date, season, destination_city)
            context = apply_context_noise(context)

            # VECTORIZED DISTANCE CALCULATION
            distances = compute_haversine_distances(
                user_lat, user_lon, poi_lat_rad, poi_lon_rad
            )

            # Filter by explore radius (from plan)
            explore_radius = plan.get("explore_radius_km", 50)
            nearby_mask = distances <= explore_radius * 1.5

            if not nearby_mask.any():
                continue

            nearby_places = places.loc[nearby_mask].copy()
            nearby_places["distance_km"] = distances[nearby_mask]

            # VECTORIZED WEIGHT CALCULATION
            # Use softer decay (divide by 2) to prevent extreme weight ratios
            denom = max(explore_radius, 1) * 2.0
            nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / denom)

            # Apply plan preferences boost
            if plan_prefs:
                wanted_tags = [t for t, s in plan_prefs.items() if s >= 0.05]
                wanted_tag_cols = [f"tag_{t}" for t in wanted_tags if f"tag_{t}" in TAG_FIELDS]
                wanted_cuisine_cols = [f"cuisine_{t}" for t in wanted_tags if f"cuisine_{t}" in CUISINE_FIELDS]

                if wanted_tag_cols or wanted_cuisine_cols:
                    all_wanted_cols = wanted_tag_cols + wanted_cuisine_cols
                    col_weights = []
                    for col in all_wanted_cols:
                        tag = col.replace("tag_", "").replace("cuisine_", "")
                        col_weights.append(plan_prefs.get(tag, 0.5))
                    col_weights_arr = np.array(col_weights)

                    match_vals = nearby_places[all_wanted_cols].values
                    weighted_match = (match_vals * col_weights_arr).sum(axis=1)
                    total_weight = col_weights_arr.sum()
                    match_ratio = weighted_match / max(total_weight, 0.01)
                    nearby_places["match_ratio"] = match_ratio

                    boost_multiplier = np.where(
                        match_ratio >= 0.7, 3.0,
                        np.where(match_ratio >= 0.3, 1.5 + match_ratio * 1.5,
                                 np.where(match_ratio > 0, 1.0 + match_ratio * 0.5, 1.0))
                    )
                    nearby_places["weight"] *= boost_multiplier

            # Sample interactions for this plan
            interactions_min = int(plan.get("interactions_per_trip_min", 8))
            interactions_max = int(plan.get("interactions_per_trip_max", 20))
            n_interactions = random.randint(interactions_min, interactions_max)
            n_interactions = min(n_interactions, len(nearby_places))

            sampled_places = stratified_sample_pois(
                nearby_places, n_interactions
            )
            # Generate ratings
            for _, place in sampled_places.iterrows():
                distance = float(place["distance_km"])

                rating = calculate_realistic_rating(
                    user=plan,  # plan has merged user info
                    place=place,
                    distance_km=distance,
                    season=season,
                    is_weekend=is_weekend,
                    tag_fields=TAG_FIELDS,
                    cuisine_fields=CUISINE_FIELDS,
                    trip_prefs=plan_prefs,
                    context=context,
                    negative_tags=negative_tags,
                    user_taste_bias=user_taste_bias_map.get(uid, 0.0),
                )

                row: Dict[str, Any] = {
                    "user_id": uid,
                    "plan_id": plan_id,
                    "poi_id": place["osm_id"],
                    "poi_name": place.get("name", ""),
                    "poi_category": place.get("category", ""),
                    "poi_city": place.get("city", ""),
                    "feedback_rating": rating,
                    "timestamp": trip_date.isoformat(),
                    "season": season,
                    "is_weekend": is_weekend,
                    "time_of_day": context["time_of_day"],
                    "hour": context["hour"],
                    "temperature": context["temperature"],
                    "weather_condition": context["weather_condition"],
                    "poi_popularity_score": place.get("popularity_score", 0),
                    "poi_distance_to_center": place.get("distance_to_center_km", 0),
                    "poi_density": place.get("poi_density", 0),
                    "poi_osm_completeness": place.get("osm_completeness", 0),
                    "poi_is_destination": place.get("is_destination_attraction", 0),
                    "poi_destination_quality": place.get("destination_quality", 0),
                    "poi_has_wikipedia": place.get("has_wikipedia", 0),
                    "poi_wikipedia_pageviews_log": place.get("wikipedia_pageviews_log", 0),
                    # Per-plan preferences (may be empty for null plans)
                    "travel_plan_wants": plan.get("travel_plan_wants", ""),
                    "negative_wants": plan.get("negative_wants", ""),
                    # User-level general preferences (fallback for null plans)
                    "general_wants": plan.get("general_wants", ""),
                    "general_weights": plan.get("general_weights", ""),
                    "is_null_plan": is_null_plan,
                    "using_general_wants": using_general_wants,
                    # POI VarLen tags
                    "poi_tags": "|".join([c.replace("tag_", "") for c in TAG_FIELDS if place.get(c, 0) == 1]),
                    "poi_tag_weights": "|".join(["1.0" for c in TAG_FIELDS if place.get(c, 0) == 1]),
                    "poi_cuisines": "|".join([c.replace("cuisine_", "") for c in CUISINE_FIELDS if place.get(c, 0) == 1]),
                    "poi_cuisine_weights": "|".join(["1.0" for c in CUISINE_FIELDS if place.get(c, 0) == 1]),
                }

                feedback_rows.append(row)
                user_interaction_rows[uid].append(len(feedback_rows) - 1)

            if (idx + 1) % 200 == 0:
                print(f"  Processed {idx + 1}/{len(plans_with_users)} plans... ({len(feedback_rows)} interactions)")

    else:
        # ==================================================================
        # LEGACY: Per-user iteration (fallback for old data format)
        # ==================================================================
        print("  Using legacy per-user iteration...")

        # Filter active users
        if "global_persona" in users.columns:
            persona_col = "global_persona"
        else:
            persona_col = "persona"

        users["is_active"] = users[persona_col].apply(
            lambda p: random.random() <= PERSONAS.get(p, {"trip_frequency": 0.5})["trip_frequency"]
        )
        active_users = users[users["is_active"]].copy()
        print(f"  Active users: {len(active_users)} / {len(users)}")

        for idx, user in active_users.iterrows():
            uid = user["user_id"]
            user_interaction_rows[uid] = []

            # Get persona config
            persona_name = user.get(persona_col, "local_explorer")
            persona = PERSONAS.get(persona_name, PERSONAS.get("local_explorer", {"interactions_per_trip": (8, 15), "preferred_categories": []}))

            user_lat, user_lon = city_coords.get(user["home_city"], (51.5074, -0.1278))
            negative_tags = [
                tag.strip()
                for tag in str(user.get("negative_wants", "")).split("|")
                if tag.strip()
            ]

            # Parse legacy onboarding preferences
            if "onboarding_wants" in user.index:
                onboarding_prefs = parse_varlen_prefs(
                    user,
                    wants_col="onboarding_wants",
                    weights_col="onboarding_weights" # needs to be removed
                )
            else:
                onboarding_prefs = {
                    col.replace("wants_", ""): 1.0
                    for col in users.columns
                    if col.startswith("wants_") and user.get(col, 0) == 1
                }

            # Pre-generate all trips for this user
            num_trips = random.randint(1, 4)

            for _ in range(num_trips):
                trip_date = start_date + timedelta(days=random.randint(0, 180))
                season = get_season(trip_date)
                is_weekend = trip_date.weekday() >= 5
                trip_prefs = onboarding_prefs
                context = generate_context(trip_date, season, user["home_city"])
                context = apply_context_noise(context)

                # VECTORIZED DISTANCE CALCULATION
                distances = compute_haversine_distances(
                    user_lat, user_lon, poi_lat_rad, poi_lon_rad
                )

                explore_radius = user.get("explore_radius_km", 50)
                nearby_mask = distances <= explore_radius * 1.5

                if not nearby_mask.any():
                    continue

                nearby_places = places.loc[nearby_mask].copy()
                nearby_places["distance_km"] = distances[nearby_mask]
                # Use softer decay (divide by 2) to prevent extreme weight ratios
                denom = max(explore_radius, 1) * 2.0
                nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / denom)

                # Trip preferences boost
                if trip_prefs:
                    wanted_tags = [t for t, s in trip_prefs.items() if s >= 0.05]
                    wanted_tag_cols = [f"tag_{t}" for t in wanted_tags if f"tag_{t}" in TAG_FIELDS]
                    wanted_cuisine_cols = [f"cuisine_{t}" for t in wanted_tags if f"cuisine_{t}" in CUISINE_FIELDS]

                    if wanted_tag_cols or wanted_cuisine_cols:
                        all_wanted_cols = wanted_tag_cols + wanted_cuisine_cols
                        col_weights = [trip_prefs.get(c.replace("tag_", "").replace("cuisine_", ""), 0.5) for c in all_wanted_cols]
                        col_weights_arr = np.array(col_weights)
                        match_vals = nearby_places[all_wanted_cols].values
                        weighted_match = (match_vals * col_weights_arr).sum(axis=1)
                        match_ratio = weighted_match / max(col_weights_arr.sum(), 0.01)
                        nearby_places["match_ratio"] = match_ratio
                        boost_multiplier = np.where(match_ratio >= 0.7, 3.0,
                                                    np.where(match_ratio >= 0.3, 1.5 + match_ratio * 1.5,
                                                             np.where(match_ratio > 0, 1.0 + match_ratio * 0.5, 1.0)))
                        nearby_places["weight"] *= boost_multiplier

                # Sample places
                n_interactions = random.randint(*persona.get("interactions_per_trip", (8, 15)))
                n_interactions = min(n_interactions, len(nearby_places))
                sampled_places = stratified_sample_pois(
                    nearby_places, n_interactions
                )
                # Generate ratings
                for _, place in sampled_places.iterrows():
                    distance = float(place["distance_km"])
                    rating = calculate_realistic_rating(
                        user=user, place=place, distance_km=distance,
                        season=season, is_weekend=is_weekend,
                        tag_fields=TAG_FIELDS, cuisine_fields=CUISINE_FIELDS,
                        trip_prefs=trip_prefs, context=context,
                        negative_tags=negative_tags,
                        user_taste_bias=user_taste_bias_map.get(uid, 0.0),
                    )

                    row: Dict[str, Any] = {
                        "user_id": uid,
                        "poi_id": place["osm_id"],
                        "poi_name": place.get("name", ""),
                        "poi_category": place.get("category", ""),
                        "poi_city": place.get("city", ""),
                        "feedback_rating": rating,
                        "timestamp": trip_date.isoformat(),
                        "season": season,
                        "is_weekend": is_weekend,
                        "time_of_day": context["time_of_day"],
                        "hour": context["hour"],
                        "temperature": context["temperature"],
                        "weather_condition": context["weather_condition"],
                        "poi_popularity_score": place.get("popularity_score", 0),
                        "poi_distance_to_center": place.get("distance_to_center_km", 0),
                        "poi_density": place.get("poi_density", 0),
                        "poi_osm_completeness": place.get("osm_completeness", 0),
                        "poi_is_destination": place.get("is_destination_attraction", 0),
                        "poi_destination_quality": place.get("destination_quality", 0),
                        "poi_has_wikipedia": place.get("has_wikipedia", 0),
                        "poi_wikipedia_pageviews_log": place.get("wikipedia_pageviews_log", 0),
                        # Legacy: use onboarding_wants renamed to travel_plan_wants
                        "travel_plan_wants": user.get("onboarding_wants", ""),
                        "negative_wants": user.get("negative_wants", ""),
                        "poi_tags": "|".join([c.replace("tag_", "") for c in TAG_FIELDS if place.get(c, 0) == 1]),
                        "poi_tag_weights": "|".join(["1.0" for c in TAG_FIELDS if place.get(c, 0) == 1]),
                        "poi_cuisines": "|".join([c.replace("cuisine_", "") for c in CUISINE_FIELDS if place.get(c, 0) == 1]),
                        "poi_cuisine_weights": "|".join(["1.0" for c in CUISINE_FIELDS if place.get(c, 0) == 1]),
                    }
                    feedback_rows.append(row)
                    user_interaction_rows[uid].append(len(feedback_rows) - 1)

            if (idx + 1) % 100 == 0:
                print(f"  Processed {idx + 1}/{len(active_users)} users... ({len(feedback_rows)} interactions)")

    # ==========================================================
    # Compute learned_wants per user from their interactions
    # ==========================================================
    print("\n[PROGRESS] Computing learned_wants from interaction patterns...")

    for uid, row_indices in user_interaction_rows.items():
        if not row_indices:
            # No interactions — leave learned_wants empty
            for ri in row_indices:
                feedback_rows[ri]["learned_wants"] = ""
                feedback_rows[ri]["learned_weights"] = ""
            continue

        # Accumulate tag-level evidence from this user's interactions
        # Weight each POI's tags by the rating the user gave it
        tag_evidence: Dict[str, float] = {}
        tag_counts: Dict[str, int] = {}

        for ri in row_indices:
            r = feedback_rows[ri]
            rating = r["feedback_rating"]
            # Only learn from interactions with moderate-to-high engagement
            if rating < 2.5:
                continue

            # Rating-based weight: higher ratings = stronger signal
            signal = (rating - 2.5) / 2.5  # 0.0 at 2.5, 1.0 at 5.0

            # Learn from POI tags the user engaged with
            poi_tags_str = r.get("poi_tags", "")
            if poi_tags_str:
                for tag in poi_tags_str.split("|"):
                    tag = tag.strip()
                    if not tag:
                        continue
                    tag_evidence[tag] = tag_evidence.get(tag, 0.0) + signal
                    tag_counts[tag] = tag_counts.get(tag, 0) + 1

            # Learn from POI cuisines too
            poi_cuisines_str = r.get("poi_cuisines", "")
            if poi_cuisines_str:
                for cuisine in poi_cuisines_str.split("|"):
                    cuisine = cuisine.strip()
                    if not cuisine:
                        continue
                    tag_evidence[cuisine] = tag_evidence.get(cuisine, 0.0) + signal
                    tag_counts[cuisine] = tag_counts.get(cuisine, 0) + 1

        if not tag_evidence:
            for ri in row_indices:
                feedback_rows[ri]["learned_wants"] = ""
                feedback_rows[ri]["learned_weights"] = ""
            continue

        # Normalize: average signal per tag, then scale to 0-1
        learned = {}
        for tag, total_signal in tag_evidence.items():
            count = tag_counts[tag]
            avg_signal = total_signal / count
            # Frequency bonus: tags seen more often get a small boost
            freq_bonus = min(count / 5.0, 1.0) * 0.2
            learned[tag] = float(np.clip(avg_signal + freq_bonus, 0.05, 1.0))

        # Only keep tags in the vocabulary (filter out unknown tags)
        learned = {t: w for t, w in learned.items() if t in WANTS_VOCAB}

        # Add noise so learned_wants naturally diverge from onboarding
        for tag in learned:
            learned[tag] = float(np.clip(
                learned[tag] + np.random.normal(0, 0.08), 0.05, 1.0
            ))

        # Sort by weight descending, keep top tags
        sorted_learned = sorted(learned.items(), key=lambda x: -x[1])
        max_learned = min(len(sorted_learned), 25)  # Cap at 25 tags
        sorted_learned = sorted_learned[:max_learned]

        learned_tags_str = "|".join(t for t, _ in sorted_learned)
        learned_weights_str = "|".join(f"{w:.4f}" for _, w in sorted_learned)

        for ri in row_indices:
            feedback_rows[ri]["learned_wants"] = learned_tags_str
            feedback_rows[ri]["learned_weights"] = learned_weights_str

    # Save feedback
    feedback_df = pd.DataFrame(feedback_rows)
    feedback_df.to_csv(OUTPUT_FEEDBACK, index=False)

    print(f"\n" + "=" * 70)
    print("TRAINING DATA GENERATION COMPLETE")
    print("=" * 70)
    print(f"\nDataset Statistics:")
    print(f"  Total interactions: {len(feedback_df):,}")
    print(f"  Unique users: {feedback_df['user_id'].nunique()}")
    print(f"  Unique POIs: {feedback_df['poi_id'].nunique()}")
    print(f"  Avg interactions per user: {len(feedback_df) / feedback_df['user_id'].nunique():.1f}")
    
    print(f"\nRating Metrics:")
    print(f"  Avg rating: {feedback_df['feedback_rating'].mean():.2f}")
    print(f"  Rating std: {feedback_df['feedback_rating'].std():.2f}")
    
    print(f"\nPOI Quality Distribution:")
    print(f"  Avg POI popularity: {feedback_df['poi_popularity_score'].mean():.3f}")
    print(f"  Destination POIs: {(feedback_df['poi_is_destination'] == 1).sum()} ({(feedback_df['poi_is_destination'] == 1).mean():.1%})")
    print(f"  POIs with Wikipedia: {(feedback_df['poi_has_wikipedia'] == 1).sum()} ({(feedback_df['poi_has_wikipedia'] == 1).mean():.1%})")
    
    print(f"\nCities:")
    print(feedback_df["poi_city"].value_counts().head(5))
    
    print(f"\nOutput File: {OUTPUT_FEEDBACK}")
    print(f"  Total columns: {len(feedback_df.columns)}")
    print(f"  VarLen preference columns: onboarding_wants, learned_wants, poi_tags, poi_cuisines")
    n_with_learned = (feedback_df["learned_wants"].str.len() > 0).sum()
    print(f"  Rows with learned_wants: {n_with_learned:,} ({n_with_learned / len(feedback_df):.1%})")

    # Null plan statistics
    if "is_null_plan" in feedback_df.columns:
        n_null = feedback_df["is_null_plan"].sum()
        print(f"\nNull Plan Statistics:")
        print(f"  Interactions from null plans: {n_null:,} ({n_null / len(feedback_df):.1%})")
    if "using_general_wants" in feedback_df.columns:
        n_general = feedback_df["using_general_wants"].sum()
        print(f"  Using general_wants fallback: {n_general:,} ({n_general / len(feedback_df):.1%})")

    print("\n" + "=" * 70)

    return feedback_df


# ==========================================================
# Entrypoint
# ==========================================================
if __name__ == "__main__":
    feedback_df = generate_realistic_behavior()

    print("\n[SUCCESS] DeepFM training data generation complete!")
    print(f"          Output: {OUTPUT_FEEDBACK}")
    print("\nNext Steps:")
    print("  1. Review feedback.csv for data quality")
    print("  2. Run DeepFM training: python model/deepfm_train.py")
    print("  3. Evaluate model performance")
    print("\n" + "=" * 70)