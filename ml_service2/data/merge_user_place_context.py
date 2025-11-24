"""
SmartTravel - Enhanced DeepFM Training Data Merger 
---------------------------------------------------------------------------
Merges:
  • Users (with swipe preferences)
  • Places (with multi-label semantic tags: is_*)
  • Feedback (realistic trip-based interactions)

Output: user_place_context_multilabel.csv with tag matching features
"""

import pandas as pd
import numpy as np
from pathlib import Path
import sys

# ==========================================================
# Path Setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"

# Add current directory to path for imports
sys.path.append(str(Path(__file__).parent))

# ✅ FIXED: Import from same directory, not synthetic/
try:
    from synthetic.tag_matching_features import add_tag_matching_features_batch
    print("✅ Loaded tag matching module")
except ImportError:
    print("⚠️  WARNING: tag_matching_features_CORRECTED.py not found in same directory")
    print("   Tag matching features will be skipped.")
    print("   Make sure tag_matching_features_CORRECTED.py is in the same folder as this script!")
    
    # Define dummy function to prevent crash
    def add_tag_matching_features_batch(df):
        print("⚠️  Skipping tag matching features (module not found)")
        # Add placeholder columns
        df["tag_overlap_count"] = 0.0
        df["tag_match_ratio"] = 0.0
        df["has_negative_tag"] = 0.0
        df["weighted_match_score"] = 0.0
        df["preference_alignment"] = 0.0
        df["category_group_match"] = 0.0
        df["is_preferred_category_group"] = 0.0
        return df


