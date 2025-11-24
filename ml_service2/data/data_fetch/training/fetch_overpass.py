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

# allow ONLY these raw OSM keys to become category tags
OSM_ALLOWED_RAW_TYPES = {
    "restaurant", "cafe", "bar", "pub", "fast_food",
    "museum", "hotel", "park",
    "attraction", "artwork", "gallery", "viewpoint", "zoo", "aquarium",
    "castle", "monument", "memorial", "archaeological_site",
    "sports_centre", "swimming_pool", "playground"
}

# attributes that become *semantic features* (NOT tags)
OSM_BOOLEAN_ATTRIBUTES = {
    "outdoor_seating": "outdoor",
    "wheelchair": "accessible",
    "takeaway": "takeaway"
}

# ==========================================================
# 2️⃣ Extract multi-label semantic tags
# ==========================================================
def extract_osm_semantic_tags(osm_tags: dict) -> set:
    """
    Convert OSM tags into safe, clean semantic tag sets.
    No pollution from opening_hours, website, URLs, text strings.
    """

    semantic_tags = set()

    # ------------ VALID RAW CATEGORY TAGS ----------------
    # From amenity=
    if "amenity" in osm_tags:
        amen = osm_tags["amenity"]
        if amen in OSM_ALLOWED_RAW_TYPES:
            semantic_tags.add(amen)
            if amen in OSM_SEMANTIC_MAPPING:
                semantic_tags.update(OSM_SEMANTIC_MAPPING[amen])

    # From tourism=
    if "tourism" in osm_tags:
        tour = osm_tags["tourism"]
        if tour in OSM_ALLOWED_RAW_TYPES:
            semantic_tags.add(tour)
            if tour in OSM_SEMANTIC_MAPPING:
                semantic_tags.update(OSM_SEMANTIC_MAPPING[tour])

    # From historic=
    if "historic" in osm_tags and osm_tags["historic"] not in ["no", "0"]:
        hist = osm_tags["historic"]
        # Add "historic" tag only, not the actual string (e.g., "building")
        semantic_tags.add("historic")
        if hist in OSM_ALLOWED_RAW_TYPES:
            semantic_tags.update(OSM_SEMANTIC_MAPPING.get(hist, []))

    # ------------ CUISINE TAGS ----------------
    if "cuisine" in osm_tags:
        cuisine = osm_tags["cuisine"]
        # Clean cuisine values (OSM may have "italian;pizza")
        cuisine_main = cuisine.split(";")[0]
        semantic_tags.add(f"cuisine_{cuisine_main}")
        if cuisine_main in OSM_SEMANTIC_MAPPING:
            semantic_tags.update(OSM_SEMANTIC_MAPPING[cuisine_main])

    # ------------ BOOLEAN ATTRIBUTE TAGS ----------------
    for key, tag_label in OSM_BOOLEAN_ATTRIBUTES.items():
        if osm_tags.get(key) == "yes":
            semantic_tags.add(tag_label)

    return semantic_tags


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

                # # Hotel stars
                # "hotel_stars": tags.get("stars"),

                # price not available in OSM
                "price_range": None,

                # OSM has no images
                "image_url": None,
            })
        print(f"✅ {city}: {len(elements)} POIs fetched.")        
        # time.sleep(1.5)

    df = pd.DataFrame(rows)

    if df.empty:
        print("⚠️ No data fetched.")
        return df
    
    # 🆕 Create binary tag features
    print(f"\n🏷️  Creating binary features for {len(all_tags)} unique tags...")
    
    binary_data_list = []

    for idx, row in df.iterrows():
        tags = set(row["types_list"].split("|")) if row["types_list"] else set()
        binary_features = create_binary_tag_features(tags, all_tags)
        binary_data_list.append(binary_features)
    
    df_binary = pd.DataFrame(binary_data_list)
    df = pd.concat([df, df_binary], axis=1)

    binary_cols = [col for col in df.columns if col.startswith('is_')]
    df[binary_cols] = df[binary_cols].fillna(0).astype(int)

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