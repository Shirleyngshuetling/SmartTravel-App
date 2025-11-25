"""
SmartTravel ML API Service
--------------------------
Provides AI-driven recommendations and place info to the main backend.

✅ Currently uses CSVs (no DB required)
✅ Compatible with planned API endpoints
✅ Integrates with trained DeepFM model
"""

import sys
from pathlib import Path
from datetime import datetime
from fastapi import FastAPI, HTTPException, Query, Body
import pandas as pd
from geopy.distance import geodesic

# --- Ensure import paths ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.deepfm_predict import DeepFMPredictor
from data.data_fetch.runtime.fetch_weather_forecast import get_weather_for_date, get_openweather_forecast
from data.data_fetch.runtime.fetch_events import fetch_events_with_fallback

# ==========================================================
#  Paths & Globals
# ==========================================================
DATA_DIR = PROJECT_ROOT / "data" / "processed"
app = FastAPI(title="SmartTravel ML Service", version="3.0")

# ✅ OPTIMIZATION: Global singleton predictor (loaded once at startup)
predictor = None

# ✅ OPTIMIZATION: Cache loaded data to avoid repeated file I/O
_cached_users = None
_cached_places = None
_cached_feedback = None


# ==========================================================
#  UTILITY: Loaders with Caching
# ==========================================================
def load_users():
    global _cached_users
    if _cached_users is None:
        path = DATA_DIR / "users.csv"
        if not path.exists():
            raise FileNotFoundError("Missing users.csv")
        _cached_users = pd.read_csv(path)
    return _cached_users


def load_places():
    global _cached_places
    if _cached_places is None:
        path = DATA_DIR / "places_combined.csv"
        if not path.exists():
            raise FileNotFoundError("Missing places_combined.csv")
        _cached_places = pd.read_csv(path)
    return _cached_places

def load_feedback():
    global _cached_feedback
    if _cached_feedback is None:
        path = DATA_DIR / "feedback.csv"
        _cached_feedback = pd.read_csv(path) if path.exists() else pd.DataFrame()
    return _cached_feedback

# ==========================================================
#  UTILITY HELPERS
# ==========================================================
def determine_season(date_obj: datetime):
    m = date_obj.month
    if m in [12, 1, 2]:
        return "winter"
    if m in [3, 4, 5]:
        return "spring"
    if m in [6, 7, 8]:
        return "summer"
    return "autumn"


def determine_time_of_day(hour: int):
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"


# ==========================================================
#  STARTUP
# ==========================================================
@app.on_event("startup")
def startup_event():
    global predictor
    predictor = DeepFMPredictor()
    print("✅ SmartTravel DeepFM model loaded and ready.")


