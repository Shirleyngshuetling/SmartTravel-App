"""
SmartTravel ML API Service
--------------------------
Provides AI-driven recommendations and place info to the main backend.

✅ Currently uses CSVs (no DB required)
✅ Compatible with planned API endpoints
✅ Integrates with trained DeepFM model
"""

import sys, os
from pathlib import Path
from datetime import datetime
from fastapi import FastAPI, HTTPException, Query, Body
import pandas as pd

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
app = FastAPI(title="SmartTravel ML Service", version="2.0")

predictor = None


# ==========================================================
#  Startup
# ==========================================================
@app.on_event("startup")
def startup_event():
    global predictor
    predictor = DeepFMPredictor()
    print("✅ SmartTravel DeepFM model loaded and ready.")


# ==========================================================
#  Utility: Loaders (using CSVs)
# ==========================================================
def load_users():
    path = DATA_DIR / "users.csv"
    if not path.exists():
        raise FileNotFoundError("Missing users.csv")
    return pd.read_csv(path)

def load_places():
    path = DATA_DIR / "places_combined.csv"
    if not path.exists():
        raise FileNotFoundError("Missing places_combined.csv")
    return pd.read_csv(path)

def load_feedback():
    path = DATA_DIR / "feedback.csv"
    return pd.read_csv(path) if path.exists() else pd.DataFrame()


# ==========================================================
#  Feed Endpoints
# ==========================================================

@app.get("/api/feed/recommended")
def get_recommended(user_id: str, city: str, travel_date: str):
    """Generate personalized recommendations for a user."""
    users = load_users()
    user_row = users.query("user_id == @user_id")
    if user_row.empty:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")
    user_info = user_row.iloc[0].to_dict()

    # Context
    try:
        weather, temp = get_weather_for_date(city, travel_date)
    except Exception:
        weather, temp = "Clear", 20

    try:
        events = fetch_events_with_fallback(city, travel_date)
    except Exception:
        events = []

    valid_events = events.to_dict(orient="records")
    event_count = len(valid_events)
    
    avg_event_rank = (
        sum(e.get("rank", 0) for e in valid_events) / event_count 
        if event_count > 0 
        else 0
    )

    context = {"weather": weather, "temp": temp, "event_count": event_count, "avg_event_rank": avg_event_rank}

    # Candidates
    places = load_places()
    candidates = places[places["city"].str.lower() == city.lower()][
        ["place_id", "place_name", "category", "city", "place_rating", "price_level"]
    ]

    if candidates.empty:
        raise HTTPException(status_code=404, detail=f"No places found for city '{city}'")

    results = predictor.rank_candidates(user_info, candidates, context=context, top_k=10)

    return {
        "timestamp": datetime.now().isoformat(),
        "user": user_id,
        "city": city,
        "context": context,
        "recommendations": results,
    }


@app.get("/api/feed/trending")
def get_trending(city: str = Query(..., description="City name")):
    """Return top-rated trending places in a city."""
    places = load_places()
    trending = (
        places[places["city"].str.lower() == city.lower()]
        .sort_values("place_rating", ascending=False)
        .head(10)
    )
    if trending.empty:
        raise HTTPException(status_code=404, detail=f"No trending places in {city}")
    return trending.to_dict(orient="records")


@app.get("/api/feed/nearby")
def get_nearby(city: str):
    """Return nearby places in same city (simple version)."""
    places = load_places()
    subset = places[places["city"].str.lower() == city.lower()].sample(n=min(10, len(places)))
    return subset.to_dict(orient="records")


# ==========================================================
#  Destination Endpoints
# ==========================================================

@app.get("/api/destination/details")
def get_destination_details(place_id: str):
    """Get details for a specific destination."""
    places = load_places()
    place = places[places["place_id"] == place_id]
    if place.empty:
        raise HTTPException(status_code=404, detail=f"Destination '{place_id}' not found")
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


@app.get("/api/destination/recommendation_score")
def get_recommendation_score(user_id: str, place_id: str):
    """Predict recommendation score for one destination."""
    users = load_users()
    places = load_places()
    user_row = users.query("user_id == @user_id")
    place_row = places.query("place_id == @place_id")

    if user_row.empty or place_row.empty:
        raise HTTPException(status_code=404, detail="User or Place not found")

    row = {**user_row.iloc[0].to_dict(), **place_row.iloc[0].to_dict()}
    score = predictor.predict_score(row)
    return {"user_id": user_id, "place_id": place_id, "score": score}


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
#  Root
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

