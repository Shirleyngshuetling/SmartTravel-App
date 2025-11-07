
import requests, os
from dotenv import load_dotenv
from datetime import datetime, timedelta

load_dotenv()
API_TOKEN = os.getenv("PREDICTHQ_API_KEY")

"""
SmartTravel – PredictHQ Event Data Fetcher
------------------------------------------
Provides:
  1️⃣  Training Mode  (--mode train)
      -> Collects 30 days of upcoming events for multiple cities and
         saves both detailed and summarized CSVs for model training.

  2️⃣  Runtime Function  (fetch_live_events)
      -> Fetches live events for a specific city and travel date.
         Can be called directly from main.py FastAPI endpoints.

Requires:
  - Free API token from https://developer.predicthq.com/
  - .env file with: PREDICTHQ_API_KEY=your_token_here
"""

import os, sys, requests, pandas as pd, argparse
from datetime import datetime, timedelta
from dotenv import load_dotenv

# --- Allow importing model utils ---
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from model.utils import DATA_DIR

# Load environment variables
load_dotenv()
API_TOKEN = os.getenv("PREDICTHQ_API_KEY")
if not API_TOKEN:
    raise ValueError("⚠️  Missing PREDICTHQ_API_KEY in .env file!")

BASE_URL = "https://api.predicthq.com/v1/events/"
HEADERS = {"Authorization": f"Bearer {API_TOKEN}"}


# ============================================================
#  Core API Request
# ============================================================
def query_events(lat, lon, start_date, end_date, country="GB", limit=100):
    """Fetch events from PredictHQ between start_date and end_date."""
    params = {
        "within": f"50km@{lat},{lon}",
        "start.gte": start_date,
        "start.lte": end_date,
        "country": country,
        "limit": limit,
        "state": "active",
        "sort": "start",
    }

    res = requests.get(BASE_URL, headers=HEADERS, params=params)
    if res.status_code != 200:
        print(f"⚠️  PredictHQ request failed ({res.status_code}): {res.text}")
        return []

    return res.json().get("results", [])


# ============================================================
#  Runtime: Fetch live events for a specific city/date
# ============================================================
def fetch_live_events(city, travel_date):
    """Fetch events for the selected city and date (for API use)."""
    # Define a small lookup for major UK/Europe cities
    city_coords = {
        "London": "51.509865,-0.118092",
        "Manchester": "53.483959,-2.244644",
        "Birmingham": "52.4862,-1.8904",
        "Edinburgh": "55.953251,-3.188267",
        "Glasgow": "55.8642,-4.2518",
        "Paris": "48.8566,2.3522",
        "Berlin": "52.52,13.405",
        "Madrid": "40.4168,-3.7038"
    }

    if city not in city_coords:
        print(f"⚠️ City '{city}' not recognized. Add it to city_coords.")
        return []

    lat, lon = city_coords[city].split(",")
    dt = datetime.fromisoformat(travel_date)
    start = dt.strftime("%Y-%m-%d")
    end = (dt + timedelta(days=1)).strftime("%Y-%m-%d")

    events = query_events(lat, lon, start, end)
    results = []
    for e in events:
        results.append({
            "title": e.get("title"),
            "category": e.get("category"),
            "rank": e.get("rank", 0),
            "start": e.get("start"),
            "end": e.get("end"),
            "city": city,
        })

    print(f"✅ Found {len(results)} events for {city} on {travel_date}")
    return results


# ============================================================
#  Training: Build dataset for all SmartTravel cities
# ============================================================
def build_training_dataset():
    """Fetch 30 days of upcoming events for all SmartTravel cities."""
    cities = {
        "London": "51.509865,-0.118092",
        "Manchester": "53.483959,-2.244644",
        "Birmingham": "52.4862,-1.8904",
        "Edinburgh": "55.953251,-3.188267",
        "Glasgow": "55.8642,-4.2518",
        "Paris": "48.8566,2.3522",
        "Berlin": "52.52,13.405",
        "Madrid": "40.4168,-3.7038",
    }

    today = datetime.utcnow()
    start = today.strftime("%Y-%m-%d")
    end = (today + timedelta(days=30)).strftime("%Y-%m-%d")

    all_rows = []
    for city, coords in cities.items():
        lat, lon = coords.split(",")
        print(f"🔎 Fetching events for {city} ({start} → {end}) ...")
        events = query_events(lat, lon, start, end)
        for e in events:
            all_rows.append({
                "city": city,
                "title": e.get("title"),
                "category": e.get("category"),
                "rank": e.get("rank", 0),
                "start": e.get("start"),
            })

    # Save detailed list
    df = pd.DataFrame(all_rows)
    detailed_path = DATA_DIR / "processed" / "predicthq_events.csv"
    detailed_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(detailed_path, index=False)
    print(f"✅ Saved {len(df)} detailed events to {detailed_path}")

    # Save city-level summary
    summary = df.groupby("city").agg(
        event_count=("title", "count"),
        avg_rank=("rank", "mean")
    ).reset_index()
    summary_path = DATA_DIR / "processed" / "predicthq_event_summary.csv"
    summary.to_csv(summary_path, index=False)
    print(f"✅ Saved city-level summary to {summary_path}")


# ============================================================
#  CLI entrypoint
# ============================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SmartTravel - PredictHQ Data Fetcher")
    parser.add_argument("--mode", choices=["train"], help="Run mode: train for offline dataset collection")
    args = parser.parse_args()

    if args.mode == "train":
        build_training_dataset()
    else:
        print("ℹ️  Use 'fetch_live_events(city, date)' from main.py for runtime mode.")

