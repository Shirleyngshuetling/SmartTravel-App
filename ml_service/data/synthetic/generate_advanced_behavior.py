"""
Enhanced behavior generator with advanced features.
Builds on generate_realistic_behavior.py by adding:
- Session quality tracking
- Position bias in clickstream
- Session fatigue modeling
- Abandonment scenarios
- Uncertainty labels
"""

import random
import pandas as pd
import numpy as np
from pathlib import Path
from datetime import datetime, timedelta

# Import from your base generator
from generate_realistic_behavior import (
    generate_users_with_personas,
    calculate_realistic_rating,
    generate_context,
    generate_trip_preferences,
    calculate_preference_boost,
    calculate_context_adjustment,
    get_poi_calibrated_review_count,
    calculate_distance_km,
    get_season,
    PERSONAS, UK_CITIES, TRIP_CARDS, PROCESSED_DIR
)

# ==========================================================
# fetch_google_places INLINE HELPER FUNCTIONS (All in ONE file)
# ==========================================================

def generate_session_metrics(user, trip_num):
    """
    Generate lightweight session metrics for a user's trip session.

    Parameters
    ----------
    user : Mapping-like
        User record (expects `user_id` key and persona-related fields).
    trip_num : int
        Index of the trip for this user (used to create a stable session id).

    Returns
    -------
    dict
        Small dictionary with `session_id`, `session_quality` and `device_type`.
    """
    return {
        "session_id": f"sess_{user['user_id']}_{trip_num}",
        "session_quality": random.uniform(0.3, 1.0),
        "device_type": random.choice(["mobile", "desktop", "tablet"]),
    }

def calculate_position_bias(position):
    """
    Compute a position-based attention bias.

    Earlier (lower) positions receive higher attention; this returns a
    multiplicative factor in (0, 1].

    Parameters
    ----------
    position : int
        1-based rank position in a result list.

    Returns
    -------
    float
        Position bias multiplier.
    """
    return 1.0 / (1.0 + np.log(position))

def calculate_session_fatigue(position):
    """
    Compute session fatigue as a simple linear decay of attention.

    Ensures a lower bound so sessions never reach zero attention.

    Parameters
    ----------
    position : int
        1-based interaction index within a session.

    Returns
    -------
    float
        Fatigue multiplier in [0.3, 1.0].
    """
    fatigue = 1.0 - (position * 0.03)  # 3% reduction per position
    return max(0.3, fatigue)

def calculate_advanced_dwell_time(rating, position, session_fatigue, review_count):
    """
    Compute an enhanced dwell time (in seconds) that accounts for rating,
    result position, session fatigue and social proof (review count).

    Parameters
    ----------
    rating : float
        Predicted/observed POI rating (1.0 - 5.0).
    position : int
        Position in the result list (1-based).
    session_fatigue : float
        Fatigue multiplier previously computed for the session.
    review_count : int
        Number of reviews used as social-proof signal.

    Returns
    -------
    int
        Dwell time in seconds (clamped to [2, 300]).
    """
    base_dwell = 45
    
    # Rating effect
    if rating >= 4.5:
        base_dwell *= 2.0
    elif rating >= 3.5:
        base_dwell *= 1.3
    elif rating < 3.0:
        base_dwell *= 0.4
    
    # Position bias
    base_dwell *= calculate_position_bias(position)
    
    # Session fatigue
    base_dwell *= session_fatigue
    
    # Social proof (review count)
    if review_count > 200:
        base_dwell *= 1.4
    elif review_count > 50:
        base_dwell *= 1.2
    elif review_count < 10:
        base_dwell *= 0.7
    
    # Random variation
    base_dwell *= random.uniform(0.7, 1.3)
    
    # 5% quick bounce
    if random.random() < 0.05:
        base_dwell = random.uniform(2, 8)
    
    return int(max(2, min(300, base_dwell)))

def generate_abandonment_scenario():
    """
    Randomly decide whether a session will be abandoned and produce
    a small scenario describing the abandonment behavior.

    Returns
    -------
    dict
        Keys: `will_abandon` (bool), optional `abandonment_reason` and
        `abandon_after_n_views` when abandoning.
    """
    if random.random() < 0.15:  # 15% abandonment rate
        return {
            "will_abandon": True,
            "abandonment_reason": random.choice([
                "no_matches", "choice_overload", "price_barrier"
            ]),
            "abandon_after_n_views": random.randint(5, 15)
        }
    return {"will_abandon": False}

