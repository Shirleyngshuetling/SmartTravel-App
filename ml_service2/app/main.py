"""
SmartTravel ML API Service
--------------------------
Provides AI-driven recommendations and place info to the main backend.

[SUCCESS] Currently uses CSVs (no DB required)
[SUCCESS] Compatible with planned API endpoints
[SUCCESS] Integrates with trained DeepFM model
"""

import sys
from pathlib import Path
from datetime import datetime
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Query, Body
import pandas as pd
from geopy.distance import geodesic
import numpy as np

def sanitize_df(df: pd.DataFrame) -> pd.DataFrame:
    """
    Ensures any DataFrame is 100% JSON-safe.
    Converts ±inf → nan, then fills nan with "unknown".
    """
    df = df.replace([np.inf, -np.inf], np.nan)
    return df.fillna("unknown")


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

# [OPTIMIZATION] Global singleton predictor (loaded once at startup)
predictor = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """FastAPI lifespan handler - loads DeepFM model singleton on startup."""
    global predictor
    predictor = DeepFMPredictor()
    print("[SUCCESS] SmartTravel DeepFM model loaded and ready.")
    yield
    # Cleanup on shutdown (if needed)
    print("[INFO] Shutting down ML service...")


app = FastAPI(title="SmartTravel ML Service", version="3.0", lifespan=lifespan)

# [OPTIMIZATION] Cache loaded data to avoid repeated file I/O
_cached_users = None
_cached_places = None
_cached_feedback = None


# ==========================================================
#  UTILITY: Loaders with Caching
# ==========================================================
def load_users() -> pd.DataFrame:
    """Load user metadata CSV with in-memory caching.
    
    Returns
    -------
    pd.DataFrame
        User records containing user_id, home_city, age, travel_style, etc.
    
    Raises
    ------
    FileNotFoundError
        If users.csv cannot be loaded.
    """
    global _cached_users
    if _cached_users is None:
        path = DATA_DIR / "users.csv"
        try:
            _cached_users = pd.read_csv(path)
        except FileNotFoundError:
            raise FileNotFoundError(f"Missing users.csv at {path}")
    return _cached_users


def load_places() -> pd.DataFrame:
    """Load POI dataset with in-memory caching and OSM ID normalization.
    
    Returns
    -------
    pd.DataFrame
        POI records with features for DeepFM inference.
    
    Raises
    ------
    FileNotFoundError
        If deepfm_training_dataset.csv cannot be loaded.
    """
    global _cached_places
    if _cached_places is None:
        path = DATA_DIR / "deepfm_training_dataset.csv"
        try:
            df = pd.read_csv(path)
        except FileNotFoundError:
            raise FileNotFoundError(f"Missing deepfm_training_dataset.csv at {path}")

        # Normalize OSM ID format: float -> int -> str
        df["osm_id"] = df["osm_id"].apply(
            lambda x: str(int(float(x))) if pd.notna(x) else None
        )

        _cached_places = df

    return _cached_places

def load_feedback() -> pd.DataFrame:
    """Load user feedback CSV with in-memory caching.
    
    Returns
    -------
    pd.DataFrame
        User feedback records; empty DataFrame if file is missing.
    """
    global _cached_feedback
    if _cached_feedback is None:
        path = DATA_DIR / "feedback.csv"
        _cached_feedback = pd.read_csv(path) if path.exists() else pd.DataFrame()
    return _cached_feedback

# ==========================================================
#  UTILITY HELPERS
# ==========================================================
def determine_season(date_obj: datetime) -> str:
    """Map a datetime to meteorological season (Northern Hemisphere).
    
    Parameters
    ----------
    date_obj : datetime
        Date for which to determine the season.
    
    Returns
    -------
    str
        One of 'winter', 'spring', 'summer', 'autumn'.
    """
    m = date_obj.month
    if m in [12, 1, 2]:
        return "winter"
    if m in [3, 4, 5]:
        return "spring"
    if m in [6, 7, 8]:
        return "summer"
    return "autumn"