# ==========================================================
#  RECOMMENDED FEED (FIXED)
# ==========================================================
@app.get("/api/feed/recommended")
def get_recommended(user_id: str, city: str, travel_date: str):
    """
    Fully context-aware, DeepFM-compatible recommendation endpoint.
    This version passes EVERY required feature to the model.
    """

    # --- Load user ---
    users = load_users()
    user_row = users.query("user_id == @user_id")
    if user_row.empty:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")
    user_info = user_row.iloc[0].to_dict()

    # --- Convert travel date ---
    try:
        date_obj = datetime.fromisoformat(travel_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid travel_date format")

    # --- Determine season + time ---
    hour = 14  # assume afternoon default
    season = determine_season(date_obj)
    time_of_day = determine_time_of_day(hour)

    # --- Weather ---
    try:
        weather, temp = get_weather_for_date(city, travel_date)
    except Exception:
        weather, temp = "Clear", 16.0

    # --- Events ---
    try:
        events = fetch_events_with_fallback(city, travel_date)
    except Exception:
        events = pd.DataFrame()

    event_count = len(events)
    event_rank = (
        events["rank"].mean() if "rank" in events.columns and event_count > 0 else 0.0
    )

    # --- Build FULL CONTEXT (DeepFM Compatible) ---
    context = {
        "season": season,
        "hour": hour,
        "time_of_day": time_of_day,
        "weather_condition": weather,
        "temperature": temp,
        "event_count": float(event_count),
        "event_rank": float(event_rank),
    }

    # ======================================================
    # LOAD PLACES AND PREPARE CANDIDATES
    # ======================================================
    places = load_places()

    # Only consider places in the city
    candidates = places[places["city"].str.lower() == city.lower()].copy()
    if candidates.empty:
        raise HTTPException(status_code=404, detail=f"No places found in {city}")

    # Add distance feature
    user_city = user_info["home_city"]
    if user_city in places["city"].unique():
        user_lat = float(
            places.loc[places["city"] == user_city, "lat"].iloc[0]
        )  # fallback
        user_lon = float(
            places.loc[places["city"] == user_city, "lon"].iloc[0]
        )
    else:
        # fallback for home_city outside UK cities
        user_lat, user_lon = 51.5074, -0.1278  # London fallback

    candidates["distance_from_home_km"] = candidates.apply(
        lambda row: geodesic(
            (user_lat, user_lon), (row["lat"], row["lon"])
        ).km,
        axis=1,
    )

    # Extract all is_* semantic tag columns
    is_cols = [col for col in candidates.columns if col.startswith("is_")]

    # Build full candidate feature set
    required_place_columns = (
        ["place_id", "place_name", "category", "city",
         "place_rating", "price_level",
         "lat", "lon", "distance_from_home_km"]
        + is_cols
    )

    candidates = candidates[required_place_columns]

    # ======================================================
    # RANK CANDIDATES USING DEEPFM
    # ======================================================
    results = predictor.rank_candidates(
        user_info=user_info,
        candidates_df=candidates,
        context=context,
        top_k=50,
        compute_tag_matching=True,
    )

    # ======================================================
    # RETURN RESPONSE
    # ======================================================
    return {
        "timestamp": datetime.now().isoformat(),
        "user_id": user_id,
        "city": city,
        "context_used": context,
        "recommendations": results,
    }


# ==========================================================
#  TRENDING
# ==========================================================
@app.get("/api/feed/trending")
def get_trending(city: str):
    places = load_places()
    trending = (
        places[places["city"].str.lower() == city.lower()]
        .sort_values("place_rating", ascending=False)
        .head(10)
    )
    if trending.empty:
        raise HTTPException(status=404, detail="No trending places")
    return trending.to_dict(orient="records")


# ==========================================================
#  NEARBY
# ==========================================================
@app.get("/api/feed/nearby")
def get_nearby(city: str):
    places = load_places()
    subset = places[places["city"].str.lower() == city.lower()].sample(
        n=min(10, len(places))
    )
    return subset.to_dict(orient="records")


# ==========================================================
#  DESTINATION DETAILS
# ==========================================================
@app.get("/api/destination/details")
def get_destination_details(place_id: str):
    places = load_places()
    place = places[places["place_id"] == place_id]
    if place.empty:
        raise HTTPException(404, "Place not found")
    return place.iloc[0].to_dict()

@app.get("/api/destination/related")
def get_related_destinations(category: str, city: str):
    """Return related places by category & city."""
    places = load_places()
    subset = places[
        (places["category"].str.lower() == category.lower())
        & (places["city"].str.lower() == city.lower())
    ].sample(n=min(5, len(places)))
    return subset.to_dict(orient="records")

# ==========================================================
#  DESTINATION SCORE
# ==========================================================
@app.get("/api/destination/recommendation_score")
def get_recommendation_score(user_id: str, place_id: str):
    users = load_users()
    places = load_places()

    u = users[users["user_id"] == user_id]
    p = places[places["place_id"] == place_id]

    if u.empty or p.empty:
        raise HTTPException(404, "User or place not found")

    row = {
        **u.iloc[0].to_dict(),
        **p.iloc[0].to_dict(),
        "temperature": 15.0,
        "weather_condition": "Clear",
        "season": "summer",
        "hour": 14,
        "time_of_day": "afternoon",
        "event_count": 0,
        "event_rank": 0,
        "distance_from_home_km": 5.0,
    }

    score = predictor.predict_score(row)
    return {"user_id": user_id, "place_id": place_id, "prediction": score}


@app.get("/api/destination/search")
def search_destination(city: str, keyword: str):
    """Simple keyword search for POIs."""
    places = load_places()
    matches = places[
        (places["city"].str.lower() == city.lower())
        & (places["place_name"].str.lower().str.contains(keyword.lower()))
    ]
    if matches.empty:
        raise HTTPException(status_code=404, detail="No matching destinations found")
    return matches.head(10).to_dict(orient="records")

# ==========================================================
#  Smart Recommendation in Tripbag
# ==========================================================

# need from backend
# POST /api/tripbag/smart_recommend
# Content-Type: application/json

# {
#   "user_id": "u0001",
#   "saved_places": ["google_123", "osm_567"]
# }

@app.post("/api/tripbag/smart_recommend")
def smart_recommend(data: dict = Body(...)):
    """
    Recommend additional destinations based on trip bag items (content-based similarity).
    Recommends places similar to what's in the trip bag, NOT based on user preferences.
    """
    user_id = data.get("user_id", "u0001")
    saved_place_ids = data.get("saved_places", [])

    if not saved_place_ids:
        raise HTTPException(status_code=400, detail="No saved places provided.")

    # Load resources
    users = load_users()
    places = load_places()

    user_row = users.query("user_id == @user_id")
    if user_row.empty:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")

    user_info = user_row.iloc[0].to_dict()

    # Get saved places
    saved_places = places[places["place_id"].isin(saved_place_ids)]
    if saved_places.empty:
        raise HTTPException(status_code=404, detail="Saved POIs missing")

    user_city = saved_places.iloc[0]["city"]

    # ✅ Extract collective tags from ALL saved places (trip bag profile)
    is_cols = [col for col in places.columns if col.startswith("is_")]
    
    # Aggregate tags: if ANY saved place has a tag, include it in trip bag profile
    tripbag_tags = {}
    for col in is_cols:
        tripbag_tags[col] = int(saved_places[col].sum() > 0)  # 1 if any place has this tag
    
    # Get categories from saved places
    saved_categories = set(saved_places["category"].dropna().unique())
    
    # Get average price level from saved places
    avg_saved_price = saved_places["price_level"].mean()

    # Simple context
    context = {
        "weather_condition": "Clear",
        "season": "summer",
        "temperature": 22,
        "hour": 14,
        "time_of_day": "afternoon",
        "event_count": 0,
        "event_rank": 0,
    }

    # Candidate POIs (same city, excluding saved)
    candidates = places[
        (places["city"] == user_city)
        & (~places["place_id"].isin(saved_place_ids))
    ].copy()

    # ✅ Compute similarity scores based on trip bag content
    similarity_scores = []
    
    for idx, candidate in candidates.iterrows():
        # Tag overlap with trip bag profile
        candidate_tags = {col: candidate[col] for col in is_cols}
        tag_overlap = sum(tripbag_tags[col] == 1 and candidate_tags[col] == 1 for col in is_cols)
        tripbag_tag_count = sum(tripbag_tags.values())
        
        tag_similarity = tag_overlap / max(tripbag_tag_count, 1)
        
        # Category similarity
        category_match = 1.0 if candidate["category"] in saved_categories else 0.0
        
        # Price similarity
        price_diff = abs(candidate.get("price_level", 2) - avg_saved_price)
        price_similarity = max(0.0, 1.0 - (price_diff / 4.0))
        
        # Combined similarity score (weighted)
        similarity = (
            tag_similarity * 0.5 +
            category_match * 0.3 +
            price_similarity * 0.2
        )
        
        similarity_scores.append(similarity)
    
    candidates["similarity_score"] = similarity_scores
    
    # Sort by similarity and get top recommendations
    top_candidates = candidates.nlargest(10, "similarity_score")

    # Rank with ML model for final ordering
    ranked = predictor.rank_candidates(
        user_info=user_info,
        candidates_df=top_candidates,
        context=context,
        top_k=5,
        compute_tag_matching=True
    )

    # --- Build explanations based on TRIP BAG similarity ---
    enriched_results = []
    
    # Get trip bag tag names for explanation
    tripbag_tag_names = [col.replace("is_", "") for col in is_cols if tripbag_tags[col] == 1]

    for rec in ranked:
        place_row = places[places["place_id"] == rec["place_id"]].iloc[0]
        
        # --- Similarity Score (to trip bag, not user wants) ---
        place_tags = [col.replace("is_", "") 
                      for col in is_cols 
                      if place_row.get(col) == 1]
        matching_tripbag_tags = list(set(tripbag_tag_names) & set(place_tags))
        
        similarity_score = len(matching_tripbag_tags) / max(len(tripbag_tag_names), 1)

        # --- Category Match ---
        category_match = place_row.get("category") in saved_categories

        # --- Price Similarity ---
        place_price = place_row.get("price_level", 2)
        price_diff = abs(place_price - avg_saved_price)
        price_similarity = max(0.0, 1.0 - (price_diff / 4.0))

        # --- Distance from saved places (proximity) ---
        # Calculate average distance to saved places
        saved_coords = [(p["lat"], p["lon"]) for _, p in saved_places.iterrows()]
        place_coord = (place_row["lat"], place_row["lon"])
        avg_distance = sum(geodesic(place_coord, sc).km for sc in saved_coords) / len(saved_coords)
        
        proximity_score = max(0.0, 1.0 - (avg_distance / 10.0))  # Within 10km is ideal

        # --- Weather Score ---
        category = str(place_row.get("category", "")).lower()
        if context["weather_condition"] in ["Rain", "Snow"]:
            if "park" in category or "outdoor" in category:
                weather_score = 0.2
            else:
                weather_score = 0.9
        else:
            weather_score = 0.8

        enriched_results.append({
            **rec,
            "explanation": {
                "similarity_score": round(similarity_score, 2),
                "matching_tags": matching_tripbag_tags,
                "tripbag_tags": tripbag_tag_names[:10],  # Show what trip bag contains
                "category_match": category_match,
                "price_similarity": round(price_similarity, 2),
                "proximity_score": round(proximity_score, 2),
                "weather_score": round(weather_score, 2),
                "avg_distance_km": round(avg_distance, 1),
                "season": context["season"],
                "weather_condition": context["weather_condition"]
            }
        })

    return {
        "user_id": user_id,
        "tripbag": saved_place_ids,
        "tripbag_profile": {
            "categories": list(saved_categories),
            "tags": tripbag_tag_names[:15],
            "avg_price_level": round(avg_saved_price, 1)
        },
        "recommendations": enriched_results
    }

# ==========================================================
#  Weather Endpoints
# ==========================================================

@app.get("/api/weather/current")
def get_current_weather(city: str):
    today = datetime.now()
    return {"status": "success", "weather": get_openweather_forecast(city, today)}
    
# ==========================================================
#  Onboarding
# ==========================================================

@app.post("/api/user/onboarding")
def user_onboarding(data: dict = Body(...)):
    """
    Save user onboarding preferences.
    Currently mocked — would normally insert into DB.
    """
    user_id = data.get("user_id", "new_user")
    preferences = data.get("preferences", [])
    print(f"🧭 Onboarding received for {user_id}: {preferences}")
    return {"status": "success", "user_id": user_id, "preferences": preferences}


# ==========================================================
#  ROOT
# ==========================================================
@app.get("/")
def root():
    return {
        "message": "SmartTravel ML API running",
        "endpoints": [
            "/api/feed/recommended",
            "/api/feed/trending",
            "/api/feed/nearby",
            "/api/destination/details",
            "/api/destination/recommendation_score",
            "/api/destination/search",
            "/api/user/onboarding",
        ],
    }

# Test example 


# curl http://127.0.0.1:8000/  -------- Returns a simple message confirming the ML service is running.

# 1. /api/feed/recommended
# curl "http://127.0.0.1:8000/api/feed/recommended?user_id=u001&city=London&travel_date=2025-12-10" 
#  ------- GET — Personalized DeepFM recommendations for a given user, city, and travel date.
#  ------- Fetches weather + events automatically.

# 2. /api/feed/trending
# curl "http://127.0.0.1:8000/api/feed/trending?city=London"  --------- — Returns top-rated places in a city (sorted by rating).

# 3. /api/feed/nearby
# curl "http://127.0.0.1:8000/api/feed/nearby?city=London" ---------- — Returns a few random nearby POIs within the same city.

# 4. /api/destination/details
# curl "http://127.0.0.1:8000/api/destination/details?place_id=p_001"  ------------ — Returns full metadata for one destination (POI).

# 5. /api/destination/related
# curl "http://127.0.0.1:8000/api/destination/related?category=museum&city=London"  ---------- Returns related destinations (same category & city).

# 6. /api/destination/recommendation_score
# curl "http://127.0.0.1:8000/api/destination/recommendation_score?user_id=u001&place_id=p001"  ---------- Predicts a personalized recommendation score for one user/place pair.

# 7. /api/destination/search
# curl "http://127.0.0.1:8000/api/destination/search?city=London&keyword=cafe" ---------- Simple search for places containing a keyword (by name).

# 8. /api/user/onboarding
# curl -X POST "http://127.0.0.1:8000/api/user/onboarding" -H "Content-Type: application/json" -d '{"user_id": "u999", "preferences": ["beach","museum"]}'  ---------- Accepts a user’s initial preferences (mocked — currently prints & returns them).
# ---------- Later, we can store this in PostgreSQL’s users table or a MongoDB feature_store.

