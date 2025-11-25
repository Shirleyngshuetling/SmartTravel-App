"""
SmartTravel - Google Places Fetcher with MULTI-LABEL CATEGORIES
---------------------------------------------------------------
Extracts semantic tags from Google Places API 'types' field and creates
multi-hot (multi-label) category features for DeepFM.

Key Enhancement:
  Instead of single "category": "museum"
  We get: ["museum", "art_gallery", "historic", "cultural"]

This allows DeepFM to learn tag relationships:
  - museum ↔ historic
  - art_gallery ↔ art
  - museum ↔ gallery (both share "art")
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
BASE_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1️⃣ API setup
# ==========================================================
load_dotenv()
API_KEY = os.getenv("GOOGLE_PLACES_API_KEY")
if not API_KEY:
    raise ValueError("⚠️ GOOGLE_PLACES_API_KEY not set!")

BASE_URL = "https://places.googleapis.com/v1/places:searchNearby"
DETAILS_URL = "https://maps.googleapis.com/maps/api/place/details/json"

CITY_COORDS = {
    "London": "51.509865,-0.118092",
    "Manchester": "53.483959,-2.244644",
    "Birmingham": "52.4862,-1.8904",
    "Edinburgh": "55.953251,-3.188267",
    "Glasgow": "55.8642,-4.2518",
    "Nottingham": "52.9540,-1.1550",
}

DEFAULT_PLACE_TYPES = ["tourist_attraction", "restaurant", "cafe", "museum", "park", "hotel", "art_gallery", "library", "cultural_landmark", "historical_landmark"]

# ==========================================================
# 2️⃣ Semantic Tag Taxonomy (Google Places → Semantic Tags)
# ==========================================================
SEMANTIC_TAG_MAPPING = {
    # Museums & Culture
    "museum": ["museum", "cultural", "historic"],
    "art_gallery": ["gallery", "art", "cultural"],
    "historical": ["historic", "cultural"],
    "cultural": ["cultural"],
    
    # Food & Dining
    "restaurant": ["food", "dining"],
    "cafe": ["food", "casual_dining"],
    "bar": ["nightlife", "social"],
    "pub": ["nightlife", "social", "food"],
    "fast_food": ["food", "quick_service"],
    "bakery": ["food", "casual_dining"],
    
    # Nature & Outdoors
    "park": ["nature", "outdoor", "recreation"],
    "garden": ["nature", "outdoor"],
    "zoo": ["nature", "family", "recreation"],
    "aquarium": ["nature", "family", "recreation"],
    "beach": ["nature", "outdoor", "recreation"],
    
    # Attractions
    "tourist_attraction": ["attraction"],
    "amusement_park": ["recreation", "family", "attraction"],
    "landmark": ["historic", "cultural", "attraction"],
    
    # Shopping
    "shopping_mall": ["shopping", "indoor"],
    "store": ["shopping"],
    
    # Accommodation
    "lodging": ["accommodation"],
    "hotel": ["accommodation"],
    
    # Entertainment
    "movie_theater": ["entertainment", "indoor"],
    "theater": ["cultural", "entertainment"],
    "night_club": ["nightlife", "entertainment"],
    
    # Sports
    "stadium": ["sports", "recreation"],
    "gym": ["sports", "recreation"],
}

# ==========================================================
# 3️⃣ Extract Semantic Tags from Google Types
# ==========================================================
def extract_semantic_tags(google_types: list) -> set:
    """
    Convert Google Places types into semantic tags.
    
    Example:
      ["museum", "point_of_interest", "tourist_attraction"]
      → {"museum", "cultural", "historic", "attraction"}
    """
    semantic_tags = set()
    
    for gtype in google_types:
        # Add the raw type
        semantic_tags.add(gtype.lower())
        
        # Add mapped semantic tags
        if gtype in SEMANTIC_TAG_MAPPING:
            semantic_tags.update(SEMANTIC_TAG_MAPPING[gtype])
    
    return semantic_tags
    
# ==========================================================
# 4️⃣ Create Binary Tag Features
# ==========================================================
def create_binary_tag_features(tags: set, all_possible_tags: set) -> dict:
    """
    Create binary features for each possible tag.
    
    Example:
      tags = {"museum", "historic", "cultural"}
      all_possible_tags = {"museum", "historic", "cultural", "food", "nature"}
      → {"is_museum": 1, "is_historic": 1, "is_cultural": 1, "is_food": 0, "is_nature": 0}
    """
    return {f"is_{tag}": (1 if tag in tags else 0) for tag in all_possible_tags}

# ==========================================================
# Build photo URL
# ==========================================================
def build_photo_url(ref):
    """
    Fetches the final, permanent image URL by following the 302 redirect 
    from the Google Places Photo API endpoint using a GET request.
    """
    if not ref:
        return None
    
    # Use maxwidth=400 (or similar) to save on bandwidth and potentially cost
    photo_api_url = f"https://maps.googleapis.com/maps/api/place/photo?maxwidth=1600&photoreference={ref}&key={API_KEY}"
    
    try:
        # Use GET request to correctly trigger the redirect.
        # allow_redirects=True is the default, but we set it explicitly.
        response = requests.get(photo_api_url, allow_redirects=True, timeout=10)
        
        # Check if the final status code is successful (200)
        if response.status_code == 200 and response.url != photo_api_url:
            # The final URL after the redirect is the permanent image URL
            return response.url
        else:
            print(f"⚠️ Failed to get final photo URL. Status: {response.status_code}. Final URL is still API endpoint.")
            return None
            
    except Exception as e:
        print(f"⚠️ Error fetching photo URL: {e}")
        return None

# ==========================================================
# 4️⃣ Google API Calls
# ==========================================================
def query_places(lat: str, lon: str, place_type: str, radius=3000):
    """Perform a single nearbysearch query using New Places API."""
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.priceLevel,places.priceRange,places.types,places.primaryType,places.photos,places.currentOpeningHours"
    }
    
    payload = {
        "includedTypes": [place_type],
        "includedPrimaryTypes": [place_type],
        "rankPreference": "POPULARITY",
        "locationRestriction": {
            "circle": {
                "center": {
                    "latitude": float(lat),
                    "longitude": float(lon)
                },
                "radius": radius
            }
        }
    }
    
    res = requests.post(BASE_URL, json=payload, headers=headers)
    if res.status_code != 200:
        print(f"⚠️ Google Places request failed ({res.status_code}): {res.text}")
        return []
    return res.json().get("places", [])


def get_place_details(place_id: str):
    """Fetch detailed information for a specific place."""
    params = {
        "place_id": place_id,
        "fields": "opening_hours,user_ratings_total,photos,types,price_level",
        "key": API_KEY
    }

    try:
        r = requests.get(DETAILS_URL, params=params, timeout=10)
        data = r.json()

        if data.get("status") != "OK":
            return {}

        res = data.get("result", {})

        # Opening hours
        opening_hours = None
        if "opening_hours" in res:
            opening_hours = "|".join(res["opening_hours"].get("weekday_text", []))

        # Photos
        photos = res.get("photos", [])
        photo_ref = photos[0]["photo_reference"] if photos else None

        # Types
        types = res.get("types", [])

        # Cuisine extraction (simple)
        cuisine = None
        for t in types:
            if "_restaurant" in t:
                cuisine = t.replace("_restaurant", "")
                break

        return {
            "opening_hours": opening_hours,
            "user_ratings_total": res.get("user_ratings_total", 0),
            "types": types,
            "photo_reference": photo_ref,
            "photo_count": len(photos),
            "price_level": res.get("price_level"),
            "cuisine": cuisine
        }

    except Exception:
        return {}

# ==========================================================
# 5️⃣ Main Fetcher
# ==========================================================
def fetch_google_places_multilabel(cities=None, place_types=None, radius=3000, 
                                    fetch_details=False) -> pd.DataFrame:
    """
    Fetch Google Places with MULTI-LABEL semantic tags using New Places API.
    
    Returns DataFrame with:
      - Standard columns (place_id, place_name, etc.)
      - Multi-label tags (types_list)
      - Binary tag features (is_museum, is_historic, etc.)
    """
    if cities is None:
        cities = CITY_COORDS.keys()
    if place_types is None:
        place_types = DEFAULT_PLACE_TYPES

    all_rows = []
    all_semantic_tags = set()  # Track all unique semantic tags
    
    print(f"🌍 Fetching Google Places with MULTI-LABEL tags for {len(cities)} cities...")

    for city in cities:
        if city not in CITY_COORDS:
            print(f"⚠️ Skipping {city}")
            continue

        lat, lon = CITY_COORDS[city].split(",")

        for ptype in place_types:
            print(f"🔎 Fetching {ptype}s in {city}...")
            results = query_places(lat, lon, ptype, radius)

            for p in results:
                # Extract location data from new API format
                location = p.get("location", {})
                
                # Basic data from New Places API
                base_data = {
                    "place_id": p.get("id"),
                    "place_name": p.get("displayName", {}).get("text"),
                    "category": ptype,  # Primary category
                    "city": city,
                    "lat": location.get("latitude"),
                    "lon": location.get("longitude"),
                    "place_rating": p.get("rating"),
                    "price_level": p.get("priceLevel"),
                    "user_ratings_total": p.get("userRatingCount", 0),
                }

                # Collect types from new API
                google_types = p.get("types", [])
                primary_type = p.get("primaryType")
                if primary_type and primary_type not in google_types:
                    google_types.append(primary_type)

                # Extract opening hours
                opening_hours_data = p.get("currentOpeningHours", {})
                if opening_hours_data and "weekdayDescriptions" in opening_hours_data:
                    base_data["opening_hours"] = "|".join(opening_hours_data["weekdayDescriptions"])
                else:
                    base_data["opening_hours"] = None

                # Extract photos
                photos = p.get("photos", [])
                base_data["photo_count"] = len(photos)
                if photos:
                    # Get first photo reference (name field in new API)
                    photo_name = photos[0].get("name", "")
                    base_data["photo_reference"] = photo_name
                    # For new API, photo URL construction is different
                    # We'll store the photo name and can construct URL later if needed
                    base_data["image_url"] = None  # Will need different handling for new API
                else:
                    base_data["photo_reference"] = None
                    base_data["image_url"] = None

                # Extract price range directly from API
                price_range_data = p.get("priceRange", {})
                if price_range_data:
                    # New API provides startPrice and endPrice
                    start = price_range_data.get("startPrice", {})
                    end = price_range_data.get("endPrice", {})
                    if start and end:
                        start_currency = start.get("currencyCode", "GBP")
                        start_units = start.get("units", "0")
                        start_nanos = start.get("nanos", 0)
                        
                        end_units = end.get("units", "0")
                        end_nanos = end.get("nanos", 0)
                        
                        # Format with currency symbol
                        currency_symbol = "£" if start_currency == "GBP" else start_currency
                        start_amount = f"{start_units}.{start_nanos:02d}" if start_nanos else start_units
                        end_amount = f"{end_units}.{end_nanos:02d}" if end_nanos else end_units
                        
                        base_data["price_range"] = f"{currency_symbol}{start_amount}–{currency_symbol}{end_amount}"
                    else:
                        base_data["price_range"] = None
                else:
                    base_data["price_range"] = None

                # Extract cuisine (simplified)
                cuisine = None
                for t in google_types:
                    if "_restaurant" in t:
                        cuisine = t.replace("_restaurant", "")
                        break
                base_data["cuisine"] = cuisine

                # Semantic tags
                semantic_tags = extract_semantic_tags(google_types)
                all_semantic_tags.update(semantic_tags)
                
                # Store tags as pipe-separated string
                base_data["types_list"] = "|".join(sorted(semantic_tags))
                
                all_rows.append(base_data)
            
            time.sleep(1)

    df = pd.DataFrame(all_rows)
    
    # 🆕 Create binary tag features
    print(f"\n🏷️  Creating binary features for {len(all_semantic_tags)} unique tags...")
    
    for idx, row in df.iterrows():
        tags = set(row["types_list"].split("|")) if row["types_list"] else set()
        binary_features = create_binary_tag_features(tags, all_semantic_tags)
        for feature, value in binary_features.items():
            df.at[idx, feature] = value
    
    # Clean up missing values
    df["user_ratings_total"] = df["user_ratings_total"].fillna(0).astype(int)
    df["photo_count"] = df.get("photo_count", 0).fillna(0).astype(int)
    
    print(f"✅ Total fetched: {len(df)} places with {len(all_semantic_tags)} semantic tags")
    print(f"📊 Sample tags: {list(all_semantic_tags)[:15]}")
    
    return df


# ==========================================================
# Run
# ==========================================================
if __name__ == "__main__":
    df = fetch_google_places_multilabel(fetch_details=False)
    out_path = PROCESSED_DIR / "google_places_multilabel.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved → {out_path}")
    
    # Print sample to verify multi-label features
    print("\n📋 Sample place with multi-label tags:")
    sample = df.iloc[0]
    print(f"  Place: {sample['place_name']}")
    print(f"  Primary category: {sample['category']}")
    print(f"  All tags: {sample['types_list']}")
    print(f"  Binary features:")
    tag_cols = [col for col in df.columns if col.startswith("is_")]
    for col in tag_cols[:10]:  # Show first 10
        if sample[col] == 1:
            print(f"    {col}: {sample[col]}")