"""
SmartTravel - OSM Overpass Fetcher with MULTI-LABEL CATEGORIES
--------------------------------------------------------------
Extracts semantic tags from OpenStreetMap's rich tagging system.

OSM provides hierarchical tags like:
  - amenity=museum + tourism=museum + historic=building
  - amenity=cafe + cuisine=italian + outdoor_seating=yes

This creates multi-hot features for DeepFM to learn tag relationships.
"""

import requests
import pandas as pd
import time
from pathlib import Path

# ==========================================================
# 0️⃣ Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1️⃣ OSM → Semantic Tag Taxonomy
# ==========================================================
OSM_SEMANTIC_MAPPING = {
    # Amenities → Semantic tags
    "restaurant": ["food", "dining"],
    "cafe": ["food", "casual_dining"],
    "bar": ["nightlife", "social"],
    "pub": ["nightlife", "social", "food"],
    "fast_food": ["food", "quick_service"],
    "museum": ["museum", "cultural", "historic"],
    "hotel": ["accommodation"],
    "park": ["nature", "outdoor", "recreation"],
    
    # Tourism tags
    "attraction": ["attraction"],
    "artwork": ["art", "cultural"],
    "gallery": ["gallery", "art", "cultural"],
    "viewpoint": ["scenic", "outdoor"],
    "zoo": ["nature", "family", "recreation"],
    "aquarium": ["nature", "family", "recreation"],

    "castle": ["historic", "cultural", "attraction"],
    "monument": ["historic", "cultural", "attraction"],
    "memorial": ["historic", "cultural"],
    "archaeological_site": ["historic", "cultural"],
    
    # Cuisine types → food subtags
    "italian": ["food", "dining"],
    "chinese": ["food", "dining"],
    "indian": ["food", "dining"],
    "japanese": ["food", "dining"],
    "mexican": ["food", "dining"],
    "french": ["food", "dining"],
    
    # Leisure
    "sports_centre": ["sports", "recreation"],
    "swimming_pool": ["sports", "recreation"],
    "playground": ["family", "outdoor", "recreation"],
}


# ==========================================================
# 2️⃣ Extract multi-label semantic tags
# ==========================================================
def extract_osm_semantic_tags(tags):
    semantic = set()

    for key, value in tags.items():
        # primary tags (amenity, tourism, leisure)
        semantic.add(value)

        if value in OSM_SEMANTIC_MAPPING:
            semantic.update(OSM_SEMANTIC_MAPPING[value])

    # binary attributes
    if tags.get("outdoor_seating") == "yes":
        semantic.add("outdoor")
    if tags.get("wheelchair") == "yes":
        semantic.add("accessible")
    if tags.get("takeaway") == "yes":
        semantic.add("takeaway")

    # cuisine
    if "cuisine" in tags:
        cuisine = tags["cuisine"]
        semantic.add(f"cuisine_{cuisine}")

    return semantic


# ==========================================================
# 3️⃣ Helper: Get coordinates for city
# ==========================================================
def get_city_coordinates(city):
    url = "https://nominatim.openstreetmap.org/search"
    params = {"q": city, "format": "json", "limit": 1}
    headers = {"User-Agent": "SmartTravelApp/1.0"}

    try:
        r = requests.get(url, params=params, headers=headers, timeout=10)
        r.raise_for_status()
        data = r.json()
        if not data:
            print(f"⚠️ No coordinates found for {city}")
            return None, None
        return float(data[0]["lat"]), float(data[0]["lon"])
    except:
        print(f"⚠️ Error getting coordinates for {city}: {e}")
        return None, None

# ==========================================================
# 4️⃣ Create Binary Tag Features
# ==========================================================
def create_binary_tag_features(tags: set, all_possible_tags: set) -> dict:
    """Create binary features for each possible tag."""
    return {f"is_{tag}": (1 if tag in tags else 0) for tag in all_possible_tags}