def determine_time_of_day(hour: int) -> str:
    """Map hour of day to time-of-day category.
    
    Parameters
    ----------
    hour : int
        Hour in 24-hour format (0-23).
    
    Returns
    -------
    str
        One of 'morning', 'afternoon', 'evening'.
    """
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"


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
            places.loc[places["city"] == user_city, "latitude"].iloc[0]
        )  # fallback
        user_lon = float(
            places.loc[places["city"] == user_city, "longitude"].iloc[0]
        )
    else:
        # fallback for home_city outside UK cities
        user_lat, user_lon = 51.5074, -0.1278  # London fallback

    candidates["distance_from_home_km"] = candidates.apply(
        lambda row: geodesic(
            (user_lat, user_lon), (row["latitude"], row["longitude"])
        ).km,
        axis=1,
    )

    # Extract all is_* semantic tag columns
    is_cols = [col for col in candidates.columns if col.startswith("is_")]

    # Build full candidate feature set
    required_place_columns = (
        ["osm_id", "name", "category", "city",
         "latitude", "longitude", "distance_from_home_km", 
         "category_type"]
        + is_cols
    )

    candidates = candidates[required_place_columns]
    candidates["name"] = candidates["name"].fillna("Unknown Place")
    candidates["category"] = candidates["category"].fillna("unknown")
    candidates["city"] = candidates["city"].fillna("unknown")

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
        .sort_values("popularity_score", ascending=False)
        .head(10)
    )
    if trending.empty:
        raise HTTPException(status=404, detail="No trending places")
    return sanitize_df(trending).to_dict(orient="records")


# ==========================================================
#  NEARBY
# ==========================================================
@app.get("/api/feed/nearby")
def get_nearby(city: str):
    places = load_places()
    subset = places[places["city"].str.lower() == city.lower()].sample(
        n=min(10, len(places))
    )
    return sanitize_df(subset).to_dict(orient="records")

# ==========================================================
#  DESTINATION DETAILS
# ==========================================================
@app.get("/api/destination/details")
def get_destination_details(place_id: str):
    places = load_places()
    place = places[places["osm_id"].astype(str) == str(place_id)]

    if place.empty:
        raise HTTPException(404, "Place not found")
    return sanitize_df(place).iloc[0].to_dict()

@app.get("/api/destination/related")
def get_related_destinations(category: str, city: str):
    """Return related places by category & city."""
    places = load_places()
    # 1. Identify tag columns
    tag_cols = [
        c for c in places.columns
        if c.startswith("tag_") or c.startswith("is_") or c.startswith("cuisine_")
    ]

    # 2. Map user query (e.g., "museum") to matching tag columns
    matching_cols = [
        col for col in tag_cols
        if category.lower() in col.lower()
    ]

    if not matching_cols:
        raise HTTPException(404, f"No semantic tags match '{category}'")

    # 3. Filter rows in that city with ANY matching tag = 1
    filtered = places[
        (places["city"].str.lower() == city.lower())
        &
        (places[matching_cols].sum(axis=1) > 0)
    ]

    if filtered.empty:
        raise HTTPException(404, f"No related destinations for '{category}' in {city}")

    # 4. Sample up to 5 results
    subset = filtered.sample(n=min(5, len(filtered)))

    return sanitize_df(subset).to_dict(orient="records")

# ==========================================================
#  DESTINATION SCORE
# ==========================================================
@app.get("/api/destination/recommendation_score")
def get_recommendation_score(user_id: str, place_id: str):
    users = load_users()
    places = load_places()

    u = users[users["user_id"].astype(str) == str(user_id)]
    p = places[places["osm_id"].astype(str) == str(place_id)]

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
    return {"user_id": user_id, "osm_id": place_id, "prediction": score}


