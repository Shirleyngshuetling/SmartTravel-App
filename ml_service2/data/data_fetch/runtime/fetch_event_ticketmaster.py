"""
SmartTravel – Ticketmaster Event Fetcher (Runtime)
--------------------------------------------------
Fetches upcoming or live events from the Ticketmaster Discovery API.

Use cases:
  • Runtime pipeline integration → fetch_ticketmaster_events()
  • FastAPI live endpoint → fetch_live_events(city, travel_date)

Output Schema:
  city, title, category, start, end, venue, url, source
"""

import os
import time
import requests
import pandas as pd
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pathlib import Path

# ==========================================================
# 0️⃣ Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]  # mlservice2/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1️⃣ API setup
# ==========================================================
load_dotenv()
API_KEY = os.getenv("TICKETMASTER_API_KEY")
if not API_KEY:
    print("⚠️ TICKETMASTER_API_KEY not set - Ticketmaster events will be unavailable")
    API_KEY = None  # Set to None instead of raising error

BASE_URL = "https://app.ticketmaster.com/discovery/v2/events.json"
DEFAULT_COUNTRY = "GB"

CITY_LIST = [
    "London", "Manchester", "Birmingham", "Edinburgh", "Glasgow",
    "Liverpool", "Paris", "Berlin", "Madrid"
]


# ==========================================================
# 2️⃣ Core API Request
# ==========================================================
def query_ticketmaster(city: str, start_date: str, end_date: str, size: int = 50):
    """Query Ticketmaster API for a given city and date range."""
    if not API_KEY:
        return []  # Return empty list if no API key
    
    params = {
        "apikey": API_KEY,
        "city": city,
        "countryCode": DEFAULT_COUNTRY,
        "size": size,
        "sort": "date,asc",
        "startDateTime": start_date,
        "endDateTime": end_date,
    }

    try:
        res = requests.get(BASE_URL, params=params, timeout=20)
        res.raise_for_status()
    except requests.RequestException as e:
        print(f"⚠️ Ticketmaster request failed for {city}: {e}")
        return []

    data = res.json()
    events = data.get("_embedded", {}).get("events", [])
    parsed = []

    for e in events:
        embedded = e.get("_embedded", {})
        venue = embedded.get("venues", [{}])[0]
        parsed.append({
            "city": venue.get("city", {}).get("name", city),
            "title": e.get("name"),
            "category": e.get("classifications", [{}])[0]
                .get("segment", {}).get("name", "Event"),
            "start": e.get("dates", {}).get("start", {}).get("localDate"),
            "end": e.get("dates", {}).get("end", {}).get("localDate"),
            "venue": venue.get("name"),
            "url": e.get("url"),
            "source": "ticketmaster"
        })

    return parsed


# ==========================================================
# 3️⃣ Runtime Pipeline Fetcher
# ==========================================================
def fetch_ticketmaster_events(cities=None, days_ahead=30) -> pd.DataFrame:
    """
    Fetch upcoming events for multiple cities (runtime mode).
    Returns DataFrame matching normalize_runtime_context() schema.
    """
    if cities is None:
        cities = CITY_LIST

    today = datetime.utcnow()
    start = today.isoformat(timespec="seconds") + "Z"
    end = (today + timedelta(days=days_ahead)).isoformat(timespec="seconds") + "Z"

    all_rows = []
    print(f"🎫 Fetching Ticketmaster events for next {days_ahead} days...")

    for city in cities:
        print(f"🔎 Fetching events in {city} ({start} → {end}) ...")
        events = query_ticketmaster(city, start, end)
        all_rows.extend(events)
        time.sleep(1.0)  # be polite to API rate limits

    df = pd.DataFrame(all_rows)
    print(f"✅ Total Ticketmaster events fetched: {len(df)}")
    return df


# ==========================================================
# 4️⃣ Live Fetcher (FastAPI endpoint)
# ==========================================================
def fetch_live_events(city: str, travel_date: str) -> pd.DataFrame:
    dt = datetime.fromisoformat(travel_date)

    start = dt.isoformat(timespec="seconds") + "Z"
    end = (dt + timedelta(days=1)).isoformat(timespec="seconds") + "Z"

    print(f"🎟️ Fetching live Ticketmaster events in {city} on {travel_date}")
    events = query_ticketmaster(city, start, end)
    
    if not events:
        print(f"ℹ️ No Ticketmaster events found for {city} on {travel_date}")
        return pd.DataFrame()

    df = pd.DataFrame(events)

    df["rank"] = range(1, len(df) + 1)

    print(f"✅ Found {len(df)} live events for {city} on {travel_date}")
    return df



# ==========================================================
# 5️⃣ Manual CLI Test
# ==========================================================
if __name__ == "__main__":
    print("Running standalone Ticketmaster fetch test...")
    df = fetch_ticketmaster_events()
    out_path = PROCESSED_DIR / "ticketmaster_events.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved Ticketmaster events → {out_path}")
