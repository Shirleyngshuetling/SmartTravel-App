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
    
    Merges:
    - users.csv (user_id + wants_* features)
    - feedback.csv (user_id + poi_id + interaction data + wants_* + tag_* from POI)
    - deepfm_training_dataset.csv (osm_id + tag_* + cuisine_* features)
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
    places = pd.read_csv(PROCESSED_DIR / "deepfm_training_dataset.csv")
    
    print(f"  ✓ Users: {len(users)} rows")
    print(f"  ✓ Feedback: {len(feedback)} interactions")
    print(f"  ✓ Places: {len(places)} POIs")
    
    # ==========================================================
    # Step 2: Check for Column Alignment
    # ==========================================================
    print("\n🔍 Checking dataset structure...")
    
    # Check if feedback already has POI features (generated behavior script includes them)
    has_poi_features_in_feedback = "tag_cafe" in feedback.columns or "tag_museum" in feedback.columns
    
    if has_poi_features_in_feedback:
        print("  ✓ Feedback already contains POI tag features")
        print("  → Using feedback as primary dataset (no place merge needed)")
        merged = feedback.copy()
    else:
        print("  → Need to merge feedback with places")
        # Rename poi_id to osm_id for merging
        if "poi_id" in feedback.columns and "osm_id" not in feedback.columns:
            feedback = feedback.rename(columns={"poi_id": "osm_id"})
        
        # Merge feedback with places
        merged = feedback.merge(
            places, 
            on="osm_id", 
            how="left",
            suffixes=("", "_place")
        )
        
        # Check for orphaned feedback
        orphaned = merged["name"].isna().sum()
        if orphaned > 0:
            print(f"  ⚠️  Warning: {orphaned} feedback entries missing places. Dropping...")
            merged = merged.dropna(subset=["name"])
        
        print(f"  ✓ After place merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 3: Data Type Corrections
    # ==========================================================
    print("\n🔧 Fixing data types...")
    
    # Convert booleans to 0/1
    bool_cols = [c for c in merged.columns 
                 if merged[c].dtype == "bool" or 
                 (merged[c].dtype == "object" and merged[c].isin([True, False, "True", "False"]).any())]
    
    if bool_cols:
        print(f"  Converting {len(bool_cols)} boolean columns to int")
        for col in bool_cols:
            merged[col] = merged[col].replace({True: 1, False: 0, "True": 1, "False": 0}).astype(int)
    
    # ==========================================================
    # Step 4: Extract Feature Columns
    # ==========================================================
    tag_cols = [col for col in merged.columns if col.startswith("tag_")]
    cuisine_cols = [col for col in merged.columns if col.startswith("cuisine_")]
    wants_cols = [col for col in merged.columns if col.startswith("wants_")]
    
    print(f"\n🏷️  Found features:")
    print(f"  • POI tag features (tag_*): {len(tag_cols)}")
    print(f"  • POI cuisine features (cuisine_*): {len(cuisine_cols)}")
    print(f"  • User preference features (wants_*): {len(wants_cols)}")
    
    if len(tag_cols) == 0:
        print("\n⚠️  WARNING: No tag_* columns found!")
        print("   Check if generate_realistic_behavior.py properly copied POI features")
    
    if len(wants_cols) == 0:
        print("\n⚠️  WARNING: No wants_* columns found!")
        print("   Check if users have swipe preference features")
    
    # ==========================================================
    # Step 5: Check if User Features Already Merged
    # ==========================================================
    print("\n🔗 Checking user data merge...")
    
    # Check if feedback already has user features
    has_user_features = "age" in merged.columns or "persona" in merged.columns
    
    if has_user_features:
        print("  ✓ User features already in dataset")
    else:
        print("  → Merging user data...")
        # Get all user columns (excluding duplicates)
        user_cols_to_merge = [c for c in users.columns 
                              if c not in merged.columns or c == "user_id"]
        
        merged = merged.merge(users[user_cols_to_merge], on="user_id", how="left")
        
        # Check for missing users
        missing_users = merged["age"].isna().sum() if "age" in merged.columns else 0
        if missing_users > 0:
            print(f"  ⚠️  Warning: {missing_users} rows missing user data. Dropping...")
            merged = merged.dropna(subset=["age"])
        
        print(f"  ✓ After user merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 6: Rename Columns for DeepFM Compatibility
    # ==========================================================
    print("\n🔄 Standardizing column names...")
    
    # Rename persona to preference (DeepFM expects this)
    if "persona" in merged.columns:
        merged = merged.rename(columns={"persona": "preference"})
        print("  ✓ Renamed 'persona' → 'preference'")
    
    # Ensure consistent POI identifier
    if "poi_id" in merged.columns and "osm_id" not in merged.columns:
        merged = merged.rename(columns={"poi_id": "osm_id"})
        print("  ✓ Renamed 'poi_id' → 'osm_id'")
    elif "osm_id" in merged.columns and "poi_id" not in merged.columns:
        merged["poi_id"] = merged["osm_id"]
        print("  ✓ Added 'poi_id' from 'osm_id'")
    
    # Rename POI name if needed
    if "poi_name" not in merged.columns and "name" in merged.columns:
        merged["poi_name"] = merged["name"]
        print("  ✓ Added 'poi_name' from 'name'")
    
    # Rename POI category if needed
    if "poi_category" not in merged.columns and "category" in merged.columns:
        merged["poi_category"] = merged["category"]
        print("  ✓ Added 'poi_category' from 'category'")
    
    # Rename POI city if needed  
    if "poi_city" not in merged.columns and "city" in merged.columns:
        merged["poi_city"] = merged["city"]
        print("  ✓ Added 'poi_city' from 'city'")
    
    # ==========================================================
    # Step 7: Tag Matching Features (Advanced Feature Engineering)
    # ==========================================================
    print("\n🎯 Computing tag matching features...")
    
    # Check if we have required columns for tag matching
    required = ["swiped_tags", "negative_tags"]
    missing = [c for c in required if c not in merged.columns]
    
    if missing:
        print(f"  ⚠️  Missing columns for tag matching: {missing}")
        print("  → Creating semantic match features from wants_* vs tag_*")
        
        # Semantic mapping: specific venue types → high-level categories
        SEMANTIC_MAP = {
            # Food & Dining
            "cafe": ["food", "social", "casual_dining", "quick_service"],
            "restaurant": ["food", "dining", "social"],
            "bakery": ["food", "quick_service"],
            "takeaway": ["food", "quick_service", "fast_food"],
            "bar": ["nightlife", "social", "entertainment"],
            "pub": ["nightlife", "social", "food"],
            "fast_food": ["food", "quick_service"],
            
            # Cultural & Historic
            "museum": ["museum", "cultural", "historic", "indoor", "art"],
            "art_gallery": ["gallery", "art", "cultural", "indoor"],
            "theater": ["theatre", "entertainment", "cultural", "indoor"],
            "cinema": ["cinema", "entertainment", "indoor"],
            "library": ["library", "cultural", "indoor"],
            
            # Recreation & Nature
            "park": ["park", "outdoor", "nature", "recreation"],
            "garden": ["nature", "outdoor", "recreation"],
            "sports_centre": ["sports_centre", "sports", "recreation", "indoor"],
            "stadium": ["stadium", "sports", "entertainment"],
            
            # Accommodation
            "hotel": ["hotel", "accommodation", "lodging"],
            "apartment": ["apartment", "accommodation"],
            
            # Religious & Historic
            "church": ["church", "historic", "cultural", "indoor"],
            "mosque": ["historic", "cultural", "indoor"],
            
            # Shopping
            "book_store": ["cultural", "indoor", "shopping"],
            "jewelry_store": ["shopping", "indoor"],
            "clothing_store": ["shopping", "indoor"],
            "department_store": ["shopping", "indoor"],
            
            # Entertainment
            "amusement_arcade": ["entertainment", "indoor", "recreation"],
            "aquarium": ["attraction", "entertainment", "indoor"],
            "movie_theater": ["cinema", "entertainment", "indoor"],
            "nightclub": ["nightclub", "nightlife", "entertainment", "social"],
        }
        
        # Cuisine keywords for quick lookup
        CUISINE_KEYWORDS = ["italian", "chinese", "indian", "japanese", "mexican", "french", 
                           "pizza", "burger", "asian", "thai", "greek", "spanish", "turkish",
                           "vietnamese", "korean", "american", "british", "mediterranean",
                           "vegan", "vegetarian", "seafood", "steakhouse", "sushi"]
        
        # High-level category keywords
        CATEGORY_KEYWORDS = ["outdoor", "indoor", "cultural", "historic", "social", "entertainment",
                            "recreation", "nature", "food", "dining", "nightlife", "shopping",
                            "accommodation", "lodging", "attraction", "sports"]
        
        # Vectorized matching with semantic mapping
        match_counts = []
        match_ratios = []
        weighted_scores = []
        
        for _, row in merged.iterrows():
            matches = 0
            total_wants = 0
            
            for wants_col in wants_cols:
                if row.get(wants_col, 0) == 1:
                    total_wants += 1
                    tag_name = wants_col.replace("wants_", "")
                    has_match = False
                    
                    # 1. Direct tag match (wants_museum → tag_museum)
                    tag_col = f"tag_{tag_name}"
                    if tag_col in tag_cols and row.get(tag_col, 0) == 1:
                        has_match = True
                    
                    # 2. Cuisine match (wants_italian → cuisine_italian)
                    elif tag_name in CUISINE_KEYWORDS:
                        cuisine_col = f"cuisine_{tag_name}"
                        if cuisine_col in cuisine_cols and row.get(cuisine_col, 0) == 1:
                            has_match = True
                    
                    # 3. Semantic mapping (wants_cafe → tag_food, tag_social)
                    elif tag_name in SEMANTIC_MAP:
                        for category in SEMANTIC_MAP[tag_name]:
                            category_col = f"tag_{category}"
                            if category_col in tag_cols and row.get(category_col, 0) == 1:
                                has_match = True
                                break
                    
                    # 4. Category groups (wants_outdoor → tag_outdoor)
                    elif tag_name in CATEGORY_KEYWORDS:
                        category_col = f"tag_{tag_name}"
                        if category_col in tag_cols and row.get(category_col, 0) == 1:
                            has_match = True
                    
                    if has_match:
                        matches += 1
            
            # Calculate metrics
            total_wants = max(total_wants, 1)  # Avoid division by zero
            match_ratio = matches / total_wants
            
            match_counts.append(matches)
            match_ratios.append(match_ratio)
            weighted_scores.append(matches * match_ratio)  # Weight by both count and ratio
        
        merged["tag_overlap_count"] = match_counts
        merged["tag_match_ratio"] = match_ratios
        merged["has_negative_tag"] = 0  # Unknown without negative_tags
        merged["weighted_match_score"] = weighted_scores
        merged["preference_alignment"] = match_ratios
        merged["category_group_match"] = match_counts  # Use match count as proxy
        merged["is_preferred_category_group"] = (pd.Series(match_ratios) > 0.5).astype(int).values
        
        print("  ✓ Created semantic tag matching features")
        print(f"     Average match ratio: {pd.Series(match_ratios).mean():.3f}")
        print(f"     Non-zero matches: {sum(1 for c in match_counts if c > 0)} / {len(match_counts)}")
    else:
        merged = add_tag_matching_features_batch(merged)
        print("  ✓ Created advanced tag matching features")
    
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
    # Step 9: Select Final Features for DeepFM
    # ==========================================================
    print("\n📋 Selecting final features...")
    
    # Core features for DeepFM
    core_features = [
        # Identifiers
        "user_id", "poi_id", "osm_id",
        
        # User features
        "age", "home_city", "preference", "price_sensitivity", "explore_radius_km",
        
        # POI features  
        "poi_name", "poi_category", "poi_city",
        
        # POI quality metrics (from deepfm_training_dataset)
        "poi_popularity_score", "poi_distance_to_center", "poi_density",
        "poi_osm_completeness", "poi_is_destination", "poi_destination_quality",
        "poi_has_wikipedia", "poi_wikipedia_pageviews_log",
        
        # Interaction features
        "distance_from_home_km", "dwell_time_seconds", "clicked",
        
        # Temporal features
        "season", "is_weekend", "time_of_day", "hour",
        
        # Context features
        "temperature", "weather_condition", "event_count", "event_rank",
        
        # Metadata
        "interaction_type", "review_count", "timestamp",
        
        # Tag matching features (engineered)
        "tag_overlap_count", "tag_match_ratio", "has_negative_tag",
        "weighted_match_score", "preference_alignment",
        "category_group_match", "is_preferred_category_group",
        
        # Targets
        "feedback_rating", "booked",
    ]
    
    # Add all wants_*, tag_*, and cuisine_* features (for cross-feature learning)
    binary_features = wants_cols + tag_cols + cuisine_cols
    
    # Combine all features
    all_features = core_features + binary_features
    
    # Keep only columns that exist
    available_features = [col for col in all_features if col in merged.columns]
    
    # Remove raw columns used only for computation
    raw_cols = ["swiped_tags", "negative_tags", "preference_strength", "types_list", "name"]
    final_features = [col for col in available_features if col not in raw_cols]
    
    final = merged[final_features].copy()
    
    print(f"  ✓ Selected {len(final.columns)} features:")
    print(f"    • Core features: {len([c for c in core_features if c in final.columns])}")
    print(f"    • wants_* features: {len([c for c in wants_cols if c in final.columns])}")
    print(f"    • tag_* features: {len([c for c in tag_cols if c in final.columns])}")
    print(f"    • cuisine_* features: {len([c for c in cuisine_cols if c in final.columns])}")
    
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
        cols_with_nans = nan_counts[nan_counts > 0]
        print(f"  ⚠️  Warning: {nan_counts.sum()} NaN values in {len(cols_with_nans)} columns:")
        for col, count in cols_with_nans.head(10).items():
            print(f"      {col}: {count}")
    else:
        print("  ✓ No NaN values")
    
    # Check target distribution
    if "feedback_rating" in final.columns:
        print(f"\n  📊 Rating distribution:")
        rating_dist = final["feedback_rating"].value_counts().sort_index()
        for rating, count in rating_dist.items():
            pct = count / len(final) * 100
            bar = "█" * int(pct / 2)
            print(f"    {rating}★: {count:6d} ({pct:5.1f}%) {bar}")
    
    # Check feature overlap
    if "tag_match_ratio" in final.columns:
        print(f"\n  🎯 Tag Matching Statistics:")
        print(f"    • Avg match ratio: {final['tag_match_ratio'].mean():.1%}")
        print(f"    • Avg overlap: {final['tag_overlap_count'].mean():.2f} tags")
        if "has_negative_tag" in final.columns:
            print(f"    • With negative tags: {final['has_negative_tag'].mean():.1%}")
    
    # ==========================================================
    # Step 12: Save Final Dataset
    # ==========================================================
    out_path = PROCESSED_DIR / "user_feedback_place.csv"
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
    if "poi_id" in final.columns:
        print(f"  • Unique POIs: {final['poi_id'].nunique()}")
    if "poi_city" in final.columns:
        print(f"  • Cities: {final['poi_city'].nunique()}")
    
    print(f"\n  ⭐ Avg rating: {final['feedback_rating'].mean():.2f} ± {final['feedback_rating'].std():.2f}")
    
    if "booked" in final.columns:
        print(f"  📅 Booking rate: {final['booked'].mean():.1%}")
    
    if "distance_from_home_km" in final.columns:
        print(f"  🗺️  Avg distance: {final['distance_from_home_km'].mean():.1f} km")
    
    # User distribution
    if "preference" in final.columns:
        print(f"\n  👥 User Personas:")
        persona_dist = final.groupby("preference")["user_id"].nunique().sort_values(ascending=False)
        for persona, count in persona_dist.items():
            interactions = len(final[final["preference"] == persona])
            print(f"    {persona}: {count} users ({interactions} interactions)")
    
    # Interaction types
    if "interaction_type" in final.columns:
        print(f"\n  🎯 Interaction Types:")
        type_dist = final["interaction_type"].value_counts()
        for itype, count in type_dist.items():
            print(f"    {itype}: {count:,} ({count/len(final)*100:.1f}%)")
    
    # Feature summary
    print(f"\n  🏷️  Feature Summary:")
    print(f"    • User wants_* features: {len([c for c in final.columns if c.startswith('wants_')])}")
    print(f"    • POI tag_* features: {len([c for c in final.columns if c.startswith('tag_')])}")
    print(f"    • POI cuisine_* features: {len([c for c in final.columns if c.startswith('cuisine_')])}")
    print(f"    • Engineered match features: 7")
    
    print("\n" + "=" * 60)
    print("✨ READY FOR DEEPFM TRAINING!")
    print("=" * 60)
    print("\n📝 Next steps:")
    print("  1. cd ../../model")
    print("  2. python deepfm_train.py")
    print("  3. python deepfm_evaluate.py")
    
    return final


if __name__ == "__main__":
    final_data = merge_enhanced_data()
