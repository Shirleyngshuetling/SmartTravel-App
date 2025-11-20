"""
SmartTravel – Normalize Place Datasets (Training)
-------------------------------------------------
Cleans and standardizes raw place data fetched from:
  • Google Places
  • Geoapify
  • OpenStreetMap (Overpass)

Ensures a unified schema for model training:
  place_id, place_name, category, city, place_rating, price_level, lat, lon

✅ Output: returned DataFrame (saved by fetch_data_pipeline.py as places_combined.csv)
"""

import pandas as pd
from pathlib import Path
DATA_DIR = Path(__file__).resolve().parents[3] / "data"

# ==========================================================
# 1️⃣  Core Normalization Function
# ==========================================================
def normalize_places(df: pd.DataFrame) -> pd.DataFrame:
    """
    Clean, standardize, and deduplicate combined place data from multiple APIs.

    Args:
        df (pd.DataFrame): concatenated DataFrame of raw data from
                           Google, Geoapify, and OSM fetchers.

    Returns:
        pd.DataFrame: normalized and cleaned dataset.
    """

    if df.empty:
        print("⚠️ No data provided for normalization.")
        return pd.DataFrame(columns=[
            "place_id", "place_name", "category", "city",
            "place_rating", "price_level", "lat", "lon"
        ])

    # ======================================================
    # 2️⃣  Standardize column names (rename variations)
    # ======================================================
    rename_map = {
        "name": "place_name",
        "placeName": "place_name",
        "title": "place_name",
        "categories": "category",
        "category_name": "category",
        "rating": "place_rating",
        "rank": "place_rating",
        "score": "place_rating",
        "city_searched": "city",
        "city_name": "city",
        "latitude": "lat",
        "longitude": "lon",
    }

    df = df.rename(columns=rename_map)

    # ======================================================
    # 3️⃣  Ensure required columns exist
    # ======================================================
    required_cols = [
        "place_id", "place_name", "category", "city",
        "place_rating", "price_level", "lat", "lon"
    ]
    
    # ======================================================
    # 🧹 3.1 Tag Filtering: Keep ONLY meaningful is_* columns
    # ======================================================

    ALLOWED_TAGS = {
        # ---- Card 1: Chill & Cafe ----
        "cafe", "bakery", "library", "book_store", "casual_dining",

        # ---- Card 2: Dining & Nightlife ----
        "food", "dining", "restaurant", "bar", "nightlife", "social",
        "takeaway", "quick_service", "accessible",

        # ---- Card 3: Art & History ----
        "museum", "art_gallery", "church", "religious", "historic",
        "cultural", "mosque",

        # ---- Card 4: Entertainment ----
        "movie_theater", "amusement_arcade", "aquarium", "entertainment",

        # ---- Card 5: Nature ----
        "park", "outdoor", "nature", "family", "recreation",

        # ---- Card 6: Shopping ----
        "shopping", "clothing_store", "department_store",
        "jewelry_store", "indoor",

        # ---- Card 7: Accommodation ----
        "lodging", "spa", "accommodation", "wellness",

        # ---- Card 8: Attractions ----
        "tourist_attraction", "point_of_interest",
    }

    # Identify all is_* columns detected from all fetchers
    tag_cols = [col for col in df.columns if col.startswith("is_")]

    # Keep only allowed semantic tag columns
    clean_tag_cols = [
        col for col in tag_cols
        if col.replace("is_", "") in ALLOWED_TAGS
    ]

    print(f"🧹 Removed {len(tag_cols) - len(clean_tag_cols)} noisy tag columns")
    print(f"🏷️ Keeping {len(clean_tag_cols)} clean semantic tag features")

    required_cols.extend(clean_tag_cols)

    # Fill binary tag values
    for col in clean_tag_cols:
        df[col] = df[col].fillna(0).astype(int)


    # Ensure required columns exist
    for col in required_cols:
        if col not in df.columns:
            df[col] = None
    
    # 🆕 ADD: Fill missing binary features with 0
    for col in tag_cols:
        df[col] = df[col].fillna(0).astype(int)
    
    print(f"✅ Keeping {len(tag_cols)} multi-label tag features")
    
    

    # ======================================================
    # 4️⃣  Type conversions and cleanup
    # ======================================================
    df["place_id"] = df["place_id"].astype(str).fillna("unknown")
    # -------------------------------------------------------
    # Normalize place_id format across all APIs
    # -------------------------------------------------------

    # 1. Convert to string, strip whitespace, remove all whitespace inside
    df["place_id"] = (
        df["place_id"]
        .astype(str)
        .str.strip()
        .str.replace(r"\s+", "", regex=True)
    )

    # 2. Remove hidden unicode characters (common in OSM exports)
    df["place_id"] = df["place_id"].str.replace(r"[\u200B-\u200E\uFEFF]", "", regex=True)

    # 3. Lowercase everything (Google IDs are case-sensitive but merging must match)
    df["place_id"] = df["place_id"].str.lower()

    # 4. Add stable prefixes for different APIs
    # (Detect by ID pattern — this is robust)
    df.loc[df["place_id"].str.startswith("chij"), "place_id"] = \
        "google_" + df["place_id"]

    df.loc[df["place_id"].str.startswith("osm_"), "place_id"] = \
        df["place_id"]  # already good

    df.loc[df["place_id"].str.startswith("geo_"), "place_id"] = \
        df["place_id"]  # already good

    # 5. Optional: ensure uniqueness even after cleaning
    df["place_id"] = df["place_id"].astype(str)
    df["place_name"] = df["place_name"].astype(str).str.strip()
    df["category"] = df["category"].astype(str).str.lower().str.replace("|", ", ")
    df["city"] = df["city"].astype(str).str.strip().str.title()

    # Numeric fields
    df["place_rating"] = pd.to_numeric(df["place_rating"], errors="coerce")
    df["price_level"] = pd.to_numeric(df["price_level"], errors="coerce")
    df["lat"] = pd.to_numeric(df["lat"], errors="coerce")
    df["lon"] = pd.to_numeric(df["lon"], errors="coerce")

    # ======================================================
    # 5️⃣  Handle missing and out-of-range values
    # ======================================================
    # Replace null or invalid ratings with mean of available ones
    if df["place_rating"].notna().any():
        avg_rating = round(df["place_rating"].mean(), 1)
    else:
        avg_rating = 4.0
    df["place_rating"] = df["place_rating"].fillna(avg_rating).clip(1, 5)

    # Default price level = 3 if missing
    df["price_level"] = df["price_level"].fillna(3).clip(1, 5)

    # Drop rows missing essential info (place_name or city)
    df = df.dropna(subset=["place_name", "city"], how="any")

    # ======================================================
    # 6️⃣  Deduplicate places
    # ======================================================
    df = df.drop_duplicates(subset=["place_name", "city"], keep="first").reset_index(drop=True)

    # ======================================================
    # 7️⃣  Optional: Clean category strings
    # ======================================================
    # Flatten nested or list-like strings (e.g., ['catering.restaurant'] → 'restaurant')
    df["category"] = df["category"].astype(str).str.replace(r"[\[\]'\" ]", "", regex=True)
    df["category"] = df["category"].str.replace("catering.restaurant", "restaurant")
    df["category"] = df["category"].str.replace("catering.cafe", "cafe")
    df["category"] = df["category"].str.replace("lodging.hotel", "hotel")
    df["category"] = df["category"].str.replace("point_of_interest", "attraction")
    df["category"] = df["category"].str.replace("tourist_attraction", "attraction")
    df["category"] = df["category"].str.replace("food", "restaurant")

    # ======================================================
    # 8️⃣  Final tidy DataFrame
    # ======================================================
    normalized = df[required_cols].reset_index(drop=True)
    print(f"✅ Normalized {len(normalized)} places ({normalized['city'].nunique()} cities).")

    return normalized


# ==========================================================
# 9️⃣  Manual Test Run (Optional)
# ==========================================================
if __name__ == "__main__":
    import os
    test_path = Path(__file__).resolve().parents[3] / "data" / "processed"
    google_path = test_path / "google_places_multilabel.csv"
    geopify_path = test_path / "geopify_places.csv"
    osm_path = test_path / "osm_places_multilabel.csv"

    if all(p.exists() for p in [google_path, geopify_path, osm_path]):
        df = pd.concat([
            pd.read_csv(google_path),
            pd.read_csv(geopify_path),
            pd.read_csv(osm_path)
        ], ignore_index=True)
        normalized = normalize_places(df)
        out_path = test_path / "places_combined.csv"
        normalized.to_csv(out_path, index=False)
        print(f"💾 Saved normalized places → {out_path}")
        
        # For checking correct place_id, should output 0 if correct format
        # feedback = pd.read_csv(DATA_DIR / "processed" / "feedback.csv")
        # places = pd.read_csv(DATA_DIR / "processed" / "places_combined.csv")

        # print(sum(~feedback["place_id"].isin(places["place_id"])))
    else:
        print("⚠️ Missing one or more source CSVs — run the training fetch pipeline first.")
