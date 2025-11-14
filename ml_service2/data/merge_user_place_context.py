"""
SmartTravel - Merge User + Place + Feedback Data
------------------------------------------------
Builds a training-ready dataset for DeepFM recommender model.

Combines:
  • User profiles (users.csv)
  • Feedback or simulated ratings (feedback.csv)
  • Unified place metadata (places_combined.csv from Google/Geopify/OSM)

Optional:
  • Kaggle Travel Review Ratings (external enrichment if available)

Skips weather/events since those are handled at runtime.

✅ Output: data/processed/user_place_context.csv
"""

import os, sys
import pandas as pd
from pathlib import Path

# Ensure (project root) is on sys.path so 'model' package can be imported
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent  # ml_service2/
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR

# ==========================================================
# 1️⃣ Load base datasets
# ==========================================================
PROC = DATA_DIR / "processed"

users_path = PROC / "users.csv"
feedback_path = PROC / "feedback.csv"
places_path = PROC / "places_combined.csv"

if not (users_path.exists() and feedback_path.exists() and places_path.exists()):
    raise FileNotFoundError("❌ Missing one or more required input files "
                            "(users.csv, feedback.csv, places_combined.csv).")

users = pd.read_csv(users_path)
feedback = pd.read_csv(feedback_path)
places = pd.read_csv(places_path)

print(f"✅ Loaded users: {len(users)} rows")
print(f"✅ Loaded feedback: {len(feedback)} rows")
print(f"✅ Loaded places: {len(places)} unique entries")

# ==========================================================
# 2️⃣ Merge user feedback with place metadata
# ==========================================================
merged = feedback.merge(places, on="place_id", how="left")
print(f"✅ Merged feedback + places → {len(merged)} rows")
print("Columns after merge:", merged.columns.tolist())

# --- Unify place_name columns ---
if "place_name_x" in merged.columns and "place_name_y" in merged.columns:
    merged["place_name"] = merged["place_name_y"].combine_first(merged["place_name_x"])
    merged.drop(columns=["place_name_x", "place_name_y"], inplace=True)
elif "place_name_y" in merged.columns:
    merged.rename(columns={"place_name_y": "place_name"}, inplace=True)
elif "place_name_x" in merged.columns:
    merged.rename(columns={"place_name_x": "place_name"}, inplace=True)

# --- Handle place_rating duplicates ---
rating_cols = [c for c in merged.columns if c.startswith("place_rating")]
if len(rating_cols) > 1:
    print(f"⚙️ Merging duplicate rating columns: {rating_cols}")
    merged["place_rating"] = merged[rating_cols].bfill(axis=1).iloc[:, 0]
    merged.drop(columns=rating_cols[1:], inplace=True)
elif "place_rating" not in merged.columns:
    # Fallback if rating column missing
    if "rating" in merged.columns:
        merged.rename(columns={"rating": "place_rating"}, inplace=True)
    else:
        merged["place_rating"] = 4.0  # default fallback

# --- Keep user feedback rating separate ---
if "rating" in merged.columns and "feedback_rating" not in merged.columns:
    merged.rename(columns={"rating": "feedback_rating"}, inplace=True)
elif "rating" not in merged.columns and "feedback_rating" not in merged.columns:
    merged["feedback_rating"] = None


# ==========================================================
# 3️⃣ Merge with user profile
# ==========================================================
merged = merged.merge(users, on="user_id", how="left")
print(f"✅ Merged with users → {len(merged)} rows")

# ==========================================================
# 4️⃣ Optional: Integrate Kaggle Travel Review Ratings
# ==========================================================
KAGGLE_PATH = DATA_DIR / "external" / "kaggle_travel_review_ratings.csv"
if KAGGLE_PATH.exists():
    kaggle_df = pd.read_csv(KAGGLE_PATH)
    kaggle_df.rename(columns=lambda x: x.strip(), inplace=True)

    kaggle_long = kaggle_df.melt(
        id_vars=["User"],
        var_name="category",
        value_name="feedback_rating"
    )

    kaggle_long.rename(columns={"User": "user_id"}, inplace=True)
    kaggle_long["category"] = kaggle_long["category"].str.lower().str.replace("category ", "")

    category_map = {
        "1": "churches", "2": "resorts", "3": "beaches", "4": "parks", "5": "theatres",
        "6": "museums", "7": "malls", "8": "zoo", "9": "restaurants", "10": "pubs/bars",
        "11": "local services", "12": "burger/pizza shops", "13": "hotels", "14": "juice bars",
        "15": "art galleries", "16": "dance clubs", "17": "swimming pools", "18": "gyms",
        "19": "bakeries", "20": "beauty & spas", "21": "cafes", "22": "view points",
        "23": "monuments", "24": "gardens"
    }
    kaggle_long["category_name"] = kaggle_long["category"].map(category_map)

    print(f"✅ Loaded Kaggle user ratings: {len(kaggle_long)} rows")

    merged = merged.merge(
        kaggle_long,
        left_on=["user_id", "category"],
        right_on=["user_id", "category_name"],
        how="left"
    )

    # Safely combine feedback columns
    if {"feedback_rating_x", "feedback_rating_y"}.issubset(merged.columns):
        merged["feedback_rating"] = merged["feedback_rating_y"].combine_first(merged["feedback_rating_x"])
        merged.drop(columns=["feedback_rating_x", "feedback_rating_y"], inplace=True)
        print("✅ Integrated Kaggle ratings into feedback column")
    else:
        print("ℹ️ No overlapping Kaggle ratings found — skipped integration.")
else:
    print("⚠️ Kaggle dataset not found — skipping enrichment.")

# ==========================================================
# 5️⃣ Final cleanup & feature selection
# ==========================================================
# Keep user feedback rating separate
if "rating" in merged.columns and "feedback_rating" not in merged.columns:
    merged.rename(columns={"rating": "feedback_rating"}, inplace=True)
elif "rating" not in merged.columns and "feedback_rating" not in merged.columns:
    merged["feedback_rating"] = None

final_cols = [
    "user_id", "age", "home_city", "preference",
    "place_id", "place_name", "category", "city",
    "place_rating", "price_level", "feedback_rating"
]

for col in final_cols:
    if col not in merged.columns:
        merged[col] = None

# --- Handle duplicate columns (common after merge) ---
dup_cols = [c for c in merged.columns if c == "place_rating"]
if len(dup_cols) > 1:
    merged["place_rating"] = merged[dup_cols[0]]
    merged.drop(columns=dup_cols[1:], inplace=True)

merged = merged[final_cols].drop_duplicates().reset_index(drop=True)

# Handle missing values
if merged["price_level"].notna().any():
    merged["price_level"] = merged["price_level"].fillna(merged["price_level"].median())
else:
    merged["price_level"] = 3

merged["feedback_rating"] = merged["feedback_rating"].fillna(merged["place_rating"])
merged["feedback_rating"] = merged["feedback_rating"].clip(1, 5)

# ==========================================================
# 6️⃣ Save merged dataset
# ==========================================================
out_path = PROC / "user_place_context.csv"
merged.to_csv(out_path, index=False)

print(f"\n✅ Saved merged dataset → {out_path}")
print(f"📊 Rows: {len(merged)}, Columns: {len(merged.columns)}")
