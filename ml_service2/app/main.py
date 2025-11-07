"""
main.py
FastAPI service for context-aware travel recommendations using Factorization Machines (FM)
"""

from fastapi import FastAPI, Query
import pandas as pd
import joblib
import os
import xlearn as xl

from database.db_connect import get_postgres_conn, get_mongo_db
from data.api_fetch_event_predicthq import fetch_live_events

# Connect to PostgreSQL
pg_conn = get_postgres_conn()
cur = pg_conn.cursor()
cur.execute("SELECT COUNT(*) FROM events;")
print("Event count:", cur.fetchone())

# Connect to MongoDB
mongo_db = get_mongo_db()
print("Collections:", mongo_db.list_collection_names())

app = FastAPI()

# --- Paths ---
MODEL_DIR = "models"
DATA_DIR = "data"

FM_MODEL_FILE = os.path.join(MODEL_DIR, "fm_model.out")
ENCODERS_FILE = os.path.join(MODEL_DIR, "encoders.pkl")
ITEMS_FILE = os.path.join(DATA_DIR, "items.csv")

# --- Load FM model and encoders ---
print("🔁 Loading model and encoders...")
encoders = joblib.load(ENCODERS_FILE)
fm_model = xl.create_fm()
fm_model.setSigmoid()  # optional, for probability outputs
fm_model.setModel(FM_MODEL_FILE)

print("✅ Ready: Model and encoders loaded")

# --- Load items metadata (for returning names) ---
items_df = pd.read_csv(ITEMS_FILE)

# --- Utility: encode a single input using saved encoders ---
def encode_input(user_id, city_id, weather_code, hour, candidate_item_ids):
    df = pd.DataFrame({
        "user_id": [user_id] * len(candidate_item_ids),
        "item_id": candidate_item_ids,
        "city_id": [city_id] * len(candidate_item_ids),
        "condition_code": [weather_code] * len(candidate_item_ids),
        "hour": [hour] * len(candidate_item_ids)
    })

    # Apply encoders (same order as training)
    for col, le in encoders.items():
        if col in df.columns:
            # Unseen categories: fallback to 0
            df[col] = df[col].apply(lambda x: x if x in le.classes_ else le.classes_[0])
            df[col] = le.transform(df[col])
    return df

# --- API route: get recommendations ---
@app.get("/recommend")
def recommend(
    user_id: str = Query(..., description="User ID, e.g. u001"),
    city_id: int = Query(..., description="City ID from cities.csv"),
    weather_code: int = Query(..., description="Weather condition code (e.g. 800 for clear)"),
    hour: int = Query(..., ge=0, le=23, description="Hour of the day (0-23)")
):
    # Get all item IDs for the city
    candidate_items = items_df.loc[items_df["city_id"] == city_id, "item_id"].tolist()
    if not candidate_items:
        return {"error": f"No items found for city_id {city_id}"}

    # Encode inputs
    test_df = encode_input(user_id, city_id, weather_code, hour, candidate_items)

    # Save temp test file for FM model
    test_file = os.path.join(DATA_DIR, "tmp_test.csv")
    pred_file = os.path.join(DATA_DIR, "tmp_pred.txt")
    test_df.to_csv(test_file, index=False)

    # Predict scores
    fm_model.setTest(test_file)
    fm_model.predict(FM_MODEL_FILE, pred_file)

    # Read predictions
    preds = pd.read_csv(pred_file, header=None, names=["score"])
    results = items_df[items_df["item_id"].isin(candidate_items)].copy()
    results["score"] = preds["score"].values

    # Sort and return top N
    top_items = results.sort_values("score", ascending=False).head(10)
    return top_items[["item_id", "name", "categories", "score"]].to_dict(orient="records")


@app.post("/events")
def get_upcoming_events(city: str, travel_date: str):
    # Fetch live events from Google Places or Calendar
    events = get_events(city=user_city, country_code="GB", start_date=date_start, end_date=date_end)
    return {"city": city, "date": travel_date, "events": events}

@app.post("/recommend")
def recommend(user_id: str, city: str, travel_date: str, budget: float):
    events = fetch_live_events(city, travel_date)
    event_count = len(events)
    avg_rank = sum(e["rank"] for e in events) / event_count if event_count else 0
    # ...use event_count + avg_rank as model inputs
    return {"events": events[:5], "event_count": event_count, "avg_rank": avg_rank}