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

# Survey calibration imports (relative to this file)
import sys
from pathlib import Path
current_dir = Path(__file__).parent
sys.path.insert(0, str(current_dir))

from calibration import load_survey
from fuzzy_rating import create_rating_system
from calibration.load_survey import (
    get_tag_match_weight,
    get_negative_tag_penalty,
    get_weather_sensitivity,
    get_event_boost,
    sample_dwell_time,
    get_trip_style_weight,
    get_poi_ranking_weight,
    get_min_acceptable_rating,
    get_popularity_preference,
    get_preferred_time_periods,
    get_exploration_radius,
    get_review_check_probability,
)

# Geopy for distance calculations
try:
    from geopy.distance import geodesic
except ImportError:
    print("[ERROR] geopy not installed. Install with: pip install geopy")
    raise

EARTH_RADIUS_KM = 6371.0

# ==========================================================
# Path Setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

# Input files
POI_DATASET = PROCESSED_DIR / "deepfm_training_dataset.csv"  # POI data with tag_* features
USER_DATASET = PROCESSED_DIR / "users.csv"  # User data with wants_* features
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

SURVEY_MIN_ACCEPTABLE_RATING = (
    get_min_acceptable_rating(SURVEY, default=3.5) if SURVEY else 3.5
)
SURVEY_REVIEW_PROBABILITY = (
    get_review_check_probability(SURVEY, default=0.75) if SURVEY else 0.75
)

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
# Fuzzy/Probabilistic Rating System
# ==========================================================
RATING_SYSTEM = create_rating_system(SURVEY)
if SURVEY:
    print("[INFO] Using fuzzy/probabilistic rating system with survey calibration")
else:
    print("[INFO] Using default fuzzy/probabilistic rating system (no survey data)")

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
        return round(random.uniform(3.5, 4.5), 1)

    category_clean = str(category).lower().strip()
    rating_stats = POI_CALIB.get("rating_distributions", {})

    if category_clean in rating_stats:
        mean, std = rating_stats[category_clean]
    else:
        mean, std = rating_stats.get("_global", (4.0, 0.5))

    rating = np.random.normal(mean, std)
    return round(float(np.clip(rating, 1.0, 5.0)), 1)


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
# CLICKSTREAM (Survey-Calibrated)
# ==========================================================
def generate_clickstream_data(
    rating: float, booked: bool, review_count: int
) -> Dict[str, Any]:
    """
    Produce clickstream-style engagement metrics for a single user-POI interaction.

    This models app-level behaviors such as whether a user inspects reviews,
    how long they spend in the app `dwell_time_seconds`, and whether they
    complete a booking flow.

    Parameters
    ----------
    rating : float
        Predicted or sampled POI rating (1.0 - 5.0).
    booked : bool
        Whether the user proceeds to book the POI.
    review_count : int
        Number of reviews for the POI (used to modify dwell time).

    Returns
    -------
    dict
        Dictionary with keys: `dwell_time_seconds`, `clicked`, `booked`,
        `review_count`, and `checked_reviews`.
    """
    # Determine interest level based on rating
    if rating >= 4.5:
        interest_level = "very_interested"
    elif rating >= 3.5:
        interest_level = "somewhat_interested"
    else:
        interest_level = "not_interested"
    
    # Sample dwell time from survey (Q6.1)
    base_dwell = sample_dwell_time(SURVEY, interest_level)

    # Determine if the user actually checks reviews (Q6.2)
    checked_reviews = random.random() < SURVEY_REVIEW_PROBABILITY

    # Adjust for reviews (more reviews = more reading time)
    if checked_reviews:
        if review_count > 200:
            base_dwell += random.randint(15, 30)
        elif review_count > 50:
            base_dwell += random.randint(5, 15)
    else:
        base_dwell = max(5, base_dwell - random.randint(5, 15))
    
    # Booking requires form interaction
    if booked:
        base_dwell += random.randint(30, 90)
    
    return {
        "dwell_time_seconds": base_dwell,
        "clicked": True,
        "booked": booked,
        "review_count": review_count,
        "checked_reviews": checked_reviews,
    }