def calculate_uncertainty(user, place, context, review_count):
    """
    Estimate a simple prediction uncertainty score for a POI recommendation.

    Factors include low review counts, missing feature values and context
    mismatches (e.g., outdoor places in bad weather). Returns both an
    uncertainty value and a coarse confidence level.

    Parameters
    ----------
    user : Mapping-like
        User information (unused for now but kept for extensibility).
    place : Mapping-like
        POI attributes (expects `price_level`, `category`, etc.).
    context : dict
        Runtime context such as `weather_condition`.
    review_count : int
        Number of reviews as a social-proof signal.

    Returns
    -------
    dict
        Contains `prediction_uncertainty`, `prediction_confidence`, and
        `confidence_level` (very_high/high/medium/low).
    """
    uncertainty = 0.0
    
    # Low review count → high uncertainty
    if review_count < 10:
        uncertainty += 0.4
    elif review_count < 50:
        uncertainty += 0.2
    
    # Missing features
    if pd.isna(place.get("price_level")):
        uncertainty += 0.2
    
    # Context mismatch
    weather = context.get("weather_condition", "Clear")
    category = str(place.get("category", "")).lower()
    if weather in ["Rain", "Snow"] and "outdoor" in category:
        uncertainty += 0.3
    
    uncertainty = min(1.0, uncertainty)
    confidence = 1.0 - uncertainty
    
    if confidence >= 0.8:
        level = "very_high"
    elif confidence >= 0.6:
        level = "high"
    elif confidence >= 0.4:
        level = "medium"
    else:
        level = "low"
    
    return {
        "prediction_uncertainty": uncertainty,
        "prediction_confidence": confidence,
        "confidence_level": level
    }

def calculate_booking_likelihood(rating, uncertainty, price_match, review_count):
    """
    Compute a simple booking likelihood score based on multiple signals.

    Parameters
    ----------
    rating : float
        POI rating (1-5).
    uncertainty : float
        Prediction uncertainty in [0,1]. Lower uncertainty increases booking.
    price_match : bool
        Whether the POI price level matches user budget/preferences.
    review_count : int
        Number of reviews (social proof increases booking probability).

    Returns
    -------
    float
        Booking probability clipped to [0.0, 1.0].
    """
    base_prob = 0.1
    
    if rating >= 4.5:
        base_prob += 0.4
    elif rating >= 4.0:
        base_prob += 0.2
    
    if uncertainty < 0.3:
        base_prob += 0.15
    
    if price_match:
        base_prob += 0.1
    else:
        base_prob -= 0.15
    
    if review_count > 100:
        base_prob += 0.1
    
    return np.clip(base_prob, 0.0, 1.0)