def merge_enhanced_data():
    """
    Merge all datasets with multi-label features and tag matching.
    """
    print("=" * 60)
    print("SMART TRAVEL - DEEPFM TRAINING DATA MERGER")
    print("=" * 60)
    
    # ==========================================================
    # Step 1: Load Datasets
    # ==========================================================
    print("\n📂 Loading datasets...")
    
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    feedback = pd.read_csv(PROCESSED_DIR / "feedback.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")
    
    print(f"  ✓ Users: {len(users)} rows")
    print(f"  ✓ Feedback: {len(feedback)} interactions")
    print(f"  ✓ Places: {len(places)} places")
    
    # ==========================================================
    # Step 2: Data Type Corrections
    # ==========================================================
    print("\n🔧 Fixing data types...")
    
    # Convert booleans in feedback to 0/1
    bool_cols = [c for c in feedback.columns 
                 if feedback[c].dtype == "bool" or 
                 (feedback[c].dtype == "object" and feedback[c].isin([True, False]).any())]
    
    if bool_cols:
        print(f"  Converting {len(bool_cols)} boolean columns to int")
        for col in bool_cols:
            feedback[col] = feedback[col].replace({True: 1, False: 0}).astype(int)
    
    # ==========================================================
    # Step 3: Extract Tag Columns
    # ==========================================================
    tag_cols = [col for col in places.columns if col.startswith("is_")]
    wants_cols = [col for col in users.columns if col.startswith("wants_")]
    
    print(f"\n🏷️  Found features:")
    print(f"  • POI tags (is_*): {len(tag_cols)}")
    print(f"  • User preferences (wants_*): {len(wants_cols)}")
    
    if len(tag_cols) == 0:
        print("\n⚠️  WARNING: No is_* tag columns found in places!")
        print("   Did you run fetch_places_google_multilabel.py?")
    
    if len(wants_cols) == 0:
        print("\n⚠️  WARNING: No wants_* columns found in users!")
        print("   Did you run generate_users_with_swipes.py?")
    
    # ==========================================================
    # Step 4: Merge Feedback with Places
    # ==========================================================
    print("\n🔗 Merging feedback with places...")
    
    # Select only needed columns from places
    place_cols = ["place_id", "place_name", "category", "city", 
                  "place_rating", "price_level", "lat", "lon"] + tag_cols
    place_cols = [c for c in place_cols if c in places.columns]
    
    merged = feedback.merge(places[place_cols], on="place_id", how="left")
    
    # Check for orphaned feedback
    orphaned = merged["place_name"].isna().sum()
    if orphaned > 0:
        print(f"  ⚠️  Warning: {orphaned} feedback entries missing places. Dropping...")
        merged = merged.dropna(subset=["place_name"])
    
    print(f"  ✓ After merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 5: Merge with Users
    # ==========================================================
    print("\n🔗 Merging with users...")
    
    # Get all user columns (including wants_*, swiped_tags, etc.)
    user_cols_to_merge = [c for c in users.columns 
                          if c not in merged.columns or c == "user_id"]
    
    merged = merged.merge(users[user_cols_to_merge], on="user_id", how="left")
    
    # Check for missing users
    missing_users = merged["age"].isna().sum()
    if missing_users > 0:
        print(f"  ⚠️  Warning: {missing_users} rows missing user data. Dropping...")
        merged = merged.dropna(subset=["age"])
    
    print(f"  ✓ After merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 6: Rename persona to preference (DeepFM expects this)
    # ==========================================================
    if "persona" in merged.columns:
        merged = merged.rename(columns={"persona": "preference"})
        print("  ✓ Renamed 'persona' → 'preference'")
    
    # ==========================================================
    # Step 7: ✅ Compute Tag Matching Features (CRITICAL!)
    # ==========================================================
    print("\n🎯 Computing tag matching features...")
    
    # Check if we have required columns
    required = ["swiped_tags", "negative_tags", "preference_strength"]
    missing = [c for c in required if c not in merged.columns]
    
    if missing:
        print(f"  ⚠️  Missing columns for tag matching: {missing}")
        print("  → Skipping tag matching features")
    else:
        merged = add_tag_matching_features_batch(merged)
    
    # ==========================================================
    # Step 8: Feature Engineering
    # ==========================================================
    print("\n⚙️  Engineering additional features...")
    
    # Temporal features
    if "timestamp" in merged.columns:
        merged["timestamp"] = pd.to_datetime(merged["timestamp"], errors="coerce")
        if "hour" not in merged.columns:
            merged["hour"] = merged["timestamp"].dt.hour
        if "day_of_week" not in merged.columns:
            merged["day_of_week"] = merged["timestamp"].dt.dayofweek
        if "month" not in merged.columns:
            merged["month"] = merged["timestamp"].dt.month
        print("  ✓ Added temporal features")
    
    # Distance buckets (for categorical features)
    if "distance_from_home_km" in merged.columns:
        merged["distance_bucket"] = pd.cut(
            merged["distance_from_home_km"],
            bins=[0, 10, 30, 60, 100, 200, 1000],
            labels=["very_close", "close", "medium", "far", "very_far", "extreme"]
        ).astype(str)
        print("  ✓ Added distance buckets")
    
    # Price-Age interaction
    if "price_level" in merged.columns and "age" in merged.columns:
        merged["price_age_interaction"] = merged["price_level"] * (merged["age"] / 100)
        print("  ✓ Added price-age interaction")
    
    # ==========================================================
    # Step 9: Select Final Features
    # ==========================================================
    print("\n📋 Selecting final features...")
    
    # Core features for DeepFM
    core_features = [
        # User features
        "user_id", "age", "home_city", "preference", "price_sensitivity",
        
        # Place features
        "place_id", "place_name", "category", "city",
        "place_rating", "price_level", "lat", "lon",
        
        # Interaction features
        "distance_from_home_km", "dwell_time_seconds", "clicked",
        
        # Temporal features
        "season", "is_weekend", "time_of_day", "hour",
        
        # Context features
        "temperature", "weather_condition", "event_count", "event_rank",
        
        # Metadata
        "interaction_type", "review_count",
        
        # Tag matching features (dense)
        "tag_overlap_count", "tag_match_ratio", "has_negative_tag",
        "weighted_match_score", "preference_alignment",
        "category_group_match", "is_preferred_category_group",
        
        # Targets
        "feedback_rating", "booked",
    ]
    
    # Add all wants_* and is_* features (binary/sparse)
    binary_features = wants_cols + tag_cols
    
    # Combine all features
    all_features = core_features + binary_features
    
    # Keep only columns that exist
    available_features = [col for col in all_features if col in merged.columns]
    
    # Remove raw columns used only for computation
    raw_cols = ["swiped_tags", "negative_tags", "preference_strength", "types_list"]
    final_features = [col for col in available_features if col not in raw_cols]
    
    final = merged[final_features].copy()
    
    print(f"  ✓ Selected {len(final.columns)} features:")
    print(f"    • Core features: {len([c for c in core_features if c in final.columns])}")
    print(f"    • Binary features (wants_* + is_*): {len([c for c in binary_features if c in final.columns])}")
    
    # ==========================================================
    # Step 10: Handle Missing Values
    # ==========================================================
    print("\n🧹 Cleaning missing values...")
    
    # Fill binary features with 0
    binary_cols_in_df = [col for col in final.columns 
                         if col.startswith("wants_") or col.startswith("is_") 
                         or col in ["clicked", "is_weekend", "booked", "has_negative_tag"]]
    
    for col in binary_cols_in_df:
        final[col] = final[col].fillna(0).astype(int)
    
    print(f"  ✓ Filled {len(binary_cols_in_df)} binary features with 0")
    
    # Fill numeric features with median
    numeric_cols = final.select_dtypes(include=[np.number]).columns
    numeric_to_fill = [col for col in numeric_cols 
                      if col not in binary_cols_in_df 
                      and col not in ["feedback_rating", "booked"]]
    
    for col in numeric_to_fill:
        median_val = final[col].median()
        final[col] = final[col].fillna(median_val if not pd.isna(median_val) else 0)
    
    print(f"  ✓ Filled {len(numeric_to_fill)} numeric features with median")
    
    # Fill categorical features with "unknown"
    categorical_cols = final.select_dtypes(include=["object", "category"]).columns
    for col in categorical_cols:
        final[col] = final[col].fillna("unknown")
    
    print(f"  ✓ Filled {len(categorical_cols)} categorical features with 'unknown'")
    
    # ==========================================================
    # Step 11: Data Quality Checks
    # ==========================================================
    print("\n🔍 Data quality checks...")
    
    # Check for remaining NaNs
    nan_counts = final.isna().sum()
    if nan_counts.sum() > 0:
        print(f"  ⚠️  Warning: {nan_counts.sum()} NaN values remaining:")
        print(nan_counts[nan_counts > 0].head())
    else:
        print("  ✓ No NaN values")
    
    # Check target distribution
    if "feedback_rating" in final.columns:
        print(f"\n  Rating distribution:")
        rating_dist = final["feedback_rating"].value_counts().sort_index()
        for rating, count in rating_dist.items():
            pct = count / len(final) * 100
            bar = "█" * int(pct / 2)
            print(f"    {rating}★: {count:6d} ({pct:5.1f}%) {bar}")
    
    # ==========================================================
    # Step 12: Save Final Dataset
    # ==========================================================
    out_path = PROCESSED_DIR / "user_place_context_multilabel.csv"
    final.to_csv(out_path, index=False)
    
    print("\n" + "=" * 60)
    print("✅ TRAINING DATA PREPARATION COMPLETE")
    print("=" * 60)
    print(f"\n💾 Saved → {out_path}")
    print(f"\n📊 Final Dataset Statistics:")
    print(f"  • Total rows: {len(final):,}")
    print(f"  • Total features: {len(final.columns)}")
    print(f"  • Memory: {final.memory_usage(deep=True).sum() / 1024**2:.1f} MB")
    print(f"\n  • Unique users: {final['user_id'].nunique()}")
    print(f"  • Unique places: {final['place_id'].nunique()}")
    print(f"  • Unique cities: {final['city'].nunique()}")
    print(f"\n  • Avg rating: {final['feedback_rating'].mean():.2f} ± {final['feedback_rating'].std():.2f}")
    
    if "booked" in final.columns:
        print(f"  • Booking rate: {final['booked'].mean():.1%}")
    
    if "distance_from_home_km" in final.columns:
        print(f"  • Avg distance: {final['distance_from_home_km'].mean():.1f} km")
    
    # Tag matching statistics
    if "tag_match_ratio" in final.columns:
        print(f"\n  Tag Matching Performance:")
        print(f"  • Avg match ratio: {final['tag_match_ratio'].mean():.1%}")
        print(f"  • Avg overlap: {final['tag_overlap_count'].mean():.2f} tags")
        print(f"  • With negative tags: {final['has_negative_tag'].mean():.1%}")
    
    # User persona distribution
    if "preference" in final.columns:
        print(f"\n  User Persona Distribution:")
        persona_dist = final.groupby("preference")["user_id"].nunique()
        for persona, count in persona_dist.items():
            print(f"    {persona}: {count} users")
    
    # Interaction types
    if "interaction_type" in final.columns:
        print(f"\n  Interaction Types:")
        type_dist = final["interaction_type"].value_counts()
        for itype, count in type_dist.items():
            print(f"    {itype}: {count} ({count/len(final)*100:.1f}%)")
    
    print("\n" + "=" * 60)
    print("✨ READY FOR DEEPFM TRAINING!")
    print("=" * 60)
    print("\n📝 Next steps:")
    print("  1. python deepfm_train.py")
    print("  2. python deepfm_evaluate.py")
    
    return final


if __name__ == "__main__":
    final_data = merge_enhanced_data()
