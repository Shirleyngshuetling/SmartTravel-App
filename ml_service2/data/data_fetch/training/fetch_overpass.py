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
# 🆕 1️⃣ OSM Semantic Tag Taxonomy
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
    
    # Historic tags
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
# 🆕 2️⃣ Extract Semantic Tags from OSM Tags
# ==========================================================
def extract_osm_semantic_tags(osm_tags: dict) -> set:
    """
    Convert OSM tags into semantic features.
    
    Example OSM tags:
      {"amenity": "museum", "tourism": "museum", "historic": "yes"}
      → {"museum", "cultural", "historic", "attraction"}
    """
    semantic_tags = set()
    
    # Process amenity tag
    if "amenity" in osm_tags:
        amenity = osm_tags["amenity"]
        semantic_tags.add(amenity)
        if amenity in OSM_SEMANTIC_MAPPING:
            semantic_tags.update(OSM_SEMANTIC_MAPPING[amenity])
    
    # Process tourism tag
    if "tourism" in osm_tags:
        tourism = osm_tags["tourism"]
        semantic_tags.add(tourism)
        if tourism in OSM_SEMANTIC_MAPPING:
            semantic_tags.update(OSM_SEMANTIC_MAPPING[tourism])
    
    # Process historic tag
    if "historic" in osm_tags and osm_tags["historic"] not in ["no", "0"]:
        semantic_tags.add("historic")
        historic_type = osm_tags["historic"]
        if historic_type in OSM_SEMANTIC_MAPPING:
            semantic_tags.update(OSM_SEMANTIC_MAPPING[historic_type])
    
    # Process cuisine tag
    if "cuisine" in osm_tags:
        cuisine = osm_tags["cuisine"]
        semantic_tags.add(f"cuisine_{cuisine}")
        if cuisine in OSM_SEMANTIC_MAPPING:
            semantic_tags.update(OSM_SEMANTIC_MAPPING[cuisine])
    
    # Process leisure tag
    if "leisure" in osm_tags:
        leisure = osm_tags["leisure"]
        semantic_tags.add(leisure)
        if leisure in OSM_SEMANTIC_MAPPING:
            semantic_tags.update(OSM_SEMANTIC_MAPPING[leisure])
    
    # Binary attribute tags
    if osm_tags.get("outdoor_seating") == "yes":
        semantic_tags.add("outdoor")
    if osm_tags.get("wheelchair") == "yes":
        semantic_tags.add("accessible")
    if osm_tags.get("takeaway") == "yes":
        semantic_tags.add("takeaway")
    
    return semantic_tags


# ==========================================================
# 3️⃣ Helper: Get city coordinates
# ==========================================================
def get_city_coordinates(city: str):
    """Return (lat, lon) using Nominatim."""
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
        categories = ["restaurant", "cafe", "hotel", "fast_food", "bar", "pub", "museum"]

    overpass_url = "https://overpass-api.de/api/interpreter"
    all_rows = []
    all_semantic_tags = set()

    print(f"🧭 Fetching OSM POIs with MULTI-LABEL tags for {len(cities)} cities...")

    for city in cities:
        lat, lon = get_city_coordinates(city)
        if not lat or not lon:
            print(f"⚠️ Skipping {city}")
            continue

        # Build Overpass query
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
            print(f"⚠️ Failed to parse response for {city}: {e}")
            continue

        for d in data:
            tags = d.get("tags", {})
            
            # Basic data
            base_data = {
                "place_id": f"osm_{city.lower()}_{len(all_rows)+1}",
                "place_name": tags.get("name"),
                "category": tags.get("amenity"),
                "city": city,
                "lat": d.get("lat"),
                "lon": d.get("lon"),
                "place_rating": tags.get("stars"),
                "opening_hours": tags.get("opening_hours"),
                "cuisine": tags.get("cuisine"),
                "outdoor_seating": tags.get("outdoor_seating"),
                "wheelchair": tags.get("wheelchair"),
            }
            
            # 🆕 Extract semantic tags from all OSM tags
            semantic_tags = extract_osm_semantic_tags(tags)
            all_semantic_tags.update(semantic_tags)
            
            # Store as pipe-separated string
            base_data["types_list"] = "|".join(sorted(semantic_tags))
            
            all_rows.append(base_data)

        print(f"✅ {city}: {len(data)} POIs fetched.")
        time.sleep(1.5)

    df = pd.DataFrame(all_rows)
    
    if df.empty:
        print("⚠️ No data fetched.")
        return df
    
    # 🆕 Create binary tag features
    print(f"\n🏷️  Creating binary features for {len(all_semantic_tags)} unique tags...")
    
    for idx, row in df.iterrows():
        tags = set(row["types_list"].split("|")) if row["types_list"] else set()
        binary_features = create_binary_tag_features(tags, all_semantic_tags)
        for feature, value in binary_features.items():
            df.at[idx, feature] = value
    
    print(f"📊 Total OSM POIs: {len(df)} with {len(all_semantic_tags)} semantic tags")
    print(f"📊 Sample tags: {list(all_semantic_tags)[:15]}")

    return df


# ==========================================================
# 6️⃣ Standalone Run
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