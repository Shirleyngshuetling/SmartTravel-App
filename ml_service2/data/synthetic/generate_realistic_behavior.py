"""
SmartTravel - Realistic UK Travel Behavior Simulator (ENHANCED)
---------------------------------------------------------------
Generates structured synthetic user interactions with BOTH:
  ✅ User-side calibration (from survey)
  ✅ POI-side calibration (from real Google + OSM data)

Realistic factors modeled:
  • Distance decay (people prefer nearby places)
  • Trip sessions (weekend trips, day visits)
  • Persona-based preferences (budget tourist, foodie, family, business)
  • Temporal patterns (seasonal, weekday/weekend)
  • Clickstream behavior (views, dwell time, bookings)
  • Price sensitivity by demographics
  • Social influence (popular places attract more visits)
  • POI quality distribution (realistic rating patterns)
  • Category popularity (common vs rare POI types)
  • Review count effects (social proof)

Output: highly realistic feedback.csv for DeepFM training
"""

import random
import pandas as pd
import numpy as np
import pickle
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, List, Tuple
from calibration import load_survey

# Geopy for distance calculations
try:
    from geopy.distance import geodesic
except ImportError:
    print("⚠️ Install geopy: pip install geopy")
    raise

# === Path Setup ===
BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"

# Load calibrations
SURVEY = load_survey.load_survey_weights()
POI_CALIBRATION_PATH = PROCESSED_DIR / "poi_calibration.pkl"

# Load POI calibration
POI_CALIB = None
if POI_CALIBRATION_PATH.exists():
    with open(POI_CALIBRATION_PATH, "rb") as f:
        POI_CALIB = pickle.load(f)
    print(f"✅ Loaded POI calibration: {POI_CALIB['total_pois']} POIs analyzed")
else:
    print("⚠️ POI calibration not found. Run calibrate_poi_statistics.py first.")
    print("   Behavior generation will use defaults (less realistic).")

# ==========================================================
# 1️⃣ UK City Coordinates (for distance calculations)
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
# 2️⃣ User Personas (realistic traveler archetypes)
# ==========================================================
PERSONAS = {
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
        "preferred_categories": ["restaurant", "cafe", "bar", "pub", "food"],
        "trip_frequency": 0.9,
        "interactions_per_trip": (20, 40),
        "booking_rate": 0.25,
    },
    "business_traveler": {
        "age_range": (28, 55),
        "explore_radius_km": 50,
        "price_max": 5,
        "preferred_categories": ["restaurant", "hotel", "cafe", "bar"],
        "trip_frequency": 0.4,
        "interactions_per_trip": (5, 12),
        "booking_rate": 0.45,
    },
    "culture_enthusiast": {
        "age_range": (30, 65),
        "explore_radius_km": 100,
        "price_max": 4,
        "preferred_categories": ["museum", "gallery", "theater", "attraction", "historic"],
        "trip_frequency": 0.6,
        "interactions_per_trip": (12, 25),
        "booking_rate": 0.30,
    },
    "local_explorer": {
        "age_range": (20, 70),
        "explore_radius_km": 30,
        "price_max": 3,
        "preferred_categories": ["restaurant", "cafe", "park", "shopping", "bar"],
        "trip_frequency": 0.95,
        "interactions_per_trip": (8, 15),
        "booking_rate": 0.20,
    },
}

# ==========================================================
# 3️⃣ Temporal Patterns (seasonal & day-of-week effects)
# ==========================================================
SEASONAL_PREFERENCES = {
    "winter": {"museum": 1.3, "theater": 1.2, "restaurant": 1.1, "park": 0.6},
    "spring": {"park": 1.3, "garden": 1.4, "cafe": 1.2, "museum": 0.9},
    "summer": {"park": 1.5, "beach": 1.6, "outdoor": 1.4, "restaurant": 1.2},
    "autumn": {"museum": 1.2, "cafe": 1.1, "restaurant": 1.1, "park": 0.9},
}

def get_season(date: datetime) -> str:
    """Return season based on UK calendar"""
    month = date.month
    if month in [12, 1, 2]: return "winter"
    if month in [3, 4, 5]: return "spring"
    if month in [6, 7, 8]: return "summer"
    return "autumn"

