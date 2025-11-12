"""
SmartTravel - Geoapify Places Fetcher (Training)
------------------------------------------------
Fetches point-of-interest data (restaurants, cafes, supermarkets, etc.)
from the Geoapify API for use in the SmartTravel training dataset.

This script is designed to integrate with the unified data pipeline:
    python -m data.data_fetch.fetch_data_pipeline --mode training
"""

import os
import time
import requests
import pandas as pd
from requests.structures import CaseInsensitiveDict
from dotenv import load_dotenv
from pathlib import Path

# ==========================================================
# 0️⃣  Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[3]  # mlservice2/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1️⃣  API setup
# ==========================================================
load_dotenv()
API_KEY = os.getenv("GEOPIFY_API_KEY")
if not API_KEY:
    raise ValueError("⚠️ GEOPIFY_API_KEY not set. Please add it to your .env or environment variables.")

HEADERS = CaseInsensitiveDict()
HEADERS["Accept"] = "application/json"

# ==========================================================
# 2️⃣  Helper: Get city coordinates
# ==========================================================
def get_city_coordinates(city_name: str):
    """Retrieve longitude and latitude for a city using Geoapify geocoding API."""
    url = "https://api.geoapify.com/v1/geocode/search"
    params = {"text": city_name, "apiKey": API_KEY}
    res = requests.get(url, params=params)
    if res.status_code != 200:
        print(f"⚠️ Failed to get coordinates for {city_name}: {res.text}")
        return None, None
    features = res.json().get("features", [])
    if not features:
        print(f"⚠️ No coordinates found for {city_name}.")
        return None, None
    lon = features[0]["geometry"]["coordinates"][0]
    lat = features[0]["geometry"]["coordinates"][1]
    return lon, lat


# ==========================================================
# 3️⃣  Core fetcher
# ==========================================================
def fetch_geopify_places(cities=None, category="catering.restaurant", limit=15) -> pd.DataFrame:
    """
    Fetches places for multiple cities from Geoapify.

    Args:
        cities (list[str]): List of city names to fetch (default: ["London", "Manchester", "Edinburgh"])
        category (str): Geoapify category string (e.g. "catering.restaurant")
        limit (int): Number of results per city

    Returns:
        pd.DataFrame: columns → place_id, place_name, category, city, lat, lon, place_rating
    """
    if cities is None:
        cities = ["London", "Manchester", "Edinburgh"]

    print(f"🗺️ Fetching Geoapify places for {len(cities)} cities...")

    url = "https://api.geoapify.com/v2/places"
    all_rows = []

    for city in cities:
        lon, lat = get_city_coordinates(city)
        if not lon or not lat:
            print(f"⚠️ Skipping {city} — coordinates unavailable.")
            continue

        params = {
            "apiKey": API_KEY,
            "categories": category,
            "limit": limit,
            "lang": "en",
            "bias": f"proximity:{lon},{lat}",
            "filter": f"circle:{lon},{lat},5000",  # 5 km radius
        }

        try:
            res = requests.get(url, params=params, headers=HEADERS)
            res.raise_for_status()
        except requests.RequestException as e:
            print(f"⚠️ Request failed for {city}: {e}")
            continue

        features = res.json().get("features", [])
        for f in features:
            p = f.get("properties", {})
            all_rows.append({
                "place_id": f"geo_{city.lower()}_{len(all_rows)+1}",
                "place_name": p.get("name"),
                "category": p.get("categories"),
                "city": city,
                "lat": p.get("lat"),
                "lon": p.get("lon"),
                "place_rating": p.get("rank"),
            })

        print(f"✅ {city}: {len(features)} records fetched.")
        time.sleep(1)  # be polite to API

    df = pd.DataFrame(all_rows)
    print(f"📊 Total Geoapify records fetched: {len(df)}")

    return df


# ==========================================================
# 4️⃣  Standalone Runner (for manual testing)
# ==========================================================
if __name__ == "__main__":
    df = fetch_geopify_places()
    out_path = PROCESSED_DIR / "geopify_places.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved Geoapify places to {out_path}")
