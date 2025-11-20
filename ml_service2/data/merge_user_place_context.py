# data/merge_enhanced_deepfm.py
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

import pandas as pd
import numpy as np
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"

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

if __name__ == "__main__":
    merge_enhanced_data()