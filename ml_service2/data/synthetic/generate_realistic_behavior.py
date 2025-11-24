"""
SmartTravel - Realistic UK Travel Behavior Simulator (FULL, CARD-AWARE)
-----------------------------------------------------------------------
Generates structured synthetic user interactions with:

  ✅ User-side calibration (personas + survey)
  ✅ POI-side calibration (real Google + OSM statistics)
  ✅ Trip preference cards (matching frontend wants_* schema)
  ✅ Context-aware scoring (weather, season, weekend, events)

Outputs:
  - feedback.csv    (DeepFM training data)
Requires:
  - places_combined.csv (from normalize_places.py)
  - Optional: poi_calibration.pkl and survey calibration
"""

"""
SmartTravel - Realistic UK Travel Behavior Simulator (CORRECTED VERSION)
------------------------------------------------------------------------
✅ Fixed PERSONAS compatibility with user generator
✅ Removed unused code (CARD_GROUPS, WANTS_TO_TAGS, etc.)
✅ Ensured wants_* features are properly used
✅ Compatible with tag matching pipeline

Generates structured synthetic user interactions with:
  ✅ User-side calibration (personas + survey)
  ✅ POI-side calibration (real Google + OSM statistics)
  ✅ Trip preference cards (matching your frontend wants_* schema)
  ✅ Context-aware scoring (weather, season, weekend, events)

Outputs:
  - feedback.csv (DeepFM training data)
Requires:
  - places_combined.csv (from normalize_places.py)
  - users.csv (from generate_users_with_swipes.py)
  - Optional: poi_calibration.pkl and survey calibration
"""

import random
import pandas as pd
import numpy as np
import pickle
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Any
from calibration import load_survey

# Geopy for distance calculations
try:
    from geopy.distance import geodesic
except ImportError:
    print("⚠️ Install geopy: pip install geopy")
    raise

# ==========================================================
# Path Setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"

# ==========================================================
# Calibration Data
# ==========================================================
SURVEY = load_survey.load_survey_weights()
POI_CALIBRATION_PATH = PROCESSED_DIR / "poi_calibration.pkl"

POI_CALIB = None
if POI_CALIBRATION_PATH.exists():
    with open(POI_CALIBRATION_PATH, "rb") as f:
        POI_CALIB = pickle.load(f)
    print(f"✅ Loaded POI calibration: {POI_CALIB['total_pois']} POIs analyzed")