# ==========================================================
# Feature Extraction Helpers
# ==========================================================
def get_wants_fields(users_df: pd.DataFrame) -> List[str]:
    """Extract all wants_* columns from user dataframe."""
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


# ==========================================================
# Preference Matching: wants_* → tag_* / cuisine_*
# ==========================================================
def calculate_preference_boost(
    trip_prefs: Dict[str, bool], place: pd.Series, tag_fields: List[str], cuisine_fields: List[str]
) -> float:
    """
    Calculate preference boost by matching user wants_* with POI tag_* and cuisine_* features.

    Uses a semantic mapping to relate specific user wants (e.g. `wants_cafe`)
    to high-level POI tag columns (e.g. `tag_food`, `tag_social`). The function
    counts matched wants and returns a scalar boost that downstream rating
    logic uses to adjust predicted ratings.

    Parameters
    ----------
    trip_prefs : dict
        Mapping of `wants_*` flags from the user profile (True/False values).
    place : pandas.Series
        POI row containing `tag_*` and `cuisine_*` indicator columns.
    tag_fields : list
        List of all `tag_*` column names present in the POI dataframe.
    cuisine_fields : list
        List of all `cuisine_*` column names present in the POI dataframe.

    Returns
    -------
    float
        Numeric boost; positive values favour the POI, negative values penalize it.
    """
    # COMPREHENSIVE SEMANTIC MAPPING: specific venue types → high-level categories
    # Maps user wants_* preferences to POI tag_* features using OSM taxonomy
    SEMANTIC_MAP = {
        # Food & Dining - Casual & Quick Service
        "cafe": ["cafe", "food", "social", "casual_dining", "quick_service", "coffee"],
        "coffee": ["cafe", "coffee", "food", "quick_service", "social"],
        "bakery": ["bakery", "food", "quick_service", "casual_dining", "take_away"],
        "fast_food": ["fast_food", "food", "quick_service", "take_away"],
        "ice_cream": ["ice_cream", "food", "quick_service", "casual_dining", "take_away", "sweet"],
        "patisserie": ["patisserie", "bakery", "food", "quick_service", "casual_dining", "sweet"],
        "confectionery": ["confectionery", "food", "shopping", "quick_service", "sweet"],
        "tea": ["tea", "cafe", "food", "social", "casual_dining"],
        
        # Food & Dining - Restaurants & Specialty
        "restaurant": ["restaurant", "food", "dining", "social", "casual_dining"],
        "deli": ["deli", "food", "quick_service", "shopping", "take_away"],
        "seafood": ["seafood", "restaurant", "food", "dining"],
        "cheese": ["cheese", "food", "shopping", "deli"],
        
        # Nightlife & Social
        "bar": ["bar", "nightlife", "social", "entertainment"],
        "pub": ["pub", "nightlife", "social", "food", "casual_dining"],
        "nightclub": ["nightclub", "nightlife", "entertainment", "social"],
        
        # Cultural & Historic - Museums & Galleries
        "museum": ["museum", "cultural", "historic", "indoor", "art", "attraction"],
        "art_gallery": ["art_gallery", "gallery", "art", "cultural", "indoor", "attraction"],
        "gallery": ["gallery", "art_gallery", "art", "cultural", "indoor"],
        "art": ["art", "gallery", "art_gallery", "cultural", "museum"],
        
        # Cultural & Historic - Entertainment Venues
        "theatre": ["theatre", "entertainment", "cultural", "indoor", "attraction"],
        "theater": ["theatre", "entertainment", "cultural", "indoor", "attraction"],
        "cinema": ["cinema", "entertainment", "indoor", "social"],
        "arts_centre": ["arts_centre", "cultural", "entertainment", "indoor", "art"],
        
        # Cultural & Historic - Educational & Information
        "library": ["library", "cultural", "indoor", "attraction"],
        "university": ["university", "cultural", "historic", "attraction"],
        "college": ["college", "cultural", "attraction"],
        
        # Cultural & Historic - Religious & Historic Sites
        "church": ["church", "place_of_worship", "historic", "cultural", "indoor", "attraction"],
        "place_of_worship": ["place_of_worship", "historic", "cultural", "indoor"],
        "castle": ["castle", "historic", "attraction", "cultural", "museum"],
        "monument": ["monument", "historic", "attraction", "outdoor"],
        "memorial": ["memorial", "historic", "attraction", "outdoor"],
        "archaeological_site": ["archaeological_site", "historic", "attraction", "outdoor", "cultural"],
        "ruins": ["ruins", "historic", "attraction", "outdoor"],
        "stately_home": ["stately_home", "historic", "attraction", "cultural"],
        "manor": ["manor", "historic", "attraction", "cultural"],
        "townhall": ["townhall", "historic", "cultural", "attraction"],
        "courthouse": ["courthouse", "historic", "cultural"],
        "windmill": ["windmill", "historic", "attraction", "outdoor"],
        "dovecote": ["dovecote", "historic", "attraction"],
        "folly": ["folly", "historic", "attraction", "outdoor"],
        "locomotive": ["locomotive", "historic", "attraction", "museum"],
        "ship": ["ship", "historic", "attraction", "museum"],
        "aircraft": ["aircraft", "historic", "attraction", "museum"],
        "tomb": ["tomb", "historic", "attraction"],
        "optical_telegraph": ["optical_telegraph", "historic", "attraction"],
        "technical_monument": ["technical_monument", "historic", "attraction", "museum"],
        
        # Recreation & Nature - Outdoor Spaces
        "park": ["park", "outdoor", "nature", "recreation", "family"],
        "garden": ["garden", "nature", "outdoor", "recreation", "scenic"],
        "playground": ["playground", "outdoor", "recreation", "family"],
        "viewpoint": ["viewpoint", "outdoor", "scenic", "nature", "attraction"],
        
        # Recreation & Sports
        "sports_centre": ["sports_centre", "sports", "recreation", "indoor", "fitness_centre"],
        "fitness_centre": ["fitness_centre", "sports_centre", "sports", "recreation", "indoor"],
        "stadium": ["stadium", "sports", "entertainment", "outdoor", "attraction"],
        "golf_course": ["golf_course", "sports", "outdoor", "recreation"],
        "swimming_pool": ["swimming_pool", "sports", "recreation", "indoor", "family"],
        "social_club": ["social_club", "social", "recreation"],
        "Civil_Service_Sports_Ground": ["sports", "recreation", "outdoor"],
        
        # Attractions & Entertainment
        "attraction": ["attraction", "entertainment"],
        "zoo": ["zoo", "attraction", "family", "outdoor", "nature"],
        "aquarium": ["aquarium", "attraction", "entertainment", "indoor", "family"],
        "theme_park": ["theme_park", "attraction", "entertainment", "outdoor", "family", "recreation"],
        "amusement_arcade": ["amusement_arcade", "entertainment", "indoor", "recreation"],
        "casino": ["casino", "entertainment", "nightlife", "indoor"],
        
        # Accommodation
        "hotel": ["hotel", "accommodation"],
        "hostel": ["hostel", "accommodation"],
        "guest_house": ["guest_house", "accommodation", "hotel"],
        "apartment": ["apartment", "accommodation"],
        "room": ["room", "accommodation"],
        "house": ["house", "accommodation"],
        
        # Shopping - General
        "mall": ["mall", "shopping", "indoor"],
        "market": ["market", "shopping", "outdoor", "food"],
        "marketplace": ["marketplace", "market", "shopping", "outdoor"],
        "department_store": ["department_store", "shopping", "indoor"],
        
        # Shopping - Specialty Stores
        "books": ["books", "shopping", "cultural", "indoor"],
        "florist": ["florist", "shopping", "indoor", "nature"],
        "gift": ["gift", "shopping", "indoor"],
        "shoes": ["shoes", "shopping", "indoor", "clothes"],
        "clothes": ["clothes", "shopping", "indoor"],
        "camera": ["camera", "shopping", "indoor"],
        "wine": ["wine", "shopping", "indoor", "food"],
        
        # Venues & Event Spaces
        "conference_centre": ["conference_centre", "indoor"],
        "exhibition_centre": ["exhibition_centre", "indoor", "cultural", "entertainment"],
        "studio": ["studio", "indoor", "art", "entertainment"],
        
        # Waterfront
        "marina": ["marina", "outdoor", "scenic", "recreation"],
        
        # Misc / Catch-all
        "building": ["building", "attraction"],
        "yes": ["attraction"],  # Generic OSM tag
        "video;music": ["entertainment", "indoor", "cinema"],
        
        # High-level semantic categories (for direct matching)
        "outdoor": ["park", "nature", "recreation", "outdoor", "scenic", "garden"],
        "indoor": ["museum", "gallery", "cultural", "indoor", "shopping"],
        "cultural": ["museum", "gallery", "art", "cultural", "historic", "theatre", "library"],
        "historic": ["historic", "museum", "cultural", "attraction", "monument"],
        "social": ["cafe", "bar", "pub", "social", "restaurant", "nightlife"],
        "entertainment": ["cinema", "theatre", "nightclub", "entertainment", "attraction"],
        "recreation": ["park", "sports", "recreation", "outdoor", "fitness_centre"],
        "nature": ["park", "garden", "nature", "outdoor", "scenic", "zoo"],
        "food": ["restaurant", "cafe", "food", "dining", "casual_dining", "quick_service"],
        "dining": ["restaurant", "food", "dining", "casual_dining"],
        "nightlife": ["bar", "pub", "nightclub", "nightlife", "social"],
        "shopping": ["mall", "market", "shopping", "department_store"],
        "accommodation": ["hotel", "hostel", "guest_house", "accommodation"],
        "family": ["park", "zoo", "aquarium", "theme_park", "family", "playground"],
        "scenic": ["viewpoint", "park", "garden", "nature", "scenic", "outdoor"],
        "sports": ["sports_centre", "stadium", "golf_course", "swimming_pool", "sports", "fitness_centre"],
        "attraction": ["museum", "castle", "zoo", "aquarium", "attraction", "monument"],
    }
    
    matches = 0
    total_wants = sum(1 for v in trip_prefs.values() if v)
    
    if total_wants == 0:
        return 0.0  # No preferences = neutral

    for wants_key, wanted in trip_prefs.items():
        if not wanted:
            continue
            
        # Extract tag name: wants_cafe → cafe
        tag_name = wants_key.replace("wants_", "")
        
        has_match = False
        
        # 1. Check direct tag match (wants_museum → tag_museum)
        tag_col = f"tag_{tag_name}"
        if tag_col in tag_fields and place.get(tag_col, 0) == 1:
            has_match = True
        
        # 2. Check cuisine match (wants_italian → cuisine_italian)
        elif tag_name in ["italian", "chinese", "indian", "japanese", "mexican", "french", 
                          "pizza", "burger", "asian", "thai", "greek", "spanish", "turkish",
                          "vietnamese", "korean", "american", "british", "mediterranean",
                          "vegan", "vegetarian", "seafood", "steakhouse", "sushi"]:
            cuisine_col = f"cuisine_{tag_name}"
            if cuisine_col in cuisine_fields and place.get(cuisine_col, 0) == 1:
                has_match = True
        
        # 3. Check semantic mapping (wants_cafe → tag_food, tag_social, etc.)
        elif tag_name in SEMANTIC_MAP:
            for category in SEMANTIC_MAP[tag_name]:
                category_col = f"tag_{category}"
                if category_col in tag_fields and place.get(category_col, 0) == 1:
                    has_match = True
                    break
        
        # 4. Check category groups (e.g., wants_outdoor → tag_outdoor, tag_nature, tag_park)
        elif tag_name in ["outdoor", "indoor", "cultural", "historic", "social", "entertainment",
                          "recreation", "nature", "food", "dining", "nightlife", "shopping",
                          "accommodation", "lodging", "attraction", "sports"]:
            # These are high-level categories - check direct match
            category_col = f"tag_{tag_name}"
            if category_col in tag_fields and place.get(category_col, 0) == 1:
                has_match = True
            
        if has_match:
            matches += 1
    
    # Calculate match ratio
    match_ratio = matches / total_wants if total_wants > 0 else 0.0
    
    # FIXED: Softer penalties to avoid 25% of ratings being 1.0 stars
    # Boost: strong match = +1.5, partial match = +0.3 to +1.0, no match = -0.3
    if match_ratio >= 0.7:
        boost = 1.5  # Strong match (reduced from 2.0)
    elif match_ratio >= 0.3:
        boost = 0.3 + (match_ratio * 1.2)  # Partial match
    elif match_ratio > 0:
        boost = match_ratio * 0.3  # Weak match
    else:
        boost = -0.3  # No match (reduced from -1.0 to prevent clipping)
    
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
        tag_match_ratio = (weighted_boost + 0.3) / 1.8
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
                context_score -= weather_sens * 0.8
            elif any(x in category_str for x in ["museum", "mall", "cafe"]):
                context_score += 0.2
        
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
    
    # Normalize context to -1 to 1
    context_score = float(np.clip(context_score, -1, 1))
    
    # ============================================
    # 4. Apply Fuzzy/Probabilistic Rating System
    # ============================================
    rating = RATING_SYSTEM.calculate_rating(
        tag_match_ratio=tag_match_ratio,
        poi_quality_score=poi_quality_score,
        context_score=context_score
    )
    
    return float(rating)