# ==========================================================
# fetch_google_places MAIN ADVANCED GENERATOR
# ==========================================================
def generate_advanced_behavior():
    """
    Generate synthetic user-place interactions including advanced features.

    This function extends the base realistic behavior generator by adding
    session-level metrics, position bias, session fatigue, abandonment
    scenarios, uncertainty estimation and booking likelihood.

    Returns
    -------
    pandas.DataFrame
        DataFrame of generated feedback interactions (one row per interaction).
    """
    print("\n" + "="*70)
    print("[INFO] ADVANCED BEHAVIOR GENERATION")
    print("="*70)
    
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")
    places = places.dropna(subset=["lat", "lon"])
    
    print(f"[INFO] {len(users)} users, {len(places)} places")
    
    feedback_rows = []
    start_date = datetime(2024, 9, 1)
    
    for idx, user in users.iterrows():
        persona = PERSONAS[user["persona"]]
        
        if random.random() > persona["trip_frequency"]:
            continue
        
        num_trips = random.randint(1, 4)
        
        for trip_num in range(num_trips):
            trip_date = start_date + timedelta(days=random.randint(0, 180))
            season = get_season(trip_date)
            is_weekend = trip_date.weekday() >= 5
            
            # fetch_google_places Session tracking
            session_metrics = generate_session_metrics(user, trip_num)
            
            # fetch_google_places Abandonment scenario
            abandonment = generate_abandonment_scenario()
            
            # Mode selection
            is_trip_planning = random.random() < 0.4
            
            if is_trip_planning:
                trip_prefs = generate_trip_preferences(user["persona"])
                context = generate_context(trip_date, season, user["home_city"])
                interaction_type = "trip"
            else:
                trip_prefs = {card: False for card in TRIP_CARDS.keys()}
                context = {
                    "time_of_day": "afternoon",
                    "hour": 14,
                    "temperature": 15.0,
                    "weather_condition": "Clear",
                    "event_count": 0,
                    "event_rank": 0.0
                }
                interaction_type = "general"
            
            # Sample places (same logic as base generator)
            user_lat, user_lon = UK_CITIES[user["home_city"]]
            places["distance_km"] = places.apply(
                lambda p: calculate_distance_km(user_lat, user_lon, p["lat"], p["lon"]),
                axis=1
            )
            
            explore_radius = user["explore_radius_km"]
            nearby_places = places[places["distance_km"] <= explore_radius * 1.5].copy()
            
            if len(nearby_places) == 0:
                continue
            
            nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / explore_radius)
            
            n_interactions = random.randint(*persona["interactions_per_trip"])
            
            # fetch_google_places Limit if abandonment
            if abandonment["will_abandon"]:
                n_interactions = min(n_interactions, abandonment["abandon_after_n_views"])
            
            n_interactions = min(n_interactions, len(nearby_places))
            
            sampled_places = nearby_places.sample(
                n=n_interactions, weights="weight", replace=False
            )
            
            # Generate interactions
            for position, (_, place) in enumerate(sampled_places.iterrows(), 1):
                distance = place["distance_km"]
                review_count = get_poi_calibrated_review_count(place.get("category", ""))
                
                # Calculate rating (same as base)
                rating = calculate_realistic_rating(
                    user, place, distance, season, is_weekend, review_count
                )
                
                if is_trip_planning:
                    rating += calculate_preference_boost(trip_prefs, place)
                    rating += calculate_context_adjustment(context, place, season)
                
                rating = round(np.clip(rating, 1.0, 5.0), 1)
                
                # fetch_google_places Calculate uncertainty
                uncertainty_metrics = calculate_uncertainty(
                    user, place, context, review_count
                )
                
                # fetch_google_places Calculate session fatigue
                session_fatigue = calculate_session_fatigue(position)
                
                # fetch_google_places Enhanced dwell time
                dwell_time = calculate_advanced_dwell_time(
                    rating, position, session_fatigue, review_count
                )
                
                # fetch_google_places Enhanced booking
                price_match = place.get("price_level", 3) <= user["price_sensitivity"]
                booking_likelihood = calculate_booking_likelihood(
                    rating, uncertainty_metrics["prediction_uncertainty"],
                    price_match, review_count
                )
                booked = random.random() < booking_likelihood
                
                # Store feedback
                feedback_rows.append({
                    # Base features
                    "user_id": user["user_id"],
                    "place_id": place["place_id"],
                    "feedback_rating": rating,
                    "distance_from_home_km": round(distance, 2),
                    "clicked": True,
                    "booked": booked,
                    "timestamp": trip_date.isoformat(),
                    "season": season,
                    "is_weekend": is_weekend,
                    "review_count": review_count,
                    
                    # Trip preferences
                    **trip_prefs,
                    
                    # Context
                    **context,
                    
                    "interaction_type": interaction_type,
                    
                    # fetch_google_places Advanced features
                    **session_metrics,
                    "position": position,
                    "position_bias": calculate_position_bias(position),
                    "session_fatigue": session_fatigue,
                    "dwell_time_seconds": dwell_time,
                    **uncertainty_metrics,
                    "booking_likelihood": round(booking_likelihood, 3),
                    "session_abandoned": abandonment["will_abandon"],
                    "abandonment_reason": abandonment.get("abandonment_reason", "none"),
                })
                
                # Stop if abandonment point reached
                if abandonment["will_abandon"] and position >= abandonment["abandon_after_n_views"]:
                    break
        
        if (idx + 1) % 50 == 0:
            print(f"  {idx + 1}/{len(users)} users...")
    
    # Save
    feedback_df = pd.DataFrame(feedback_rows)
    out_path = PROCESSED_DIR / "feedback_advanced.csv"
    feedback_df.to_csv(out_path, index=False)
    
    print(f"\n[SUCCESS] Generated {len(feedback_df)} interactions")
    print(f"   Booking rate: {feedback_df['booked'].mean():.1%}")
    print(f"   Avg confidence: {feedback_df['prediction_confidence'].mean():.2f}")
    print(f"   Abandonment rate: {feedback_df['session_abandoned'].mean():.1%}")
    print(f"\n[SUCCESS] Saved to: {out_path}")
    
    return feedback_df

if __name__ == "__main__":
    generate_advanced_behavior()