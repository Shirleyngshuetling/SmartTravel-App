"""
main.py — SmartTravel ML API
Context-aware travel recommendations using DeepFM
"""
import sys, os, pandas as pd
from fastapi import FastAPI, HTTPException
from datetime import datetime

# --- Local imports ---
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from database.db_connect import get_postgres_conn, get_mongo_db
from data.api_fetch_event_predictHQ import fetch_live_events
from data.api_fetch_openWeather import fetch_weather
from model.deepfm_predict import DeepFMPredictor

# --- Initialize FastAPI ---
app = FastAPI(title="SmartTravel Recommender API")

# --- Globals ---
pg_conn = None
mongo_db = None
predictor = None

@app.on_event("startup")
def startup_event():
    """Load model and connect to databases."""
    global predictor, pg_conn, mongo_db
    predictor = DeepFMPredictor()
    pg_conn = get_postgres_conn()
    mongo_db = get_mongo_db()
    print("✅ SmartTravel model and databases initialized.")

@app.post("/recommend")
def recommend(user_id: str, city: str, travel_date: str):
    """Return top recommendations for a user given city and date."""
    # --- 1️⃣ Get user info ---
    users = pd.read_csv("data/processed/users.csv")
    matched_users = users.query("user_id == @user_id")
    if matched_users.empty:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")

    user_info = matched_users.iloc[0].to_dict()

    # --- 2️⃣ Fetch context data ---
    try:
        weather_data = fetch_weather(city)
    except Exception as e:
        print(f"⚠️ Weather fetch failed: {e}")
        weather_data = {"weather": "clear", "temp": 20}

    try:
        events = fetch_live_events(city, travel_date)
    except Exception as e:
        print(f"⚠️ Event fetch failed: {e}")
        events = []

    event_count = len(events)
    avg_event_ratings = sum(e.get("rank", 0) for e in events) / event_count if event_count else 0

    context = {
        "weather": weather_data["weather"],
        "temp": weather_data["temp"],
        "event_count": event_count,
        "avg_event_ratings": avg_event_ratings,
    }

    # --- 3️⃣ Get candidate places ---
    places = pd.read_csv("data/processed/places.csv")
    candidates = places[places["city"].str.lower() == city.lower()][
        ["place_id", "place_name", "category", "city", "place_rating", "price_level"]
    ]

    # --- 4️⃣ Rank and recommend ---
    results = predictor.rank_candidates(user_info, candidates, context, top_k=5)

    return {
        "timestamp": datetime.now().isoformat(),
        "city": city,
        "context": context,
        "recommendations": results,
    }