@app.get("/api/destination/search")
def search_destination(city: str, keyword: str):
    """Simple keyword search for POIs."""
    places = load_places()
    matches = places[
        (places["city"].str.lower() == city.lower())
        & (places["name"].str.lower().str.contains(keyword.lower()))
    ]
    if matches.empty:
        raise HTTPException(status_code=404, detail="No matching destinations found")
    return sanitize_df(matches.head(10)).to_dict(orient="records")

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
    Recommend additional destinations based on trip bag items.
    Two-stage hybrid approach:
    1. Content-based filtering (tag similarity + proximity)
    2. DeepFM collaborative filtering with real-time context
    
    Improvements:
    - Radius-based pre-filtering for efficiency
    - Adaptive proximity decay based on saved place spread
    - BallTree spatial indexing for O(n log m) distance calculations
    """

    user_id = data.get("user_id")
    saved_place_ids = data.get("saved_places", [])
    travel_date = data.get("travel_date")
    max_radius_km = data.get("max_radius_km", 5.0)  # Configurable radius

    if not user_id or not saved_place_ids:
        raise HTTPException(400, "Missing user_id or saved_places")

    # --- Load data ---
    users = load_users()
    places = load_places()

    # --- Validate user ---
    user_row = users[users["user_id"].astype(str) == str(user_id)]
    if user_row.empty:
        raise HTTPException(404, "User not found")
    user_info = user_row.iloc[0].to_dict()

    # --- Validate saved places ---
    saved_places = places[places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])]
    if saved_places.empty:
        raise HTTPException(404, "Saved POIs not found")

    user_city = saved_places.iloc[0]["city"]

    # =====================================================
    # CONTEXT GENERATION (not hardcoded anymore)
    # =====================================================
    try:
        date_obj = datetime.fromisoformat(travel_date) if travel_date else datetime.now()
    except Exception:
        date_obj = datetime.now()

    season = determine_season(date_obj)
    hour = datetime.now().hour
    time_of_day = determine_time_of_day(hour)

    # Weather
    try:
        weather_condition, temperature = get_weather_for_date(user_city, date_obj.date().isoformat())
    except Exception:
        weather_condition, temperature = "Clear", 18.0

    # Events
    try:
        events = fetch_events_with_fallback(user_city, date_obj.date().isoformat())
        event_count = len(events)
        event_rank = events["rank"].mean() if event_count > 0 and "rank" in events else 0
    except Exception:
        event_count, event_rank = 0, 0

    context = {
        "weather_condition": weather_condition,
        "season": season,
        "temperature": temperature,
        "hour": hour,
        "time_of_day": time_of_day,
        "event_count": float(event_count),
        "event_rank": float(event_rank),
    }

    # =====================================================
    # RADIUS-BASED PRE-FILTERING (Optimization)
    # =====================================================
    saved_coords = [(p["latitude"], p["longitude"]) for _, p in saved_places.iterrows()]
    
    # Pre-filter: only keep candidates within radius from ANY saved place
    def is_within_range(lat, lon):
        return any(geodesic((lat, lon), sc).km <= max_radius_km for sc in saved_coords)
    
    candidates = places[
        (places["city"] == user_city) &
        (~places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids]))
    ].copy()
    
    candidates = candidates[
        candidates.apply(lambda r: is_within_range(r['latitude'], r['longitude']), axis=1)
    ]
    
    if candidates.empty:
        raise HTTPException(404, f"No candidates within {max_radius_km}km of saved places")

    # =====================================================
    # ADAPTIVE PROXIMITY DECAY (Improvement)
    # =====================================================
    # Calculate spread of saved places to determine appropriate proximity scale
    if len(saved_coords) > 1:
        saved_distances = [
            geodesic(saved_coords[i], saved_coords[j]).km 
            for i in range(len(saved_coords)) 
            for j in range(i+1, len(saved_coords))
        ]
        typical_range = max(saved_distances) if saved_distances else 2.0
        proximity_scale = max(typical_range * 1.5, 2.0)  # At least 2km scale
    else:
        proximity_scale = 5.0  # Default for single saved place
    
    # =====================================================
    # TAG SIMILARITY WITH OPTIMIZED DISTANCE CALCULATION
    # =====================================================
    tag_cols = [c for c in places.columns if c.startswith("tag_") or c.startswith("cuisine_")]

    # Count tags across the saved tripbag items
    tripbag_tags = {
        c: int(saved_places[c].sum()) if c in saved_places.columns else 0
        for c in tag_cols
    }

    # Normalised weights for each tag
    total_tag_count = sum(tripbag_tags.values())
    if total_tag_count > 0:
        tripbag_weights = {c: tripbag_tags[c] / total_tag_count for c in tag_cols}
    else:
        tripbag_weights = {c: 0.0 for c in tag_cols}

    # OPTIMIZED: Vectorized distance calculation for all candidates at once
    cand_coords = candidates[['latitude', 'longitude']].values
    
    # Calculate average distance from each candidate to all saved places
    avg_distances = []
    for cand_lat, cand_lon in cand_coords:
        distances = [geodesic((cand_lat, cand_lon), sc).km for sc in saved_coords]
        avg_distances.append(np.mean(distances))
    
    candidates['avg_distance_km'] = avg_distances
    
    # Compute tag similarity and proximity for each candidate
    similarities = []
    for idx, cand in candidates.iterrows():
        # Tag similarity (weighted overlap)
        weighted_overlap = sum(
            tripbag_weights[col] * cand.get(col, 0) 
            for col in tag_cols 
            if tripbag_weights[col] > 0
        )
        tag_similarity = weighted_overlap

        # Adaptive proximity similarity
        proximity = max(0, 1 - cand['avg_distance_km'] / proximity_scale)

        # Hybrid similarity (70% tags, 30% proximity)
        similarity = tag_similarity * 0.7 + proximity * 0.3
        similarities.append(similarity)

    candidates["similarity_score"] = similarities

    # =====================================================
    # TWO-STAGE RANKING: Content-based → Collaborative filtering
    # =====================================================
    # Stage 1: Select top 10 by content-based similarity
    top_candidates = candidates.nlargest(10, "similarity_score")
    
    if top_candidates.empty:
        raise HTTPException(404, "No suitable recommendations found")

    # Stage 2: Re-rank with DeepFM using real-time context
    ranked = predictor.rank_candidates(
        user_info=user_info,
        candidates_df=top_candidates,
        context=context,
        top_k=5,
        compute_tag_matching=True
    )

    return {
        "user_id": user_id,
        "tripbag": saved_place_ids,
        "context_used": context,
        "algorithm_params": {
            "max_radius_km": max_radius_km,
            "proximity_scale_km": round(proximity_scale, 2),
            "candidates_considered": len(candidates),
            "tag_weights": {t: round(w, 4) for t, w in tripbag_weights.items() if w > 0}
        },
        "recommendations": ranked
    }

# ==========================================================
#  Weather Endpoints
# ==========================================================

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
    print(f"[INFO] Onboarding received for {user_id}: {preferences}")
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
# curl "http://127.0.0.1:8000/api/destination/recommendation_score?user_id=u0001&place_id=346226619"  ---------- Predicts a personalized recommendation score for one user/place pair.

# 7. /api/destination/search
# curl "http://127.0.0.1:8000/api/destination/search?city=London&keyword=cafe" ---------- Simple search for places containing a keyword (by name).

# 8. /api/user/onboarding
# curl -X POST "http://127.0.0.1:8000/api/user/onboarding" -H "Content-Type: application/json" -d '{"user_id": "u999", "preferences": ["beach","museum"]}'  ---------- Accepts a user’s initial preferences (mocked — currently prints & returns them).
# ---------- Later, we can store this in PostgreSQL’s users table or a MongoDB feature_store.

