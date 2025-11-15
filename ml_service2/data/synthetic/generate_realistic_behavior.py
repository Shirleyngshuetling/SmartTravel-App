"""
SmartTravel - Realistic UK Travel Behavior Simulator
----------------------------------------------------
Generates structured synthetic user interactions that model:
  • Distance decay (people prefer nearby places)
  • Trip sessions (weekend trips, day visits)
  • Persona-based preferences (budget tourist, foodie, family, business)
  • Temporal patterns (seasonal, weekday/weekend)
  • Clickstream behavior (views, dwell time, bookings)
  • Price sensitivity by demographics
  • Social influence (popular places attract more visits)

Output: realistic feedback.csv for DeepFM training
"""

import random
import pandas as pd
import numpy as np
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, List, Tuple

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
        "trip_frequency": 0.8,  # probability of taking trips
        "interactions_per_trip": (15, 30),
        "booking_rate": 0.15,  # 15% of high-rated places get booked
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
        return 9999.0  # fallback for invalid coords

# ==========================================================
# 5️⃣ Generate Enhanced Users with Personas
# ==========================================================
def generate_users_with_personas(n: int = 500) -> pd.DataFrame:
    """
    Create users with realistic demographics and behavioral profiles.
    """
    users = []
    
    for i in range(n):
        # Randomly assign persona
        persona_name = random.choice(list(PERSONAS.keys()))
        persona = PERSONAS[persona_name]
        
        # Generate demographics based on persona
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
# 6️⃣ Calculate Rating with Multi-Factor Realism
# ==========================================================
def calculate_realistic_rating(
    user: pd.Series,
    place: pd.Series,
    distance_km: float,
    season: str,
    is_weekend: bool
) -> float:
    """
    Generate rating based on multiple realistic factors.
    """
    base_rating = 3.0
    
    # --- 1. Persona-Category Match (strongest signal) ---
    persona = PERSONAS[user["persona"]]
    category_str = str(place.get("category", "")).lower()
    
    category_match = any(pref in category_str for pref in persona["preferred_categories"])
    if category_match:
        base_rating += random.uniform(1.2, 1.8)
    else:
        base_rating += random.uniform(-0.4, 0.4)
    
    # --- 2. Distance Decay (exponential) ---
    explore_radius = user["explore_radius_km"]
    if distance_km < explore_radius * 0.3:  # very close
        base_rating += 0.4
    elif distance_km > explore_radius * 1.2:  # too far
        base_rating -= 0.6
    else:
        # Smooth decay
        decay_factor = np.exp(-distance_km / explore_radius)
        base_rating += decay_factor * 0.3
    
    # --- 3. Price Sensitivity ---
    place_price = place.get("price_level", 3)
    user_max_price = user["price_sensitivity"]
    
    if pd.notna(place_price):
        if place_price > user_max_price:
            base_rating -= (place_price - user_max_price) * 0.4
        elif place_price < user_max_price - 1:
            # Budget users prefer cheaper; luxury users may downgrade cheap options
            if user["persona"] == "budget_tourist":
                base_rating += 0.3
            elif user["persona"] == "business_traveler":
                base_rating -= 0.2
    
    # --- 4. Inherent Place Quality (existing rating) ---
    if pd.notna(place.get("place_rating")):
        place_quality = place["place_rating"]
        base_rating += (place_quality - 3.5) * 0.3
    
    # --- 5. Seasonal Effects ---
    seasonal_boost = 0
    for category_type, multiplier in SEASONAL_PREFERENCES[season].items():
        if category_type in category_str:
            seasonal_boost += (multiplier - 1.0) * 0.3
            break
    base_rating += seasonal_boost
    
    # --- 6. Weekend Effect ---
    if is_weekend and any(cat in category_str for cat in ["bar", "nightlife", "entertainment"]):
        base_rating += 0.2
    
    # --- 7. Add Realistic Noise ---
    noise = random.gauss(0, 0.4)
    base_rating += noise
    
    # --- 8. Clip to valid range ---
    return round(np.clip(base_rating, 1.0, 5.0), 1)

# ==========================================================
# 7️⃣ Generate Clickstream Metadata
# ==========================================================
def generate_clickstream_data(rating: float, booked: bool) -> Dict:
    """
    Generate realistic interaction patterns:
    - dwell_time_seconds: how long user viewed the place
    - clicked: always True (we only log clicked places)
    - booked: whether user made a booking
    """
    # Higher ratings → longer dwell time
    if rating >= 4.5:
        base_dwell = random.randint(90, 180)
    elif rating >= 3.5:
        base_dwell = random.randint(45, 100)
    else:
        base_dwell = random.randint(15, 50)
    
    # Booked items get extra dwell time (reading details)
    if booked:
        base_dwell += random.randint(60, 120)
    
    return {
        "dwell_time_seconds": base_dwell,
        "clicked": True,
        "booked": booked,
    }