# ==========================================================
# 5️⃣ Core Fetcher with Multi-Label Tags
# ==========================================================
def fetch_overpass_places_multilabel(cities=None, categories=None, radius=5000) -> pd.DataFrame:
    """
    Fetch OSM POIs with MULTI-LABEL semantic tags.
    
    Returns DataFrame with:
      - Standard columns
      - Multi-label tags (types_list)
      - Binary tag features (is_museum, is_historic, etc.)
    """
    if cities is None:
        cities = ["London", "Manchester", "Birmingham", "Edinburgh", "Glasgow", "Liverpool", "Nottingham"]
    if categories is None:
        categories = ["restaurant", "cafe", "pub", "fast_food", "museum",
                      "gallery", "hotel", "park"]

    overpass_url = "https://overpass-api.de/api/interpreter"
    rows = []
    all_tags = set()

    print(f"Fetching OSM POIs for {len(cities)} cities...")

    for city in cities:
        lat, lon = get_city_coordinates(city)
        if not lat:
            continue

        # Build Overpass Query
        query = f"""
        [out:json][timeout:25];
        (
            {"".join([f'node["amenity"="{c}"](around:{radius},{lat},{lon});' for c in categories])}
            {"".join([f'node["tourism"="{c}"](around:{radius},{lat},{lon});' for c in categories])}
            {"".join([f'node["leisure"="{c}"](around:{radius},{lat},{lon});' for c in categories])}
        );
        out body;
        """

        try:
            r = requests.get(overpass_url, params={"data": query}, timeout=30)
            r.raise_for_status()
            elements = r.json().get("elements", [])

        except Exception:
            continue

        for idx, e in enumerate(elements):
            tags = e.get("tags", {})

            semantic = extract_osm_semantic_tags(tags)
            all_tags.update(semantic)

            rows.append({
                "place_id": f"osm_{city.lower()}_{idx+1}",
                "place_name": tags.get("name"),
                "category": tags.get("amenity") or tags.get("tourism") or tags.get("leisure"),
                "city": city,
                "lat": e.get("lat"),
                "lon": e.get("lon"),

                # Rating info (OSM rarely has rating)
                "place_rating": tags.get("stars"),
                "total_reviews": 0,

                # Cuisine
                "cuisine": tags.get("cuisine"),

                # Opening hours
                "opening_hours": tags.get("opening_hours"),

                # Multi-label tag output
                "types_list": "|".join(sorted(semantic)),

                # Hotel stars
                "hotel_stars": tags.get("stars"),

                # price not available in OSM
                "price_range": None,

                # OSM has no images
                "image_url": None,
            })
        print(f"✅ {city}: {len(elements)} POIs fetched.")        
        time.sleep(1.5)

    df = pd.DataFrame(rows)

    if df.empty:
        print("⚠️ No data fetched.")
        return df
    
    # 🆕 Create binary tag features
    print(f"\n🏷️  Creating binary features for {len(all_tags)} unique tags...")
    
    for idx, row in df.iterrows():
        tags = set(row["types_list"].split("|")) if row["types_list"] else set()
        binary_features = create_binary_tag_features(tags, all_tags)
        for feature, value in binary_features.items():
            df.at[idx, feature] = value
    
    print(f"📊 Total OSM POIs: {len(df)} with {len(all_tags)} semantic tags")
    print(f"📊 Sample tags: {list(all_tags)[:15]}")

    return df


# ==========================================================
# Save
# ==========================================================
if __name__ == "__main__":
    df = fetch_overpass_places_multilabel()
    out_path = PROCESSED_DIR / "osm_places_multilabel.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved → {out_path}")
    
    # Print sample
    if not df.empty:
        print("\n📋 Sample place with multi-label tags:")
        sample = df.iloc[0]
        print(f"  Place: {sample['place_name']}")
        print(f"  Primary category: {sample['category']}")
        print(f"  All tags: {sample['types_list']}")
        print(f"  Binary features:")
        tag_cols = [col for col in df.columns if col.startswith("is_")]
        for col in tag_cols[:10]:
            if sample.get(col) == 1:
                print(f"    {col}: {sample[col]}")