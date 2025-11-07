import requests, pandas as pd, argparse, sys, os
from datetime import datetime, timedelta

import os
from dotenv import load_dotenv, find_dotenv

env_path = find_dotenv()
if not env_path:
    print("⚠️ .env file not found — please check its location.")
else:
    print(f"✅ Loaded .env from: {env_path}")

load_dotenv(env_path)
API_KEY = os.getenv("TICKETMASTER_API_KEY")
print(f"🔑 API key loaded? {'Yes' if API_KEY else 'No'}")

"""
SmartTravel - Ticketmaster API Fetcher
--------------------------------------
Supports:
  --mode train  -> collect upcoming events for multiple cities (for model training)
    python -m data.api_fetch_event_ticketmaster --mode train

  --mode live   -> fetch live events for a specific city and date (for runtime)
    python -m data.api_fetch_event_ticketmaster --mode live --city "London" --date "2025-12-05"

"""




# --- ensure path access ---
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from model.utils import DATA_DIR

load_dotenv()
API_KEY = os.getenv("TICKETMASTER_API_KEY")
BASE_URL = "https://app.ticketmaster.com/discovery/v2/events.json"


# =========================================================
def get_events(city, start_date=None, end_date=None, keyword=None, size=50):
    """Fetch events from Ticketmaster for a given city."""
    params = {
        "apikey": API_KEY,
        "city": city,
        "countryCode": "GB",  # UK-focused
        "size": size,
        "sort": "date,asc",
    }
    if start_date:
        params["startDateTime"] = start_date
    if end_date:
        params["endDateTime"] = end_date
    if keyword:
        params["keyword"] = keyword

    print("Key:", API_KEY)

    url = "https://app.ticketmaster.com/discovery/v2/events.json"
    params = {"apikey": API_KEY, "city": "London", "countryCode": "GB", "size": 1}
    res = requests.get(url, params=params)
    print("URL sent:", res.url)
    print("Status:", res.status_code)
    print("Response:", res.text[:300])
    res = requests.get(BASE_URL, params=params)
    if res.status_code != 200:
        print(f"⚠️ Ticketmaster request failed for {city}: {res.text}")
        return []

    data = res.json()
    events = data.get("_embedded", {}).get("events", [])
    results = []
    for e in events:
        embedded = e.get("_embedded", {})
        venue = embedded.get("venues", [{}])[0]
        results.append({
            "city": venue.get("city", {}).get("name", city),
            "name": e.get("name"),
            "date": e.get("dates", {}).get("start", {}).get("localDate"),
            "time": e.get("dates", {}).get("start", {}).get("localTime"),
            "venue": venue.get("name"),
            "category": e.get("classifications", [{}])[0].get("segment", {}).get("name"),
            "url": e.get("url"),
        })
    return results


# =========================================================
def build_training_dataset():
    """Fetch 30-day events for key UK cities and save to CSV."""
    cities = ["London", "Manchester", "Birmingham", "Edinburgh", "Glasgow", "Liverpool"]
    today = datetime.utcnow()
    start = today.isoformat(timespec="seconds") + "Z"
    end = (today + timedelta(days=30)).isoformat(timespec="seconds") + "Z"

    all_data = []
    for city in cities:
        events = get_events(city, start, end)
        all_data.extend(events)

    df = pd.DataFrame(all_data)
    out_path = DATA_DIR / "processed" / "ticketmaster_events.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f"✅ Saved {len(df)} events to {out_path}")

    # city-level event count
    event_count = df.groupby("city")["name"].count().reset_index().rename(columns={"name": "event_count"})
    event_count.to_csv(DATA_DIR / "processed" / "ticketmaster_event_count.csv", index=False)
    print(f"✅ Saved event counts per city to ticketmaster_event_count.csv")


def fetch_live_events(city, travel_date):
    """Fetch events for a city on a given date."""
    dt = datetime.fromisoformat(travel_date)
    start = dt.isoformat(timespec="seconds") + "Z"
    end = (dt + timedelta(days=1)).isoformat(timespec="seconds") + "Z"

    events = get_events(city, start, end)
    if not events:
        print(f"ℹ️ No events found for {city} on {travel_date}")
        return []
    print(f"✅ Found {len(events)} events for {city} on {travel_date}")
    return events


# =========================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SmartTravel - Ticketmaster API Fetcher")
    parser.add_argument("--mode", choices=["train", "live"], required=True)
    parser.add_argument("--city", type=str, help="City for live mode")
    parser.add_argument("--date", type=str, help="Travel date (YYYY-MM-DD)")

    args = parser.parse_args()
    if args.mode == "train":
        build_training_dataset()
    elif args.mode == "live":
        if not args.city or not args.date:
            print("⚠️ Please provide --city and --date for live mode.")
            sys.exit(1)
        events = fetch_live_events(args.city, args.date)
        for e in events[:5]:
            print(f"🎟️ {e['name']} ({e['date']}) — {e['venue']} — {e['url']}")