# ==========================================================
# 8️⃣ Main Behavior Generation (Trip-Based Sessions)
# ==========================================================
def generate_realistic_behavior():
    """
    Generate trip-based interactions with realistic patterns.
    """
    # Load data
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")
    
    # Ensure users have personas (if not, regenerate)
    if "persona" not in users.columns:
        print("⚠️ Users missing persona info. Regenerating users...")
        users = generate_users_with_personas(n=len(users))
        users.to_csv(PROCESSED_DIR / "users.csv", index=False)
    
    # Prepare places with coordinates
    places = places.dropna(subset=["lat", "lon"])
    
    print(f"📊 Loaded {len(users)} users and {len(places)} places")
    
    feedback_rows = []
    start_date = datetime(2024, 9, 1)  # Start of travel season
    
    # --- Generate interactions for each user ---
    for idx, user in users.iterrows():
        persona = PERSONAS[user["persona"]]
        user_lat, user_lon = UK_CITIES[user["home_city"]]
        
        # Decide if user takes trips this period
        if random.random() > persona["trip_frequency"]:
            continue  # Skip inactive users
        
        # Number of trips this user takes
        num_trips = random.randint(1, 4)
        
        for trip_num in range(num_trips):
            # --- Generate a trip ---
            trip_date = start_date + timedelta(days=random.randint(0, 180))
            season = get_season(trip_date)
            is_weekend = trip_date.weekday() >= 5
            
            # Calculate distances to all places
            places["distance_km"] = places.apply(
                lambda p: calculate_distance_km(user_lat, user_lon, p["lat"], p["lon"]),
                axis=1
            )
            
            # Filter places within explore radius
            explore_radius = user["explore_radius_km"]
            nearby_places = places[places["distance_km"] <= explore_radius * 1.5].copy()
            
            if len(nearby_places) == 0:
                continue  # No places in range
            
            # --- Apply distance-based sampling weights ---
            nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / explore_radius)
            
            # Boost preferred categories
            for pref_cat in persona["preferred_categories"]:
                mask = nearby_places["category"].str.contains(pref_cat, case=False, na=False)
                nearby_places.loc[mask, "weight"] *= 2.0
            
            # Sample places for this trip
            n_interactions = random.randint(*persona["interactions_per_trip"])
            n_interactions = min(n_interactions, len(nearby_places))
            
            sampled_places = nearby_places.sample(
                n=n_interactions,
                weights="weight",
                replace=False
            )
            
            # --- Generate feedback for each interaction ---
            for _, place in sampled_places.iterrows():
                distance = place["distance_km"]
                
                # Calculate realistic rating
                rating = calculate_realistic_rating(
                    user=user,
                    place=place,
                    distance_km=distance,
                    season=season,
                    is_weekend=is_weekend
                )
                
                # Determine if booked (high ratings more likely)
                booking_threshold = 4.0
                booking_prob = persona["booking_rate"] if rating >= booking_threshold else 0.05
                booked = random.random() < booking_prob
                
                # Generate clickstream
                clickstream = generate_clickstream_data(rating, booked)
                
                # Store feedback
                feedback_rows.append({
                    "user_id": user["user_id"],
                    "place_id": place["place_id"],
                    "feedback_rating": rating,
                    "distance_from_home_km": round(distance, 2),
                    "dwell_time_seconds": clickstream["dwell_time_seconds"],
                    "clicked": clickstream["clicked"],
                    "booked": clickstream["booked"],
                    "timestamp": trip_date.isoformat(),
                    "season": season,
                    "is_weekend": is_weekend,
                })
        
        # Progress indicator
        if (idx + 1) % 50 == 0:
            print(f"  Processed {idx + 1}/{len(users)} users...")
    
    # --- Save feedback ---
    feedback_df = pd.DataFrame(feedback_rows)
    out_path = PROCESSED_DIR / "feedback.csv"
    feedback_df.to_csv(out_path, index=False)
    
    print(f"\n✅ Generated {len(feedback_df)} realistic interactions → feedback.csv")
    print(f"📈 Booking rate: {feedback_df['booked'].mean():.1%}")
    print(f"⭐ Avg rating: {feedback_df['feedback_rating'].mean():.2f}")
    print(f"📍 Avg distance: {feedback_df['distance_from_home_km'].mean():.1f} km")
    
    return feedback_df

# ==========================================================
# 9️⃣ Entrypoint
# ==========================================================
if __name__ == "__main__":
    # Step 1: Generate users with personas
    print("\n🎭 Step 1: Generating users with personas...")
    users = generate_users_with_personas(n=500)
    users.to_csv(PROCESSED_DIR / "users.csv", index=False)
    
    # Step 2: Generate realistic behavior
    print("\n🧳 Step 2: Generating trip-based interactions...")
    feedback = generate_realistic_behavior()
    
    print("\n🎉 Done! Your DeepFM training data is ready.")
    print(f"   Users: {PROCESSED_DIR / 'users.csv'}")
    print(f"   Feedback: {PROCESSED_DIR / 'feedback.csv'}")