# ==========================================================
# 4️⃣ Distance Calculation Helper
# ==========================================================
def calculate_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great circle distance in kilometers"""
    try:
        return geodesic((lat1, lon1), (lat2, lon2)).km
    except:
        return 9999.0

# ==========================================================
# 5️⃣ Generate Users with Personas
# ==========================================================
def generate_users_with_personas(n: int = 500) -> pd.DataFrame:
    """Create users with realistic demographics and behavioral profiles."""
    users = []
    
    for i in range(n):
        persona_name = random.choice(list(PERSONAS.keys()))
        persona = PERSONAS[persona_name].copy()
        
        if SURVEY:
            # Apply survey calibration
            persona["explore_radius_km"] = SURVEY["explore_radius_km"]
            persona["price_max"] = SURVEY["avg_price_sensitivity"]
        
        age = random.randint(*persona["age_range"])
        home_city = random.choice(list(UK_CITIES.keys()))
        
        users.append({
            "user_id": f"u{i:04d}",
            "age": age,
            "home_city": home_city,
            "persona": persona_name,
            "price_sensitivity": persona["price_max"],
            "explore_radius_km": persona["explore_radius_km"],
        })
    
    df = pd.DataFrame(users)
    print(f"✅ Generated {len(df)} users across {len(PERSONAS)} personas")
    return df

# ==========================================================
# 🆕 6️⃣ Get POI-Calibrated Rating
# ==========================================================
def get_poi_calibrated_rating(category: str) -> float:
    """
    Sample a rating from the real-world distribution for this category.
    Uses actual Google Places rating statistics.
    """
    if not POI_CALIB:
        return random.uniform(3.5, 4.5)  # Fallback
    
    category_clean = str(category).lower().strip()
    rating_stats = POI_CALIB.get("rating_distributions", {})
    
    if category_clean in rating_stats:
        mean, std = rating_stats[category_clean]
    else:
        mean, std = rating_stats.get("_global", (4.0, 0.5))
    
    # Sample from normal distribution, clip to valid range
    rating = np.random.normal(mean, std)
    return round(np.clip(rating, 1.0, 5.0), 1)

# ==========================================================
# 🆕 7️⃣ Get POI-Calibrated Review Count
# ==========================================================
def get_poi_calibrated_review_count(category: str) -> int:
    """
    Sample a review count from real-world distribution.
    More popular categories have more reviews.
    """
    if not POI_CALIB:
        return random.randint(10, 200)  # Fallback
    
    category_clean = str(category).lower().strip()
    review_stats = POI_CALIB.get("review_distributions", {})
    
    if category_clean in review_stats:
        median, p90 = review_stats[category_clean]
    else:
        median, p90 = review_stats.get("_global", (50, 200))
    
    # Log-normal distribution (realistic for review counts)
    log_median = np.log(max(median, 1))
    log_p90 = np.log(max(p90, 10))
    sigma = (log_p90 - log_median) / 1.28  # z-score for 90th percentile
    
    review_count = int(np.random.lognormal(log_median, sigma))
    return max(1, min(review_count, 5000))  # Clip to reasonable range

# ==========================================================
# 🆕 8️⃣ Calculate Social Proof Boost
# ==========================================================
def calculate_social_proof_boost(review_count: int) -> float:
    """
    Places with more reviews are more trusted and get higher ratings.
    Logarithmic effect (diminishing returns).
    """
    if review_count < 10:
        return -0.3  # New/unknown places penalized
    elif review_count < 50:
        return 0.0  # Neutral
    elif review_count < 200:
        return 0.2  # Moderately popular
    else:
        return 0.4  # Very popular (social proof)

# ==========================================================
# 🆕 9️⃣ Calculate Category Popularity Boost
# ==========================================================
def calculate_category_popularity_boost(category: str) -> float:
    """
    Common categories (restaurants) are more likely to be visited than rare ones.
    Uses real-world frequency data.
    """
    if not POI_CALIB:
        return 1.0
    
    category_clean = str(category).lower().strip()
    popularity = POI_CALIB.get("category_popularity", {})
    
    # Get popularity weight (higher = more common)
    pop_weight = popularity.get(category_clean, 0.01)
    
    # Convert to multiplier (common categories get boost)
    # Scale: 0.01 → 0.5x, 0.1 → 1.5x
    return 0.5 + (pop_weight * 10)

# ==========================================================
# 🔟 Calculate Rating with Multi-Factor Realism 
# ==========================================================
def calculate_realistic_rating(
    user: pd.Series,
    place: pd.Series,
    distance_km: float,
    season: str,
    is_weekend: bool,
    review_count: int  # 🆕 New parameter
) -> float:
    """
    Generate rating with both user-side AND POI-side realism.
    """
    # Get objective place quality (baseline from real data)
    poi_quality = get_poi_calibrated_rating(place.get("category", ""))

    # Start with ZERO subjective deviation
    user_deviation = 0.0
    
    # --- 1. Persona-Category Match ---
    persona = PERSONAS[user["persona"]]
    category_str = str(place.get("category", "")).lower()
    
    category_match = any(pref in category_str for pref in persona["preferred_categories"])
    if category_match:
        # Good match: User rates it HIGHER than average
        user_deviation += random.uniform(0.1, 0.4)
    else:
        # Bad match: User rates it LOWER than average
        user_deviation += random.uniform(-0.5, -0.1)
    
    if SURVEY:
        for cat, w in SURVEY["category_weights"].items():
            if cat in category_str:
                user_deviation += (w - 0.5) * 0.3 
    
    # --- 2. Distance Decay ---
    explore_radius = user["explore_radius_km"]
    if distance_km < explore_radius * 0.3:
        user_deviation += 0.15 # Very close = bonus
    elif distance_km > explore_radius * 1.2:
        user_deviation -= 0.4  # Too far = penalty
    elif distance_km > explore_radius * 0.8:
        user_deviation -= 0.2  # Somewhat far = small penalty
    else:
        # Neutral distance: no adjustment
        pass
    
    # --- 3. Price Sensitivity ---
    place_price = place.get("price_level", 3)
    user_max_price = SURVEY["avg_price_sensitivity"] if SURVEY else user["price_sensitivity"]
    
    if pd.notna(place_price):
        price_diff = place_price - user_max_price
        
        if price_diff > 1:
            user_deviation -= 0.3  # Too expensive
        elif price_diff > 0:
            user_deviation -= 0.1  # Slightly expensive
        elif price_diff < -1:
            # Depends on persona
            if user["persona"] == "budget_tourist":
                user_deviation += 0.2  # Love cheap!
            elif user["persona"] == "business_traveler":
                user_deviation -= 0.15  # Suspicious of cheap
    
    # --- 4. 🆕 Social Proof Effect (review count) ---
    social_boost = calculate_social_proof_boost(review_count)
    user_deviation += social_boost
    
    # --- 5. Seasonal Effects ---
    seasonal_boost = 0
    for category_type, multiplier in SEASONAL_PREFERENCES[season].items():
        if category_type in category_str:
            seasonal_boost += (multiplier - 1.0) * 0.2
            break
    user_deviation += seasonal_boost
    
    if SURVEY:
        user_deviation += SURVEY["weather_sensitivity"] * random.uniform(-0.15, 0.15)
    
    # --- 6. Weekend Effect ---
    if is_weekend and any(cat in category_str for cat in ["bar", "nightlife", "entertainment"]):
        user_deviation += 0.15
    
    # --- 7. Realistic Noise ---
    rand = random.random()
    if rand < 0.08:  # 8% chance of terrible experience
        user_deviation -= random.uniform(0.5, 1.5)
    elif rand > 0.92:  # 8% chance of amazing experience
        user_deviation += random.uniform(0.3, 0.8)
    
    # --- 8. Combine: POI quality + user deviation ---
    final_rating = poi_quality + user_deviation
    
    # --- 10. Clip to valid range ---
    return round(np.clip(final_rating, 1.0, 5.0), 1)

# ==========================================================
# 1️⃣1️⃣ Generate Clickstream Metadata 
# ==========================================================
def generate_clickstream_data(rating: float, booked: bool, review_count: int) -> Dict:
    """
    Generate realistic interaction patterns with social proof effects.
    """
    # Higher ratings → longer dwell time
    if rating >= 4.5:
        base_dwell = random.randint(90, 180)
    elif rating >= 3.5:
        base_dwell = random.randint(45, 100)
    else:
        base_dwell = random.randint(15, 50)
    
    # 🆕 More reviews → more trust → longer dwell time
    if review_count > 200:
        base_dwell += random.randint(20, 40)
    elif review_count > 50:
        base_dwell += random.randint(10, 20)
    
    # Booked items get extra dwell time
    if booked:
        base_dwell += random.randint(60, 120)
    
    return {
        "dwell_time_seconds": base_dwell,
        "clicked": True,
        "booked": booked,
        "review_count": review_count,  # 🆕 Store for analysis
    }

# ==========================================================
# 1️⃣2️⃣ Main Behavior Generation 
# ==========================================================
def generate_realistic_behavior():
    """
    Generate trip-based interactions with FULL realism (user + POI calibration).
    """
    # Load data
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")
    
    if "persona" not in users.columns:
        print("⚠️ Users missing persona info. Regenerating users...")
        users = generate_users_with_personas(n=len(users))
        users.to_csv(PROCESSED_DIR / "users.csv", index=False)
    
    places = places.dropna(subset=["lat", "lon"])
    
    print(f"📊 Loaded {len(users)} users and {len(places)} places")
    
    if POI_CALIB:
        print(f"✅ Using POI calibration from {POI_CALIB['total_pois']} real POIs")
    
    feedback_rows = []
    start_date = datetime(2024, 9, 1)
    
    for idx, user in users.iterrows():
        persona = PERSONAS[user["persona"]]
        user_lat, user_lon = UK_CITIES[user["home_city"]]
        
        if random.random() > persona["trip_frequency"]:
            continue
        
        num_trips = random.randint(1, 4)
        
        for trip_num in range(num_trips):
            trip_date = start_date + timedelta(days=random.randint(0, 180))
            season = get_season(trip_date)
            is_weekend = trip_date.weekday() >= 5
            
            # Calculate distances
            places["distance_km"] = places.apply(
                lambda p: calculate_distance_km(user_lat, user_lon, p["lat"], p["lon"]),
                axis=1
            )
            
            explore_radius = user["explore_radius_km"]
            nearby_places = places[places["distance_km"] <= explore_radius * 1.5].copy()
            
            if len(nearby_places) == 0:
                continue
            
            # 🆕 Apply POI-calibrated sampling weights
            if SURVEY:
                distance_bias = SURVEY["explore_radius_km"]
                nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / (explore_radius + distance_bias) / 2)
                
                for cat, w in SURVEY["category_weights"].items():
                    mask = nearby_places["category"].str.contains(cat, na=False, case=False)
                    nearby_places.loc[mask, "weight"] *= (1 + w)
            else:
                nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / explore_radius)
                
                for pref_cat in persona["preferred_categories"]:
                    mask = nearby_places["category"].str.contains(pref_cat, case=False, na=False)
                    nearby_places.loc[mask, "weight"] *= 2.0
            
            # 🆕 Boost popular categories using POI calibration
            if POI_CALIB:
                for cat in nearby_places["category"].unique():
                    cat_boost = calculate_category_popularity_boost(cat)
                    mask = nearby_places["category"] == cat
                    nearby_places.loc[mask, "weight"] *= cat_boost
            
            # Sample places
            n_interactions = random.randint(*persona["interactions_per_trip"])
            n_interactions = min(n_interactions, len(nearby_places))
            
            sampled_places = nearby_places.sample(
                n=n_interactions,
                weights="weight",
                replace=False
            )
            
            # Generate feedback
            for _, place in sampled_places.iterrows():
                distance = place["distance_km"]
                
                # 🆕 Get realistic review count
                review_count = get_poi_calibrated_review_count(place.get("category", ""))
                
                # Calculate rating with POI calibration
                rating = calculate_realistic_rating(
                    user=user,
                    place=place,
                    distance_km=distance,
                    season=season,
                    is_weekend=is_weekend,
                    review_count=review_count  # 🆕
                )
                
                # Booking probability with review count effect
                booking_threshold = 4.0
                base_booking_rate = SURVEY["booking_rate"] if SURVEY else persona["booking_rate"]
                
                # 🆕 More reviews → higher booking probability
                review_boost = 0.05 if review_count > 200 else 0 if review_count > 50 else -0.05
                
                booking_prob = (base_booking_rate + review_boost) if rating >= booking_threshold else 0.05
                booked = random.random() < booking_prob
                
                # Generate clickstream with review count
                clickstream = generate_clickstream_data(rating, booked, review_count)
                
                feedback_rows.append({
                    "user_id": user["user_id"],
                    "place_id": place["place_id"],
                    "feedback_rating": rating,
                    "distance_from_home_km": round(distance, 2),
                    "dwell_time_seconds": clickstream["dwell_time_seconds"],
                    "clicked": clickstream["clicked"],
                    "booked": clickstream["booked"],
                    "review_count": clickstream["review_count"],  # 🆕
                    "timestamp": trip_date.isoformat(),
                    "season": season,
                    "is_weekend": is_weekend,
                })
        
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
    
    return feedback_df

# ==========================================================
# 1️⃣3️⃣ Entrypoint
# ==========================================================
if __name__ == "__main__":
    print("\n🎭 Step 1: Generating users with personas...")
    users = generate_users_with_personas(n=500)
    users.to_csv(PROCESSED_DIR / "users.csv", index=False)
    
    print("\n🧳 Step 2: Generating trip-based interactions ...")
    feedback = generate_realistic_behavior()
    
    print("\n🎉 Done! Your DeepFM training data is ready with FULL realism.")
    print(f"   Users: {PROCESSED_DIR / 'users.csv'}")
    print(f"   Feedback: {PROCESSED_DIR / 'feedback.csv'}")