else:
    print("⚠️ POI calibration not found. Run calibrate_poi_statistics.py first.")
    print("   Behavior generation will use defaults (less realistic).")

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
# ✅ FIXED: User Personas (with preferred_categories)
# ==========================================================
PERSONAS: Dict[str, Dict[str, Any]] = {
    "budget_tourist": {
        "age_range": (18, 28),
        "explore_radius_km": 150,
        "price_max": 2,
        "preferred_categories": ["museum", "park", "cafe", "attraction"],  # ✅ ADDED
        "trip_frequency": 0.8,
        "interactions_per_trip": (15, 30),
        "booking_rate": 0.15,
    },
    "family_traveler": {
        "age_range": (32, 50),
        "explore_radius_km": 80,
        "price_max": 4,
        "preferred_categories": ["park", "museum", "attraction", "zoo", "aquarium"],  # ✅ ADDED
        "trip_frequency": 0.5,
        "interactions_per_trip": (10, 20),
        "booking_rate": 0.35,
    },
    "foodie_explorer": {
        "age_range": (25, 45),
        "explore_radius_km": 120,
        "price_max": 5,
        "preferred_categories": ["restaurant", "cafe", "bar", "pub", "food"],  # ✅ ADDED
        "trip_frequency": 0.9,
        "interactions_per_trip": (20, 40),
        "booking_rate": 0.25,
    },
    "business_traveler": {
        "age_range": (28, 55),
        "explore_radius_km": 50,
        "price_max": 5,
        "preferred_categories": ["restaurant", "hotel", "cafe", "bar"],  # ✅ ADDED
        "trip_frequency": 0.4,
        "interactions_per_trip": (5, 12),
        "booking_rate": 0.45,
    },
    "culture_enthusiast": {
        "age_range": (30, 65),
        "explore_radius_km": 100,
        "price_max": 4,
        "preferred_categories": ["museum", "gallery", "theater", "attraction", "historic"],  # ✅ ADDED
        "trip_frequency": 0.6,
        "interactions_per_trip": (12, 25),
        "booking_rate": 0.30,
    },
    "local_explorer": {
        "age_range": (20, 70),
        "explore_radius_km": 30,
        "price_max": 3,
        "preferred_categories": ["restaurant", "cafe", "park", "shopping", "bar"],  # ✅ ADDED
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
    try:
        return geodesic((lat1, lon1), (lat2, lon2)).km
    except Exception:
        return 9999.0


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
            persona["explore_radius_km"] = SURVEY["explore_radius_km"]
            persona["price_max"] = SURVEY["avg_price_sensitivity"]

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
    print(f"✅ Generated {len(df)} users across {len(PERSONAS)} personas")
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
# CLICKSTREAM
# ==========================================================
def generate_clickstream_data(
    rating: float, booked: bool, review_count: int
) -> Dict[str, Any]:
    if rating >= 4.5:
        base_dwell = random.randint(90, 180)
    elif rating >= 3.5:
        base_dwell = random.randint(45, 100)
    else:
        base_dwell = random.randint(15, 50)

    if review_count > 200:
        base_dwell += random.randint(20, 40)
    elif review_count > 50:
        base_dwell += random.randint(10, 20)

    if booked:
        base_dwell += random.randint(60, 120)

    return {
        "dwell_time_seconds": base_dwell,
        "clicked": True,
        "booked": booked,
        "review_count": review_count,
    }


# ==========================================================
# ✅ Extract wants_* fields dynamically from users
# ==========================================================
def get_wants_fields(users_df: pd.DataFrame) -> List[str]:
    """Extract all wants_* columns from user dataframe."""
    return [col for col in users_df.columns if col.startswith("wants_")]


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
# ✅ SIMPLIFIED: Preference Boost (uses is_* columns)
# ==========================================================
def calculate_preference_boost(
    trip_prefs: Dict[str, bool], place: pd.Series
) -> float:
    """
    Boost score if wants_* match place tags (is_* columns).
    Uses simple 1:1 mapping: wants_cafe → is_cafe
    
    NOTE: This assumes your places_combined.csv has is_* columns
    from the multi-label fetch scripts (fetch_places_google_multilabel.py, etc.)
    """
    boost = 0.0
    any_wants = any(trip_prefs.values())

    for wants_key, wanted in trip_prefs.items():
        if not wanted:
            continue
        # Simple 1:1 mapping: wants_cafe → is_cafe
        tag = wants_key.replace("wants_", "")
        is_tag_col = f"is_{tag}"
        
        # Check if place has this tag
        if place.get(is_tag_col, 0) == 1:
            boost += 1.0

    # Penalty if user had preferences but place matched none
    if boost == 0.0 and any_wants:
        boost = -0.8

    return float(min(boost, 2.0))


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
# Rating Generation (User + POI + Context + Trip Prefs)
# ==========================================================
def calculate_realistic_rating(
    user: pd.Series,
    place: pd.Series,
    distance_km: float,
    season: str,
    is_weekend: bool,
    review_count: int,
    trip_prefs: Dict[str, bool] | None = None,
    context: Dict[str, Any] | None = None,
) -> float:
    # Base rating from POI calibration
    poi_quality = get_poi_calibrated_rating(place.get("category", ""))
    user_deviation = 0.0

    persona = PERSONAS[user["persona"]]
    category_str = str(place.get("category", "")).lower()

    # 1. Survey-based category preferences
    if SURVEY:
        for cat, w in SURVEY["category_weights"].items():
            if cat in category_str:
                user_deviation += (w - 0.5) * 0.3

    # 2. Distance decay
    explore_radius = user["explore_radius_km"]
    if distance_km < explore_radius * 0.3:
        user_deviation += 0.15
    elif distance_km > explore_radius * 1.2:
        user_deviation -= 0.4
    elif distance_km > explore_radius * 0.8:
        user_deviation -= 0.2

    # 3. Price sensitivity
    place_price = place.get("price_level", 3)
    user_max_price = SURVEY["avg_price_sensitivity"] if SURVEY else user["price_sensitivity"]

    if pd.notna(place_price):
        price_diff = place_price - user_max_price
        if price_diff > 1:
            user_deviation -= 0.3
        elif price_diff > 0:
            user_deviation -= 0.1
        elif price_diff < -1:
            if user["persona"] == "budget_tourist":
                user_deviation += 0.2
            elif user["persona"] == "business_traveler":
                user_deviation -= 0.15

    # 4. Social proof
    user_deviation += calculate_social_proof_boost(review_count)

    # 5. Seasonal effects
    seasonal_boost = 0.0
    for cat_type, mul in SEASONAL_PREFERENCES[season].items():
        if cat_type in category_str:
            seasonal_boost += (mul - 1.0) * 0.2
            break
    user_deviation += seasonal_boost

    if SURVEY:
        user_deviation += SURVEY["weather_sensitivity"] * random.uniform(-0.15, 0.15)

    # 6. Weekend boost for nightlife
    if is_weekend and any(x in category_str for x in ["bar", "nightlife", "entertainment"]):
        user_deviation += 0.15

    # 7. ✅ Trip preferences (wants_* matching)
    if trip_prefs:
        pref_boost = calculate_preference_boost(trip_prefs, place)
        user_deviation += pref_boost * 0.5

    # 8. Context adjustment
    if context:
        context_adj = calculate_context_adjustment(context, place, season)
        user_deviation += context_adj * 0.5

    # 9. Random noise
    rand = random.random()
    if rand < 0.08:
        user_deviation -= random.uniform(0.5, 1.5)
    elif rand > 0.92:
        user_deviation += random.uniform(0.3, 0.8)

    user_deviation = float(np.clip(user_deviation, -1.5, 1.5))

    final_rating = poi_quality + user_deviation
    return float(round(np.clip(final_rating, 1.0, 5.0), 1))


# ==========================================================
# Main Behavior Generation
# ==========================================================
def generate_realistic_behavior() -> pd.DataFrame:
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")

    # ✅ Check if users have swipe preferences
    if "swiped_tags" not in users.columns:
        print("⚠️ Users missing swipe data! Run generate_users_with_swipes.py first.")
        print("   Generating fallback users without swipes...")
        users = generate_users_with_personas(n=len(users))
        users.to_csv(PROCESSED_DIR / "users.csv", index=False)

    places = places.dropna(subset=["lat", "lon"])
    print(f"📊 Loaded {len(users)} users and {len(places)} places")
    
    if POI_CALIB:
        print(f"✅ Using POI calibration from {POI_CALIB['total_pois']} real POIs")

    # ✅ Dynamically extract wants_* fields from users
    WANTS_FIELDS = get_wants_fields(users)
    print(f"📊 Found {len(WANTS_FIELDS)} wants_* features in users")

    feedback_rows: List[Dict[str, Any]] = []
    start_date = datetime(2024, 9, 1)

    for idx, user in users.iterrows():
        persona = PERSONAS[user["persona"]]
        user_lat, user_lon = UK_CITIES[user["home_city"]]

        # Skip inactive users
        if random.random() > persona["trip_frequency"]:
            continue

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

            # Calculate distances
            places["distance_km"] = places.apply(
                lambda p: calculate_distance_km(user_lat, user_lon, p["lat"], p["lon"]),
                axis=1,
            )

            explore_radius = user["explore_radius_km"]
            nearby_places = places[places["distance_km"] <= explore_radius * 1.5].copy()
            if len(nearby_places) == 0:
                continue

            # Base distance weighting
            if SURVEY:
                distance_bias = SURVEY["explore_radius_km"]
                nearby_places["weight"] = np.exp(
                    -nearby_places["distance_km"] / (explore_radius + distance_bias) / 2.0
                )
                # Survey category preferences
                for cat, w in SURVEY["category_weights"].items():
                    mask = nearby_places["category"].str.contains(
                        cat, na=False, case=False
                    )
                    nearby_places.loc[mask, "weight"] *= (1.0 + w)
            else:
                nearby_places["weight"] = np.exp(
                    -nearby_places["distance_km"] / explore_radius
                )
                # Persona preferred categories
                for pref_cat in persona["preferred_categories"]:
                    mask = nearby_places["category"].str.contains(
                        pref_cat, case=False, na=False
                    )
                    nearby_places.loc[mask, "weight"] *= 2.0

            # POI popularity calibration
            if POI_CALIB:
                for cat in nearby_places["category"].unique():
                    cat_boost = calculate_category_popularity_boost(cat)
                    mask = nearby_places["category"] == cat
                    nearby_places.loc[mask, "weight"] *= cat_boost

            # Trip preferences boost sampling
            if is_trip_planning:
                for _, place in nearby_places.iterrows():
                    pref_boost = calculate_preference_boost(trip_prefs, place)
                    if pref_boost > 0:
                        nearby_places.loc[
                            nearby_places["place_id"] == place["place_id"], "weight"
                        ] *= (1.0 + pref_boost)

            # Sample places for this trip
            n_interactions = random.randint(*persona["interactions_per_trip"])
            n_interactions = min(n_interactions, len(nearby_places))

            sampled_places = nearby_places.sample(
                n=n_interactions, weights="weight", replace=False
            )

            # Generate feedback for each interaction
            for _, place in sampled_places.iterrows():
                distance = float(place["distance_km"])
                review_count = get_poi_calibrated_review_count(place.get("category", ""))

                rating = calculate_realistic_rating(
                    user=user,
                    place=place,
                    distance_km=distance,
                    season=season,
                    is_weekend=is_weekend,
                    review_count=review_count,
                    trip_prefs=trip_prefs if is_trip_planning else None,
                    context=context if is_trip_planning else None,
                )

                booking_prob = persona["booking_rate"] if rating >= 4.0 else 0.05
                booked = random.random() < booking_prob

                clickstream = generate_clickstream_data(rating, booked, review_count)

                # Build feedback row
                row: Dict[str, Any] = {
                    "user_id": user["user_id"],
                    "place_id": place["place_id"],
                    "feedback_rating": rating,
                    "distance_from_home_km": round(distance, 2),
                    "dwell_time_seconds": clickstream["dwell_time_seconds"],
                    "clicked": clickstream["clicked"],
                    "booked": clickstream["booked"],
                    "review_count": clickstream["review_count"],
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
                }

                # ✅ Attach user's swipe data (for later tag matching)
                row["swiped_tags"] = user.get("swiped_tags", "")
                row["negative_tags"] = user.get("negative_tags", "")
                row["preference_strength"] = user.get("preference_strength", "{}")

                # ✅ Attach all wants_* flags from user profile
                for wants_key in WANTS_FIELDS:
                    row[wants_key] = user.get(wants_key, 0)

                feedback_rows.append(row)

        if (idx + 1) % 50 == 0:
            print(f"  Processed {idx + 1}/{len(users)} users...")

    # Save feedback
    feedback_df = pd.DataFrame(feedback_rows)
    out_path = PROCESSED_DIR / "feedback.csv"
    feedback_df.to_csv(out_path, index=False)

    print(f"\n✅ Generated {len(feedback_df)} realistic interactions → feedback.csv")
    print(f"📈 Booking rate: {feedback_df['booked'].mean():.1%}")
    print(f"⭐ Avg rating: {feedback_df['feedback_rating'].mean():.2f}")
    print(f"🚗 Avg distance: {feedback_df['distance_from_home_km'].mean():.1f} km")
    print(f"💬 Avg reviews: {feedback_df['review_count'].mean():.0f}")
    
    # Check trip planning vs general browsing split
    print(f"\n📊 Interaction types:")
    print(feedback_df["interaction_type"].value_counts())

    return feedback_df


# ==========================================================
# Entrypoint
# ==========================================================
if __name__ == "__main__":
    feedback_df = generate_realistic_behavior()

    print("\n🎉 Done! Your DeepFM training data is ready.")
    print(f"   Feedback: {PROCESSED_DIR / 'feedback.csv'}")