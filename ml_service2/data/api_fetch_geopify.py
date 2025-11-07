# data/api_fetch_geoapify.py
import requests
import pandas as pd
import time
import sys, os
from requests.structures import CaseInsensitiveDict
from dotenv import load_dotenv


import os


# --- Make sure project root is visible for model imports ---
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from model.utils import DATA_DIR

load_dotenv()
API_KEY = os.getenv("GEOPIFY_API_KEY")
if not API_KEY:
    raise ValueError("⚠️ GEOPIFY_API_KEY not set. Please add it to your .env or environment variables.")
HEADERS = {"Authorization": f"Bearer {API_KEY}"}

# ---------------------------
# 1️⃣ Helper: get city coordinates
# ---------------------------
def get_city_coordinates(city_name):
    url = "https://api.geoapify.com/v1/geocode/search"
    params = {"text": city_name, "apiKey": API_KEY}
    res = requests.get(url, params=params)
    if res.status_code != 200:
        print(f"⚠️ Failed to get coordinates for {city_name}: {res.text}")
        return None, None
    features = res.json().get("features", [])
    if not features:
        return None, None
    lon = features[0]["geometry"]["coordinates"][0]
    lat = features[0]["geometry"]["coordinates"][1]
    return lon, lat


# ---------------------------
# 2️⃣ Fetch places (restaurants, cafes, etc.)
# ---------------------------
def fetch_places(city=None, category="catering.restaurant", limit=10, rect=None):
    url = "https://api.geoapify.com/v2/places"
    params = {
        "apiKey": API_KEY,
        "categories": category,
        "limit": limit,
        "lang": "en",
    }

    # If bounding box provided
    if rect:
        lon1, lat1, lon2, lat2 = rect
        params["filter"] = f"rect:{lon1},{lat1},{lon2},{lat2}"

    # If city provided, add a circular bias
    elif city:
        lon, lat = get_city_coordinates(city)
        if not lon or not lat:
            print(f"⚠️ Skipping {city} — couldn't find coordinates.")
            return []
        params["bias"] = f"proximity:{lon},{lat}"
        params["filter"] = f"circle:{lon},{lat},5000"  # 5 km radius

    else:
        raise ValueError("Either 'city' or 'rect' must be provided.")

    headers = CaseInsensitiveDict()
    headers["Accept"] = "application/json"

    res = requests.get(url, params=params, headers=headers)
    if res.status_code != 200:
        print(f"⚠️ Request failed for {city or 'rectangle'}: {res.text}")
        return []

    features = res.json().get("features", [])
    results = []
    for f in features:
        p = f["properties"]
        results.append({
            "city": city if city else "rect_area",
            "name": p.get("name"),
            "categories": p.get("categories"),
            "address": p.get("formatted"),
            "lat": p.get("lat"),
            "lon": p.get("lon"),
            "rating": p.get("rank"),
        })
    return results


# ---------------------------
# 3️⃣ Combined builder
# ---------------------------
def build_places_dataset():
    all_rows = []

    # --- Fetch by city (restaurants) ---
    for city in ["London", "Manchester", "Edinburgh"]:
        print(f"🍽️ Fetching restaurants for {city}...")
        data = fetch_places(city=city, category="catering.restaurant", limit=10)
        all_rows.extend(data)
        time.sleep(1)

    # --- Bounding box example (supermarkets) ---
    rect_munich = (10.71646, 48.75515, 10.83531, 48.68090)
    print("🛒 Fetching supermarkets in Munich area...")
    data = fetch_places(rect=rect_munich, category="commercial.supermarket", limit=20)
    all_rows.extend(data)

    # --- Save results ---
    df = pd.DataFrame(all_rows)
    out_path = DATA_DIR / "processed" / "geoapify_places.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f"✅ Saved {len(df)} places to {out_path}")


if __name__ == "__main__":
    build_places_dataset()
