"""
Fetch real Points of Interest (POIs) from OpenStreetMap using the Overpass API.
This script is used to build SmartTravel's training dataset.

Features collected:
- name, category, city, coordinates (lat/lon), address
- supports multiple categories and multiple cities
"""

import requests
import pandas as pd
import time
import sys, os

# --- Ensure you can import from model/utils.py ---
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from model.utils import DATA_DIR


# ---------------------------
# 1️⃣  Helper: Get city coordinates (Nominatim)
# ---------------------------
def get_city_coordinates(city):
    url = "https://nominatim.openstreetmap.org/search"
    params = {"q": city, "format": "json", "limit": 1}
    headers = {"User-Agent": "SmartTravelApp/1.0"}
    res = requests.get(url, params=params, headers=headers)
    if res.status_code != 200 or not res.json():
        print(f"⚠️ Failed to get coordinates for {city}")
        return None, None
    data = res.json()[0]
    return float(data["lat"]), float(data["lon"])


# ---------------------------
# 2️⃣  Fetch POIs from Overpass
# ---------------------------
def fetch_pois(city, categories, radius=5000):
    lat, lon = get_city_coordinates(city)
    if not lat or not lon:
        return []

    overpass_url = "https://overpass-api.de/api/interpreter"

    # Build proper category query block
    category_query = "\n".join(
        [f'  node["amenity"="{c}"](around:{radius},{lat},{lon});' for c in categories]
    )

    query = f"""
    [out:json][timeout:25];
    (
    {category_query}
    );
    out body;
    """

    print(f"🔎 Fetching {categories} for {city} ...")
    res = requests.get(overpass_url, params={"data": query}, headers={"User-Agent": "SmartTravelApp/1.0"})

    if res.status_code != 200:
        print(f"⚠️ Overpass request failed for {city}: {res.text}")
        return []

    try:
        data = res.json().get("elements", [])
    except Exception:
        print(f"⚠️ Failed to parse Overpass response for {city}: {res.text[:300]}")
        return []

    pois = []
    for d in data:
        tags = d.get("tags", {})
        pois.append({
            "city": city,
            "name": tags.get("name"),
            "category": tags.get("amenity"),
            "address": tags.get("addr:street"),
            "lat": d.get("lat"),
            "lon": d.get("lon"),
            "rating": tags.get("stars"),
            "website": tags.get("website"),
            "phone": tags.get("phone"),
        })
    return pois



# ---------------------------
# 3️⃣  Build full dataset
# ---------------------------
def build_osm_dataset():
    cities = ["London", "Manchester", "Birmingham", "Edinburgh", "Glasgow", "Liverpool"]
    categories = ["restaurant", "cafe", "hotel", "fast_food", "bar", "pub", "museum"]

    all_data = []

    for city in cities:
        pois = fetch_pois(city, categories)
        all_data.extend(pois)
        time.sleep(2)  # respect API limits

    df = pd.DataFrame(all_data)
    out_path = DATA_DIR / "processed" / "osm_places.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f"✅ Saved {len(df)} POIs to {out_path}")


if __name__ == "__main__":
    build_osm_dataset()
