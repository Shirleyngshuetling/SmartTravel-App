"""
SmartTravel - OpenStreetMap (Overpass API) Fetcher (Training)
-------------------------------------------------------------
Fetches real Points of Interest (POIs) from the Overpass API.

Used during the SmartTravel training data pipeline to collect
city-based POIs with category, location, and basic metadata.

Output Schema:
  place_id, place_name, category, city, lat, lon, place_rating
"""

import requests
import pandas as pd
import time
from pathlib import Path

# ==========================================================
# 0️⃣ Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[3]  # mlservice2/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1️⃣ Helper: Get city coordinates (Nominatim)
# ==========================================================
def get_city_coordinates(city: str):
    """Return (lat, lon) of a city using OpenStreetMap Nominatim."""
    url = "https://nominatim.openstreetmap.org/search"
    params = {"q": city, "format": "json", "limit": 1}
    headers = {"User-Agent": "SmartTravelApp/1.0 (university project)"}
    try:
        res = requests.get(url, params=params, headers=headers, timeout=10)
        res.raise_for_status()
        data = res.json()
        if not data:
            print(f"⚠️ No coordinates found for {city}")
            return None, None
        return float(data[0]["lat"]), float(data[0]["lon"])
    except requests.RequestException as e:
        print(f"⚠️ Error getting coordinates for {city}: {e}")
        return None, None


# ==========================================================
# 2️⃣ Core Fetcher
# ==========================================================
def fetch_overpass_places(cities=None, categories=None, radius=5000) -> pd.DataFrame:
    """
    Fetch POIs for given cities & categories from Overpass API.

    Args:
        cities (list[str]): City names to fetch (default UK major cities)
        categories (list[str]): Amenity types to collect (default restaurant/pub/etc.)
        radius (int): Search radius around city center in meters

    Returns:
        pd.DataFrame with standardized columns.
    """
    if cities is None:
        cities = ["London", "Manchester", "Birmingham", "Edinburgh", "Glasgow", "Liverpool"]
    if categories is None:
        categories = ["restaurant", "cafe", "hotel", "fast_food", "bar", "pub", "museum"]

    overpass_url = "https://overpass-api.de/api/interpreter"
    all_rows = []

    print(f"🧭 Fetching OSM POIs for {len(cities)} cities...")

    for city in cities:
        lat, lon = get_city_coordinates(city)
        if not lat or not lon:
            print(f"⚠️ Skipping {city} — coordinates unavailable.")
            continue

        # Build Overpass query for multiple categories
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

        try:
            res = requests.get(
                overpass_url,
                params={"data": query},
                headers={"User-Agent": "SmartTravelApp/1.0"},
                timeout=30
            )
            res.raise_for_status()
        except requests.RequestException as e:
            print(f"⚠️ Overpass request failed for {city}: {e}")
            continue

        try:
            data = res.json().get("elements", [])
        except Exception as e:
            print(f"⚠️ Failed to parse Overpass response for {city}: {e}")
            continue

        for d in data:
            tags = d.get("tags", {})
            all_rows.append({
                "place_id": f"osm_{city.lower()}_{len(all_rows)+1}",
                "place_name": tags.get("name"),
                "category": tags.get("amenity"),
                "city": city,
                "lat": d.get("lat"),
                "lon": d.get("lon"),
                "place_rating": tags.get("stars"),  # Optional user rating if available
            })

        print(f"✅ {city}: {len(data)} POIs fetched.")
        time.sleep(1.5)  # Avoid hitting API limits

    df = pd.DataFrame(all_rows)
    print(f"📊 Total OSM POIs fetched: {len(df)}")

    return df


# ==========================================================
# 3️⃣ Standalone Run (Manual)
# ==========================================================
if __name__ == "__main__":
    df = fetch_overpass_places()
    out_path = PROCESSED_DIR / "osm_places.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved OSM places to {out_path}")
