"""
SmartTravel - Enhanced DeepFM Training Data Merger
--------------------------------------------------
Merges:
  • Users (with personas)
  • Places (20k UK POIs with multi-label semantic tags: is_art, is_historic, etc)
  • Feedback (realistic trip-based interactions)
  • Context (weather, events - optional)

Output: user_place_context_multilabel.csv with rich behavioral features
"""

import os, sys
import pandas as pd
from pathlib import Path

# Ensure (project root) is on sys.path so 'model' package can be imported
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent  # ml_service2/
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

def merge_enhanced_data():
    """
    Merge all datasets with multi-label features preserved.
    """
    print("📂 Loading datasets...")
    
    # Load core datasets
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    feedback = pd.read_csv(PROCESSED_DIR / "feedback.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")
    
    print(f"  ✓ Users: {len(users)} rows")
    print(f"  ✓ Feedback: {len(feedback)} interactions")
    print(f"  ✓ Places: {len(places)} places")
    
    # --- FIX: Convert all booleans in feedback to 0/1 ---
    bool_cols = [c for c in feedback.columns 
                if feedback[c].dtype == "bool" or feedback[c].dtype == "object" and feedback[c].isin([True, False]).any()]

    print(f"📝 Normalizing {len(bool_cols)} boolean columns to numeric 0/1")

    for col in bool_cols:
        feedback[col] = feedback[col].replace({True:1, False:0}).astype(int)
        
    #  Extract multi-label tag columns from places
    tag_cols = [col for col in places.columns if col.startswith("is_")]
    print(f"  ✓ Multi-label tags: {len(tag_cols)} semantic features")
    
    # ==========================================================
    # Step 1: Merge feedback with places
    # ==========================================================
    print("\n🔗 Merging feedback with places...")
    merged = feedback.merge(places, on="place_id", how="left")
    
    # Check for orphaned feedback (place_id not in places)
    orphaned = merged["place_name"].isna().sum()
    if orphaned > 0:
        print(f"  ⚠️ Warning: {orphaned} feedback entries have missing places. Dropping...")
        merged = merged.dropna(subset=["place_name"])
    
    print(f"  ✓ After merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 2: Merge with users
    # ==========================================================
    print("🔗 Merging with users...")
    merged = merged.merge(users, on="user_id", how="left")
    
    # Check for missing users
    missing_users = merged[merged["age"].isna()]
    if len(missing_users) > 0:
        print(f"  ⚠️ Warning: {len(missing_users)} rows have missing user data. Dropping...")
        merged = merged.dropna(subset=["age"])
    
    print(f"  ✓ After merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 3: Feature Engineering
    # ==========================================================
    print("⚙️ Engineering features...")
    
    # --- Temporal Features ---
    if "timestamp" in merged.columns:
        merged["timestamp"] = pd.to_datetime(merged["timestamp"], errors="coerce")
        merged["hour"] = merged["timestamp"].dt.hour
        merged["day_of_week"] = merged["timestamp"].dt.dayofweek
        merged["month"] = merged["timestamp"].dt.month
    
    # --- Distance Buckets (for categorical embeddings) ---
    if "distance_from_home_km" in merged.columns:
        merged["distance_bucket"] = pd.cut(
            merged["distance_from_home_km"],
            bins=[0, 10, 30, 60, 100, 200, 1000],
            labels=["very_close", "close", "medium", "far", "very_far", "extreme"]
        ).astype(str)
    
    # --- Price-Age Interaction ---
    if "price_level" in merged.columns and "age" in merged.columns:
        merged["price_age_interaction"] = merged["price_level"] * (merged["age"] / 100)
    
    # ==========================================================
    # Step 4: Select Final Features for DeepFM
    # ==========================================================
    print("📋 Selecting DeepFM features...")
    
    # Define core feature columns
    core_features = [
        # User features
        "user_id", "age", "home_city", "persona", "price_sensitivity",
        
        # Place features (base)
        "place_id", "place_name", "category", "city", 
        "place_rating", "price_level", "lat", "lon",
        
        # Interaction features
        "distance_from_home_km",
        "dwell_time_seconds", "clicked",
        
        # Temporal features
        "season", "is_weekend",
        
        # Trip preference flags
        "wants_cafe", "wants_dining", "wants_art", "wants_entertainment",
        "wants_nature", "wants_shopping", "wants_accommodation", "wants_attractions",
        
        # Context features
        "time_of_day", "hour", "temperature", "weather_condition",
        "event_count", "event_rank",
        
        # Interaction metadata
        "interaction_type", "review_count",
        
        # Target
        "feedback_rating", "booked"
    ]
    
    #  Add ALL multi-label tag features
    feature_cols = core_features + tag_cols
    
    # Keep only existing columns
    available_cols = [col for col in feature_cols if col in merged.columns]
    final = merged[available_cols].copy()
    
    print(f"  ✓ Selected {len(available_cols)} features")
    print(f"    • Core features: {len([c for c in core_features if c in available_cols])}")
    print(f"    • Multi-label tags: {len([c for c in tag_cols if c in available_cols])}")
    
    # ==========================================================
    # Step 5: Handle Missing Values
    # ==========================================================
    print("🧹 Cleaning data...")
    
    #  Fill binary tag features with 0 (not median!)
    binary_cols = tag_cols + [
        "wants_cafe", "wants_dining", "wants_art", "wants_entertainment",
        "wants_nature", "wants_shopping", "wants_accommodation", "wants_attractions",
        "clicked", "is_weekend"
    ]
    
    for col in binary_cols:
        if col in final.columns:
            final[col] = final[col].fillna(0).astype(int)
    
    # Fill other numeric nulls with median
    numeric_cols = final.select_dtypes(include=[np.number]).columns
    for col in numeric_cols:
        if col not in tag_cols and col not in ["feedback_rating", "booked"]:
            final[col] = final[col].fillna(final[col].median())
    
    # Fill categorical nulls
    categorical_cols = final.select_dtypes(include=["object", "category"]).columns
    for col in categorical_cols:
        final[col] = final[col].fillna("unknown")
    
    print("  ✓ All missing values handled")
    
    # ==========================================================
    # Step 6: Rename 'persona' to 'preference' if needed
    # ==========================================================
    # DeepFM trainer expects 'preference' column
    if "persona" in final.columns:
        final = final.rename(columns={"persona": "preference"})
    
    # ==========================================================
    # Step 7: Verify Data Quality
    # ==========================================================
    print("\n🔍 Data quality checks...")
    
    # Check for remaining NaNs
    nan_counts = final.isna().sum()
    if nan_counts.sum() > 0:
        print("  ⚠️ Warning: Still have NaN values:")
        print(nan_counts[nan_counts > 0])
    else:
        print("  ✓ No NaN values")
    
    # Check target distribution
    if "feedback_rating" in final.columns:
        rating_dist = final["feedback_rating"].value_counts().sort_index()
        print(f"\n  Rating distribution:")
        for rating, count in rating_dist.items():
            print(f"    {rating}★: {count} ({count/len(final)*100:.1f}%)")
    
    #  Check multi-label tag usage
    print(f"\n  Multi-label tag statistics:")
    if tag_cols:
        tag_usage = final[tag_cols].sum().sort_values(ascending=False)
        print(f"    Most common tags:")
        for tag, count in tag_usage.head(10).items():
            print(f"      {tag}: {count} ({count/len(final)*100:.1f}%)")
    # Check trip preference distribution
    trip_pref_cols = [c for c in final.columns if c.startswith("wants_")]
    if trip_pref_cols:
        print(f"\n  Trip preference usage:")
        for col in trip_pref_cols:
            usage = final[col].sum()
            print(f"    {col}: {usage} ({usage/len(final)*100:.1f}%)")
    
    # Check interaction type distribution
    if "interaction_type" in final.columns:
        print(f"\n  Interaction type distribution:")
        type_dist = final["interaction_type"].value_counts()
        for itype, count in type_dist.items():
            print(f"    {itype}: {count} ({count/len(final)*100:.1f}%)")
    # ==========================================================
    # Step 8: Save Final Dataset
    # ==========================================================
    out_path = PROCESSED_DIR / "user_place_context_multilabel.csv"
    final.to_csv(out_path, index=False)
    
    print(f"\n✅ Saved DeepFM training dataset → {out_path}")
    print(f"📊 Final dataset:")
    print(f"  • Rows: {len(final):,}")
    print(f"  • Columns: {len(final.columns)}")
    print(f"  • Memory: {final.memory_usage(deep=True).sum() / 1024**2:.1f} MB")
    
    # ==========================================================
    # Step 9: Generate Statistics Report
    # ==========================================================
    print("\n📈 Dataset Statistics:")
    print(f"  • Unique users: {final['user_id'].nunique()}")
    print(f"  • Unique places: {final['place_id'].nunique()}")
    print(f"  • Unique cities: {final['city'].nunique()}")
    print(f"  • Avg rating: {final['feedback_rating'].mean():.2f}")
    print(f"  • Rating std: {final['feedback_rating'].std():.2f}")
    
    if "booked" in final.columns:
        print(f"  • Booking rate: {final['booked'].mean():.1%}")
    
    if "distance_from_home_km" in final.columns:
        print(f"  • Avg distance: {final['distance_from_home_km'].mean():.1f} km")
    
    if "dwell_time_seconds" in final.columns:
        print(f"  • Avg dwell time: {final['dwell_time_seconds'].mean():.0f} seconds")
    
    # Review count stats
    if "review_count" in final.columns:
        print(f"  • Avg review count: {final['review_count'].mean():.0f}")
        print(f"  • Median review count: {final['review_count'].median():.0f}")
    # User persona distribution
    if "preference" in final.columns:
        print(f"\n  User persona distribution:")
        persona_dist = final.groupby("preference")["user_id"].nunique()
        for persona, count in persona_dist.items():
            print(f"    {persona}: {count} users")
    
    # Category distribution
    if "category" in final.columns:
        print(f"\n  Top 10 categories:")
        cat_dist = final["category"].value_counts().head(10)
        for cat, count in cat_dist.items():
            print(f"    {cat}: {count} ({count/len(final)*100:.1f}%)")
    
    return final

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
