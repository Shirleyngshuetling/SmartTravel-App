"""
SmartTravel - Google Places Fetcher (Training + Runtime)
--------------------------------------------------------
Fetches point-of-interest (POI) data from the Google Places API.

Used for:
  🧠 Training pipeline → fetch_google_places(cities, place_types)
  ⚙️ Runtime mode → fetch_live_places(city, place_type)

Output Schema (training):
  place_id, place_name, category, city, lat, lon, place_rating, price_level
"""

import os
import time
import requests
import pandas as pd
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
API_KEY = os.getenv("GOOGLE_PLACES_API_KEY")
if not API_KEY:
    raise ValueError("⚠️ GOOGLE_PLACES_API_KEY not set. Please add it to your .env file!")

BASE_URL = "https://maps.googleapis.com/maps/api/place/nearbysearch/json"

# Predefined major SmartTravel cities
CITY_COORDS = {
    "London": "51.509865,-0.118092",
    "Manchester": "53.483959,-2.244644",
    "Birmingham": "52.4862,-1.8904",
    "Edinburgh": "55.953251,-3.188267",
    "Glasgow": "55.8642,-4.2518",
    "Paris": "48.8566,2.3522",
    "Berlin": "52.52,13.405",
    "Madrid": "40.4168,-3.7038",
}

DEFAULT_PLACE_TYPES = ["tourist_attraction", "restaurant", "cafe", "museum", "park"]


# ==========================================================
# 2️⃣ Helper: Core Google Places Query
# ==========================================================
def query_places(lat: str, lon: str, place_type: str, radius=3000):
    """Perform a single nearbysearch query for given coordinates & type."""
    params = {
        "location": f"{lat},{lon}",
        "radius": radius,
        "type": place_type,
        "key": API_KEY
    }
    res = requests.get(BASE_URL, params=params)
    if res.status_code != 200:
        print(f"⚠️ Google Places request failed ({res.status_code}): {res.text[:200]}")
        return []
    return res.json().get("results", [])


# ==========================================================
# 3️⃣ Training: Fetch multiple place types for multiple cities
# ==========================================================
def fetch_google_places(cities=None, place_types=None, radius=3000) -> pd.DataFrame:
    """
    Fetch Google Places for multiple cities and place types.

    Args:
        cities (list[str]): List of cities (default SmartTravel UK + EU)
        place_types (list[str]): List of place types (default: attractions, restaurants, etc.)
        radius (int): Search radius in meters (default 3000)

    Returns:
        pd.DataFrame with columns:
          place_id, place_name, category, city, lat, lon, place_rating, price_level
    """
    if cities is None:
        cities = list(CITY_COORDS.keys())
    if place_types is None:
        place_types = DEFAULT_PLACE_TYPES

    all_rows = []
    print(f"🌍 Fetching Google Places for {len(cities)} cities, {len(place_types)} categories each...")

    for city in cities:
        if city not in CITY_COORDS:
            print(f"⚠️ Skipping {city} — not in city coordinate map.")
            continue

        lat, lon = CITY_COORDS[city].split(",")

        for ptype in place_types:
            print(f"🔎 Fetching {ptype}s in {city}...")
            results = query_places(lat, lon, ptype, radius)
            for p in results:
                all_rows.append({
                    "place_id": p.get("place_id"),
                    "place_name": p.get("name"),
                    "category": ptype,
                    "city": city,
                    "lat": p["geometry"]["location"]["lat"],
                    "lon": p["geometry"]["location"]["lng"],
                    "place_rating": p.get("rating"),
                    "price_level": p.get("price_level"),
                })
            time.sleep(1.5)  # Respect Google API rate limits

    df = pd.DataFrame(all_rows)
    print(f"✅ Total fetched from Google Places: {len(df)} rows.")
    return df


# ==========================================================
# 4️⃣ Runtime: Live fetch for FastAPI
# ==========================================================
def fetch_live_places(city: str, place_type="tourist_attraction", radius=3000) -> pd.DataFrame:
    """
    Fetch live places for one city (for runtime usage in API endpoints).
    Returns a DataFrame compatible with recommendation runtime enrichment.
    """
    if city not in CITY_COORDS:
        print(f"⚠️ City '{city}' not recognized. Add coordinates to CITY_COORDS.")
        return pd.DataFrame()

    lat, lon = CITY_COORDS[city].split(",")
    results = query_places(lat, lon, place_type, radius)
    rows = []
    for p in results:
        rows.append({
            "city": city,
            "place_name": p.get("name"),
            "category": place_type,
            "place_rating": p.get("rating"),
            "price_level": p.get("price_level"),
            "lat": p["geometry"]["location"]["lat"],
            "lon": p["geometry"]["location"]["lng"],
            "place_id": p.get("place_id"),
        })
    print(f"✅ {city}: {len(rows)} {place_type}(s) found live.")
    return pd.DataFrame(rows)


# ==========================================================
# 5️⃣ Standalone execution (optional)
# ==========================================================
if __name__ == "__main__":
    df = fetch_google_places()
    out_path = PROCESSED_DIR / "google_places.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved Google Places data → {out_path}")