# ==========================================================
# Main Behavior Generation
# ==========================================================
def generate_realistic_behavior() -> pd.DataFrame:
    """Generate realistic user-POI interactions for DeepFM training."""
    
    # Load data
    print("\n" + "=" * 70)
    print("GENERATING DEEPFM TRAINING DATA")
    print("=" * 70)
    
    users = pd.read_csv(USER_DATASET)
    places = pd.read_csv(POI_DATASET)

    # Check if users have swipe preferences
    if "swiped_tags" not in users.columns:
        print("[WARNING] Users missing swipe data! Run generate_users_with_swipes.py first.")
        print("          Generating fallback users without swipes...")
        users = generate_users_with_personas(n=len(users))
        users.to_csv(USER_DATASET, index=False)

    # Clean POI data
    places = places.dropna(subset=["latitude", "longitude"]).reset_index(drop=True)
    print(f"\n[SUCCESS] Loaded {len(users)} users and {len(places)} POIs")
    
    if POI_CALIB:
        print(f"[SUCCESS] Using POI calibration from {POI_CALIB['total_pois']} real POIs")
    else:
        print("[WARNING] POI calibration not found - using POI features directly")

    # Dynamically extract feature columns
    WANTS_FIELDS = get_wants_fields(users)
    TAG_FIELDS = get_tag_fields(places)
    CUISINE_FIELDS = get_cuisine_fields(places)
    
    print(f"\nFeature Analysis:")
    print(f"  User wants_* features: {len(WANTS_FIELDS)}")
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
    
    print("\n[PROGRESS] Generating interactions (optimized batch processing)...")
    
    feedback_rows: List[Dict[str, Any]] = []
    start_date = datetime(2024, 9, 1)
    
    # OPTIMIZATION: Filter active users upfront
    users["is_active"] = users["persona"].apply(
        lambda p: random.random() <= PERSONAS[p]["trip_frequency"]
    )
    active_users = users[users["is_active"]].copy()
    print(f"            Active users: {len(active_users)} / {len(users)}")

    for idx, user in active_users.iterrows():
        persona = PERSONAS[user["persona"]]
        user_lat, user_lon = city_coords[user["home_city"]]
        negative_tags = [
            tag.strip()
            for tag in str(user.get("negative_tags", "")).split("|")
            if tag.strip()
        ]
        
        # Pre-generate all trips for this user
        num_trips = random.randint(1, 4)
        
        for _ in range(num_trips):
            trip_date = start_date + timedelta(days=random.randint(0, 180))
            season = get_season(trip_date)
            is_weekend = trip_date.weekday() >= 5

            # Decide: trip planning (with preferences) vs general browsing
            is_trip_planning = random.random() < 0.4

            if is_trip_planning:
                # Use user's wants_* profile
                trip_prefs = {
                    w: (user.get(w, 0) == 1) 
                    for w in WANTS_FIELDS 
                    if w in user and pd.notna(user[w])
                }
                context = generate_context(trip_date, season, user["home_city"])
                interaction_type = "trip"
            else:
                # General browsing - no specific wants
                trip_prefs = {w: False for w in WANTS_FIELDS}
                context = {
                    "time_of_day": "afternoon",
                    "hour": 14,
                    "temperature": 15.0,
                    "weather_condition": "Clear",
                    "event_count": 0,
                    "event_rank": 0.0,
                }
                interaction_type = "general"

            # VECTORIZED DISTANCE CALCULATION
            distances = compute_haversine_distances(
                user_lat,
                user_lon,
                poi_lat_rad,
                poi_lon_rad,
            )
            
            # Filter by explore radius
            explore_radius = user["explore_radius_km"]
            nearby_mask = distances <= explore_radius * 1.5
            
            if not nearby_mask.any():
                continue
            
            # Create nearby_places view with distances
            nearby_places = places.loc[nearby_mask].copy()
            nearby_places["distance_km"] = distances[nearby_mask]

            # VECTORIZED WEIGHT CALCULATION
            if SURVEY:
                distance_bias = SURVEY_DISTANCE_MEAN if SURVEY_DISTANCE_MEAN else explore_radius
                denom = max(explore_radius + distance_bias, 1e-3)
                nearby_places["weight"] = np.exp(
                    -nearby_places["distance_km"] / denom / 2.0
                )
                # Survey category preferences (vectorized)
                for cat, w in SURVEY_CATEGORY_WEIGHTS.items():
                    category_mask = get_category_mask(cat)
                    subset_mask = category_mask.reindex(nearby_places.index, fill_value=False)
                    if subset_mask.any():
                        nearby_places.loc[subset_mask, "weight"] *= (1.0 + w)
            else:
                nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / explore_radius)
                # Persona preferred categories (vectorized)
                for pref_cat in persona["preferred_categories"]:
                    category_mask = get_category_mask(pref_cat)
                    subset_mask = category_mask.reindex(nearby_places.index, fill_value=False)
                    if subset_mask.any():
                        nearby_places.loc[subset_mask, "weight"] *= 2.0

            # POI popularity calibration (vectorized)
            if POI_CALIB:
                for cat in nearby_places["category"].unique():
                    cat_boost = calculate_category_popularity_boost(cat)
                    mask = nearby_places["category"] == cat
                    nearby_places.loc[mask, "weight"] *= cat_boost

            # Trip preferences boost (only for trip planning, batch process)
            if is_trip_planning and sum(trip_prefs.values()) > 0:
                # VECTORIZED PREFERENCE MATCHING
                # Pre-compute which tags user wants
                wanted_tags = [w.replace("wants_", "") for w, v in trip_prefs.items() if v]
                wanted_tag_cols = [f"tag_{t}" for t in wanted_tags if f"tag_{t}" in TAG_FIELDS]
                wanted_cuisine_cols = [f"cuisine_{t}" for t in wanted_tags if f"cuisine_{t}" in CUISINE_FIELDS]
                
                # Count matches for all POIs at once
                if wanted_tag_cols or wanted_cuisine_cols:
                    all_wanted_cols = wanted_tag_cols + wanted_cuisine_cols
                    nearby_places["match_count"] = nearby_places[all_wanted_cols].sum(axis=1)
                    nearby_places["match_ratio"] = nearby_places["match_count"] / len(wanted_tags)
                    
                    # Apply boost based on match ratio (vectorized)
                    boost_multiplier = np.where(
                        nearby_places["match_ratio"] >= 0.7, 3.0,  # Strong match: 1 + 2.0 boost
                        np.where(
                            nearby_places["match_ratio"] >= 0.3, 
                            1.5 + nearby_places["match_ratio"] * 1.5,  # Partial match
                            np.where(
                                nearby_places["match_ratio"] > 0,
                                1.0 + nearby_places["match_ratio"] * 0.5,  # Weak match
                                1.0  # No match (no penalty in sampling, penalty in rating)
                            )
                        )
                    )
                    nearby_places["weight"] *= boost_multiplier

            # Sample places for this trip
            n_interactions = random.randint(*persona["interactions_per_trip"])
            n_interactions = min(n_interactions, len(nearby_places))

            # Ensure weights are positive and normalized
            nearby_places["weight"] = nearby_places["weight"].clip(lower=0.001)
            
            sampled_places = nearby_places.sample(
                n=n_interactions, 
                weights="weight", 
                replace=False
            )

            # BATCH PROCESS ALL INTERACTIONS FOR THIS TRIP
            # Generate all random values at once
            has_wikis = (sampled_places["has_wikipedia"] == 1).values
            wiki_pageviews = sampled_places["wikipedia_pageviews_avg"].fillna(0).values
            poi_densities = sampled_places["poi_density"].fillna(0).values
            
            # Vectorized review count generation
            review_counts = np.where(
                has_wikis & (wiki_pageviews > 100),
                (wiki_pageviews * np.random.uniform(0.5, 2.0, len(sampled_places))).astype(int),
                np.where(
                    poi_densities > 3,
                    np.random.randint(50, 300, len(sampled_places)),
                    np.random.randint(5, 80, len(sampled_places))
                )
            )
            review_counts = np.clip(review_counts, 1, 5000)
            
            # Generate ratings in batch (still need per-POI for complex logic)
            for poi_idx, (_, place) in enumerate(sampled_places.iterrows()):
                distance = float(place["distance_km"])
                review_count = int(review_counts[poi_idx])

                rating = calculate_realistic_rating(
                    user=user,
                    place=place,
                    distance_km=distance,
                    season=season,
                    is_weekend=is_weekend,
                    tag_fields=TAG_FIELDS,
                    cuisine_fields=CUISINE_FIELDS,
                    trip_prefs=trip_prefs if is_trip_planning else None,
                    context=context if is_trip_planning else None,
                    negative_tags=negative_tags,
                )

                booking_prob = persona["booking_rate"] if rating >= 4.0 else 0.05
                if rating < SURVEY_MIN_ACCEPTABLE_RATING:
                    booking_prob *= 0.2
                booked = random.random() < booking_prob

                clickstream = generate_clickstream_data(rating, booked, review_count)

                # Build feedback row
                row: Dict[str, Any] = {
                    "user_id": user["user_id"],
                    "poi_id": place["osm_id"],
                    "poi_name": place.get("name", ""),
                    "poi_category": place.get("category", ""),
                    "poi_city": place.get("city", ""),
                    "feedback_rating": rating,
                    "distance_from_home_km": round(distance, 2),
                    "dwell_time_seconds": clickstream["dwell_time_seconds"],
                    "clicked": clickstream["clicked"],
                    "booked": clickstream["booked"],
                    "review_count": clickstream["review_count"],
                    "checked_reviews": clickstream["checked_reviews"],
                    "timestamp": trip_date.isoformat(),
                    "season": season,
                    "is_weekend": is_weekend,
                    "time_of_day": context["time_of_day"],
                    "hour": context["hour"],
                    "temperature": context["temperature"],
                    "weather_condition": context["weather_condition"],
                    "event_count": context["event_count"],
                    "event_rank": context["event_rank"],
                    "interaction_type": interaction_type,
                    
                    # POI quality features (for DeepFM)
                    "poi_popularity_score": place.get("popularity_score", 0),
                    "poi_distance_to_center": place.get("distance_to_center_km", 0),
                    "poi_density": place.get("poi_density", 0),
                    "poi_osm_completeness": place.get("osm_completeness", 0),
                    "poi_is_destination": place.get("is_destination_attraction", 0),
                    "poi_destination_quality": place.get("destination_quality", 0),
                    "poi_has_wikipedia": place.get("has_wikipedia", 0),
                    "poi_wikipedia_pageviews_log": place.get("wikipedia_pageviews_log", 0),
                }

                # Attach user's swipe data
                row["swiped_tags"] = user.get("swiped_tags", "")
                row["negative_tags"] = user.get("negative_tags", "")
                row["preference_strength"] = user.get("preference_strength", "{}")

                # Attach all wants_* flags from user profile
                for wants_key in WANTS_FIELDS:
                    row[wants_key] = user.get(wants_key, 0)
                
                # Attach all POI tag_* features for DeepFM cross-feature learning
                for tag_key in TAG_FIELDS:
                    row[tag_key] = place.get(tag_key, 0)
                
                # Attach all POI cuisine_* features
                for cuisine_key in CUISINE_FIELDS:
                    row[cuisine_key] = place.get(cuisine_key, 0)

                feedback_rows.append(row)

        if (idx + 1) % 50 == 0:
            print(f"            Processed {idx + 1}/{len(active_users)} active users... ({len(feedback_rows)} interactions so far)")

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
    
    print(f"\nEngagement Metrics:")
    print(f"  Booking rate: {feedback_df['booked'].mean():.1%}")
    print(f"  Avg rating: {feedback_df['feedback_rating'].mean():.2f}")
    print(f"  Rating std: {feedback_df['feedback_rating'].std():.2f}")
    print(f"  Avg dwell time: {feedback_df['dwell_time_seconds'].mean():.0f}s")
    
    print(f"\nSpatial Metrics:")
    print(f"  Avg distance from home: {feedback_df['distance_from_home_km'].mean():.1f} km")
    print(f"  Distance std: {feedback_df['distance_from_home_km'].std():.1f} km")
    
    print(f"\nPOI Quality Distribution:")
    print(f"  Avg POI popularity: {feedback_df['poi_popularity_score'].mean():.3f}")
    print(f"  Destination POIs: {(feedback_df['poi_is_destination'] == 1).sum()} ({(feedback_df['poi_is_destination'] == 1).mean():.1%})")
    print(f"  POIs with Wikipedia: {(feedback_df['poi_has_wikipedia'] == 1).sum()} ({(feedback_df['poi_has_wikipedia'] == 1).mean():.1%})")
    
    print(f"\nInteraction Types:")
    print(feedback_df["interaction_type"].value_counts())

    print(f"\nCities:")
    print(feedback_df["poi_city"].value_counts().head(5))
    
    print(f"\nOutput File: {OUTPUT_FEEDBACK}")
    print(f"  Total features: {len(feedback_df.columns)}")
    print(f"  - wants_* features: {len([c for c in feedback_df.columns if c.startswith('wants_')])}")
    print(f"  - tag_* features: {len([c for c in feedback_df.columns if c.startswith('tag_')])}")
    print(f"  - cuisine_* features: {len([c for c in feedback_df.columns if c.startswith('cuisine_')])}")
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