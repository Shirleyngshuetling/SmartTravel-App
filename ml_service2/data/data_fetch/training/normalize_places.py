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
    Clean, standardize, and deduplicate combined place data from Google Places,
    Geoapify, and OSM, while preserving original case-sensitive API place IDs.
    """

    if df.empty:
        print("⚠️ No data provided for normalization.")
        return pd.DataFrame(columns=[
            "place_id", "place_name", "category", "city",
            "place_rating", "price_level", "lat", "lon"
        ])

    # ------------------------------------------------------
    # 1. Standardize column names
    # ------------------------------------------------------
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

    # ------------------------------------------------------
    # 2. Identify is_* tag columns & keep allowed semantic ones
    # ------------------------------------------------------
    ALLOWED_TAGS = {
        "cafe","bakery","library","book_store","casual_dining",
        "food","dining","restaurant","bar","nightlife","social",
        "takeaway","quick_service","accessible",
        "museum","art_gallery","church","religious","historic",
        "cultural","mosque",
        "movie_theater","amusement_arcade","aquarium","entertainment",
        "park","outdoor","nature","family","recreation",
        "shopping","clothing_store","department_store","jewelry_store","indoor",
        "lodging","spa","accommodation","wellness",
        "tourist_attraction","point_of_interest",
    }

    tag_cols = [c for c in df.columns if c.startswith("is_")]
    clean_tag_cols = [c for c in tag_cols if c.replace("is_", "") in ALLOWED_TAGS]

    print(f"🧹 Removed {len(tag_cols) - len(clean_tag_cols)} noisy tag columns")
    print(f"🏷️ Keeping {len(clean_tag_cols)} clean tag features")

    # ------------------------------------------------------
    # 3. Ensure required columns exist
    # ------------------------------------------------------
    required_cols = [
        "place_id", "place_name", "category", "city",
        "place_rating", "price_level", "lat", "lon"
    ] + clean_tag_cols

    # Fill missing tag values
    for col in clean_tag_cols:
        df[col] = df[col].fillna(0).astype(int)

    # ------------------------------------------------------
    # 4. Clean & normalize place_id (NO lowercase)
    # ------------------------------------------------------
    # 4.1 Convert to string, strip whitespace, remove hidden unicode
    df["place_id"] = (
        df["place_id"]
        .astype(str)
        .str.strip()
        .str.replace(r"\s+", "", regex=True)
        .str.replace(r"[\u200B-\u200E\uFEFF]", "", regex=True)
    )

    # 4.2 Add stable prefixes WITHOUT altering original case-sensitive ID
    def apply_prefix(pid):
        pid_clean = pid.strip()

        # Google Place ID pattern (ChIJ...)
        if pid_clean.startswith("ChIJ") or pid_clean.startswith("EAIa") or len(pid_clean) == 27:
            return "google_" + pid_clean

        # Geoapify IDs start long & hashed
        if len(pid_clean) > 40:
            return "geo_" + pid_clean

        # OSM IDs detected by numeric or "node/way/relation"
        if pid_clean.startswith("osm"):
            return pid_clean

        # fallback
        return "unknown_" + pid_clean

    df["place_id"] = df["place_id"].apply(apply_prefix)

    # ------------------------------------------------------
    # 5. Standard cleanup of other fields
    # ------------------------------------------------------
    df["place_name"] = df["place_name"].astype(str).str.strip()
    df["category"] = df["category"].astype(str).str.lower().str.replace("|", ", ")
    df["city"] = df["city"].astype(str).str.strip().str.title()

    df["place_rating"] = pd.to_numeric(df["place_rating"], errors="coerce")
    
    # Map Google Places API price_level strings to numeric values (0-4)
    price_level_mapping = {
        "PRICE_LEVEL_FREE": 0,
        "PRICE_LEVEL_INEXPENSIVE": 1,
        "PRICE_LEVEL_MODERATE": 2,
        "PRICE_LEVEL_EXPENSIVE": 3,
        "PRICE_LEVEL_VERY_EXPENSIVE": 4
    }
    df["price_level"] = df["price_level"].replace(price_level_mapping)
    df["price_level"] = pd.to_numeric(df["price_level"], errors="coerce")
    
    df["lat"] = pd.to_numeric(df["lat"], errors="coerce")
    df["lon"] = pd.to_numeric(df["lon"], errors="coerce")

    # ------------------------------------------------------
    # 6. Handle missing values
    # ------------------------------------------------------
    if df["place_rating"].notna().any():
        avg_rating = round(df["place_rating"].mean(), 1)
    else:
        avg_rating = 4.0

    df["place_rating"] = df["place_rating"].fillna(avg_rating).clip(1, 5)
    df["price_level"] = df["price_level"].fillna(3).clip(0, 4)

    df = df.dropna(subset=["place_name", "city"])

    # ------------------------------------------------------
    # 7. Deduplicate
    # ------------------------------------------------------
    df = df.drop_duplicates(subset=["place_id", "city"], keep="first").reset_index(drop=True)

    # ------------------------------------------------------
    # 8. Clean categories
    # ------------------------------------------------------
    df["category"] = df["category"].astype(str).str.replace(r"[\[\]'\" ]", "", regex=True)
    df["category"] = df["category"].str.replace("catering.restaurant", "restaurant")
    df["category"] = df["category"].str.replace("catering.cafe", "cafe")
    df["category"] = df["category"].str.replace("lodging.hotel", "hotel")
    df["category"] = df["category"].str.replace("point_of_interest", "attraction")
    df["category"] = df["category"].str.replace("tourist_attraction", "attraction")
    df["category"] = df["category"].str.replace("food", "restaurant")

    # ------------------------------------------------------
    # 9. Final tidy dataset
    # ------------------------------------------------------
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
