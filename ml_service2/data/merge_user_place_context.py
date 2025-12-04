"""
SmartTravel - Enhanced DeepFM Training Data Merger
---------------------------------------------------

Merges multiple datasets to create comprehensive training data for DeepFM:
  - Users (with swipe preferences and wants_* features)
  - Places (with multi-label semantic tags and tag_* features)
  - Feedback (realistic trip-based interactions)

Output Files:
    user_feedback_place.csv: Merged dataset with tag matching features
    
This module handles:
    - Dataset merging with semantic tag matching
    - Feature engineering (temporal, distance, tag matching)
    - Data quality validation and missing value imputation
    - Consistent column naming across datasets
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

def merge_enhanced_data():
    """
    Merge all datasets with multi-label features and tag matching.
    
    This function performs the complete data merging pipeline:
        1. Load users, feedback, and places datasets
        2. Merge feedback with places (if needed) using POI identifiers
        3. Merge with user data to add preferences
        4. Standardize column names for consistency
        5. Compute semantic tag matching features
        6. Engineer additional features (temporal, distance)
        7. Clean and validate final dataset
    
    Input Files:
        users.csv: User data with user_id and wants_* preference features
        feedback.csv: Interaction data (user_id, poi_id, ratings, engagement)
        deepfm_training_dataset.csv: POI data with osm_id, tag_*, cuisine_* features
        
    Returns:
        pd.DataFrame: Merged and feature-engineered dataset ready for training
    """
    print("=" * 60)
    print("SMART TRAVEL - DEEPFM TRAINING DATA MERGER")
    print("=" * 60)
    
    # ==========================================================
    # Step 1: Load Datasets
    # ==========================================================
    print("\nLoading datasets...")
    
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    feedback = pd.read_csv(PROCESSED_DIR / "feedback.csv")
    places = pd.read_csv(PROCESSED_DIR / "deepfm_training_dataset.csv")
    
    print(f"  Users: {len(users)} rows")
    print(f"  Feedback: {len(feedback)} interactions")
    print(f"  Places: {len(places)} POIs")
    
    # ==========================================================
    # Step 2: Check for Column Alignment
    # ==========================================================
    print("\nChecking dataset structure...")
    
    # Check if feedback already has POI features (generated behavior script includes them)
    has_poi_features_in_feedback = "tag_cafe" in feedback.columns or "tag_museum" in feedback.columns
    
    if has_poi_features_in_feedback:
        print("  Feedback already contains POI tag features")
        print("  Using feedback as primary dataset (no place merge needed)")
        merged = feedback.copy()
    else:
        print("  Need to merge feedback with places")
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
            print(f"  [WARNING] {orphaned} feedback entries missing places. Dropping...")
            merged = merged.dropna(subset=["name"])
        
        print(f"  After place merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 3: Data Type Corrections
    # ==========================================================
    print("\nFixing data types...")
    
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
    
    print(f"\nFound features:")
    print(f"  POI tag features (tag_*): {len(tag_cols)}")
    print(f"  POI cuisine features (cuisine_*): {len(cuisine_cols)}")
    print(f"  User preference features (wants_*): {len(wants_cols)}")
    
    if len(tag_cols) == 0:
        print("\n⚠️  WARNING: No tag_* columns found!")
        print("   Check if generate_realistic_behavior.py properly copied POI features")
    
    if len(wants_cols) == 0:
        print("\n⚠️  WARNING: No wants_* columns found!")
        print("   Check if users have swipe preference features")
    
    # ==========================================================
    # Step 5: Check if User Features Already Merged
    # ==========================================================
    print("\nChecking user data merge...")
    
    # Check if feedback already has user features
    has_user_features = "age" in merged.columns or "persona" in merged.columns
    
    if has_user_features:
        print("  User features already in dataset")
    else:
        print("  Merging user data...")
        # Get all user columns (excluding duplicates)
        user_cols_to_merge = [c for c in users.columns 
                              if c not in merged.columns or c == "user_id"]
        
        merged = merged.merge(users[user_cols_to_merge], on="user_id", how="left")
        
        # Check for missing users
        missing_users = merged["age"].isna().sum() if "age" in merged.columns else 0
        if missing_users > 0:
            print(f"  [WARNING] {missing_users} rows missing user data. Dropping...")
            merged = merged.dropna(subset=["age"])
        
        print(f"  After user merge: {len(merged)} rows")
    
    # ==========================================================
    # Step 6: Rename Columns for DeepFM Compatibility
    # ==========================================================
    print("\nStandardizing column names...")
    
    # Rename persona to preference (DeepFM expects this)
    if "persona" in merged.columns:
        merged = merged.rename(columns={"persona": "preference"})
        print("  Renamed 'persona' -> 'preference'")
    
    # Ensure consistent POI identifier
    if "poi_id" in merged.columns and "osm_id" not in merged.columns:
        merged = merged.rename(columns={"poi_id": "osm_id"})
        print("  Renamed 'poi_id' -> 'osm_id'")
    elif "osm_id" in merged.columns and "poi_id" not in merged.columns:
        merged["poi_id"] = merged["osm_id"]
        print("  Added 'poi_id' from 'osm_id'")
    
    # Rename POI name if needed
    if "poi_name" not in merged.columns and "name" in merged.columns:
        merged["poi_name"] = merged["name"]
        print("  Added 'poi_name' from 'name'")
    
    # Rename POI category if needed
    if "poi_category" not in merged.columns and "category" in merged.columns:
        merged["poi_category"] = merged["category"]
        print("  Added 'poi_category' from 'category'")
    
    # Rename POI city if needed  
    if "poi_city" not in merged.columns and "city" in merged.columns:
        merged["poi_city"] = merged["city"]
        print("  Added 'poi_city' from 'city'")
    
    # ==========================================================
    # Step 7: Tag Matching Features (Advanced Feature Engineering)
    # ==========================================================
    print("\n🎯 Computing tag matching features...")
    
    # Always use inline tag matching computation (no external module import needed)
    print("  → Creating semantic match features from wants_* vs tag_*")
    
    # Semantic mapping: specific venue types → high-level categories
    SEMANTIC_MAP = {
        # -------------------------------------------------------
        # Cafe / Chill
        # -------------------------------------------------------
        "cafe": ["cafe", "bakery", "casual_dining", "sweet"],
        "bakery": ["bakery", "cafe", "sweet"],
        "library": ["library", "books"],
        "books": ["library", "books"],
        "casual_dining": ["casual_dining", "cafe", "restaurant"],
        "sweet": ["sweet", "bakery", "cafe"],
        
        # -------------------------------------------------------
        # Dining / Nightlife / Food
        # -------------------------------------------------------
        "restaurant": ["restaurant", "food", "dining", "cafe"],
        "bar": ["bar", "nightlife", "social"],
        "nightlife": ["nightclub", "bar", "pub", "social"],
        "social": ["social", "bar", "cafe", "nightclub"],
        "food": ["restaurant", "cafe", "bakery"],
        "dining": ["restaurant", "casual_dining"],
        "pub": ["pub", "bar", "nightlife"],
        "quick_service": ["quick_service", "fast_food", "takeaway"],
        "fast_food": ["fast_food", "quick_service"],
        "takeaway": ["takeaway", "fast_food", "quick_service"],
        
        # -------------------------------------------------------
        # Art / Culture / History
        # -------------------------------------------------------
        "museum": ["museum", "art", "cultural", "historic"],
        "art": ["art", "gallery", "museum"],
        "church": ["church", "historic", "cultural", "place_of_worship"],
        "historic": ["historic", "cultural"],
        "cultural": ["cultural", "museum", "art"],
        "gallery": ["gallery", "art"],
        "place_of_worship": ["church", "place_of_worship"],
        
        # Landmarks / Heritage structures (group together)
        "monument": ["historic", "cultural", "monument"],
        "memorial": ["historic", "memorial", "monument"],
        "archaeological_site": ["archaeological_site", "historic"],
        "stately_home": ["historic", "stately_home"],
        "ruins": ["ruins", "historic"],
        "manor": ["manor", "historic"],
        "townhall": ["townhall", "historic"],
        "courthouse": ["courthouse", "historic"],
        "windmill": ["windmill", "historic"],
        "dovecote": ["dovecote", "historic"],
        "folly": ["folly", "historic"],
        "locomotive": ["locomotive", "historic"],
        "ship": ["ship", "historic"],
        "aircraft": ["aircraft", "historic"],
        "tomb": ["tomb", "historic"],
        "optical_telegraph": ["optical_telegraph", "historic"],
        "technical_monument": ["technical_monument", "historic"],
        
        # -------------------------------------------------------
        # Entertainment
        # -------------------------------------------------------
        "entertainment": ["cinema", "theatre", "nightclub", "amusement_arcade"],
        "cinema": ["cinema", "theatre"],
        "theatre": ["theatre", "cinema"],
        "nightclub": ["nightclub", "nightlife"],
        "amusement_arcade": ["amusement_arcade", "casino"],
        "aquarium": ["aquarium", "attraction"],
        "casino": ["casino", "nightlife"],
        "theme_park": ["theme_park", "family"],
        
        # -------------------------------------------------------
        # Nature / Outdoors
        # -------------------------------------------------------
        "park": ["park", "outdoor", "nature"],
        "outdoor": ["outdoor", "park", "viewpoint", "scenic"],
        "nature": ["nature", "park", "garden"],
        "recreation": ["recreation", "park"],
        "family": ["family", "park", "theme_park"],
        "garden": ["garden", "nature"],
        "scenic": ["scenic", "viewpoint"],
        "viewpoint": ["viewpoint", "scenic"],
        
        # -------------------------------------------------------
        # Shopping
        # -------------------------------------------------------
        "shopping": ["shopping", "market", "mall"],
        "market": ["market", "shopping"],
        "mall": ["mall", "shopping"],
        "marketplace": ["marketplace", "market", "shopping"],
        
        # -------------------------------------------------------
        # Accommodation
        # -------------------------------------------------------
        "hotel": ["hotel", "accommodation"],
        "accommodation": ["accommodation", "hotel", "guest_house"],
        "wellness": ["wellness", "accommodation"],
        "guest_house": ["guest_house", "accommodation"],
        "apartment": ["apartment", "accommodation"],
        "room": ["room", "accommodation"],
        "house": ["house", "guest_house"],
        
        # -------------------------------------------------------
        # Attractions
        # -------------------------------------------------------
        "attraction": ["attraction", "tourist_attraction", "point_of_interest"],
        "tourist_attraction": ["tourist_attraction", "attraction"],
        "point_of_interest": ["point_of_interest", "attraction"],
        "zoo": ["zoo", "attraction"],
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
    
    print("  Created semantic tag matching features")
    print(f"    Average match ratio: {pd.Series(match_ratios).mean():.3f}")
    print(f"    Non-zero matches: {sum(1 for c in match_counts if c > 0)} / {len(match_counts)}")
    
    # ==========================================================
    # Step 8: Feature Engineering
    # ==========================================================
    print("\nEngineering additional features...")
    
    # Temporal features
    if "timestamp" in merged.columns:
        merged["timestamp"] = pd.to_datetime(merged["timestamp"], errors="coerce")
        if "hour" not in merged.columns:
            merged["hour"] = merged["timestamp"].dt.hour
        if "day_of_week" not in merged.columns:
            merged["day_of_week"] = merged["timestamp"].dt.dayofweek
        if "month" not in merged.columns:
            merged["month"] = merged["timestamp"].dt.month
        print("  Added temporal features")
    
    # Distance buckets (for categorical features)
    if "distance_from_home_km" in merged.columns:
        merged["distance_bucket"] = pd.cut(
            merged["distance_from_home_km"],
            bins=[0, 10, 30, 60, 100, 200, 1000],
            labels=["very_close", "close", "medium", "far", "very_far", "extreme"]
        ).astype(str)
        print("  Added distance buckets")
    
    # Price-Age interaction
    if "price_level" in merged.columns and "age" in merged.columns:
        merged["price_age_interaction"] = merged["price_level"] * (merged["age"] / 100)
        print("  Added price-age interaction")
    
    # ==========================================================
    # Step 9: Select Final Features for DeepFM
    # ==========================================================
    print("\nSelecting final features...")
    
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
    
    print(f"  Selected {len(final.columns)} features:")
    print(f"    Core features: {len([c for c in core_features if c in final.columns])}")
    print(f"    wants_* features: {len([c for c in wants_cols if c in final.columns])}")
    print(f"    tag_* features: {len([c for c in tag_cols if c in final.columns])}")
    print(f"    cuisine_* features: {len([c for c in cuisine_cols if c in final.columns])}")
    
    # ==========================================================
    # Step 10: Handle Missing Values
    # ==========================================================
    print("\nCleaning missing values...")
    
    # Fill binary features with 0
    binary_cols_in_df = [col for col in final.columns 
                         if col.startswith("wants_") or col.startswith("is_") 
                         or col in ["clicked", "is_weekend", "booked", "has_negative_tag"]]
    
    for col in binary_cols_in_df:
        final[col] = final[col].fillna(0).astype(int)
    
    print(f"  Filled {len(binary_cols_in_df)} binary features with 0")
    
    # Fill numeric features with median
    numeric_cols = final.select_dtypes(include=[np.number]).columns
    numeric_to_fill = [col for col in numeric_cols 
                      if col not in binary_cols_in_df 
                      and col not in ["feedback_rating", "booked"]]
    
    for col in numeric_to_fill:
        median_val = final[col].median()
        final[col] = final[col].fillna(median_val if not pd.isna(median_val) else 0)
    
    print(f"  Filled {len(numeric_to_fill)} numeric features with median")
    
    # Fill categorical features with "unknown"
    categorical_cols = final.select_dtypes(include=["object", "category"]).columns
    for col in categorical_cols:
        final[col] = final[col].fillna("unknown")
    
    print(f"  Filled {len(categorical_cols)} categorical features with 'unknown'")
    
    # ==========================================================
    # Step 11: Data Quality Checks
    # ==========================================================
    print("\nData quality checks...")
    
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
        print(f"\n  Rating distribution:")
        rating_dist = final["feedback_rating"].value_counts().sort_index()
        for rating, count in rating_dist.items():
            pct = count / len(final) * 100
            bar = "█" * int(pct / 2)
            print(f"    {rating}★: {count:6d} ({pct:5.1f}%) {bar}")
    
    # Check feature overlap
    if "tag_match_ratio" in final.columns:
        print(f"\n  Tag Matching Statistics:")
        print(f"    Avg match ratio: {final['tag_match_ratio'].mean():.1%}")
        print(f"    Avg overlap: {final['tag_overlap_count'].mean():.2f} tags")
        if 'has_negative_tag' in final.columns:
            print(f"    With negative tags: {final['has_negative_tag'].mean():.1%}")
    
    # ==========================================================
    # Step 12: Save Final Dataset
    # ==========================================================
    out_path = PROCESSED_DIR / "user_feedback_place.csv"
    final.to_csv(out_path, index=False)
    
    print("\n" + "=" * 60)
    print("TRAINING DATA PREPARATION COMPLETE")
    print("=" * 60)
    print(f"\nSaved to: {out_path}")
    print(f"\nFinal Dataset Statistics:")
    print(f"  Total rows: {len(final):,}")
    print(f"  Total features: {len(final.columns)}")
    print(f"  Memory: {final.memory_usage(deep=True).sum() / 1024**2:.1f} MB")
    print(f"\n  Unique users: {final['user_id'].nunique()}")
    if "poi_id" in final.columns:
        print(f"  Unique POIs: {final['poi_id'].nunique()}")
    if 'poi_city' in final.columns:
        print(f"  Cities: {final['poi_city'].nunique()}")
    
    print(f"\n  Avg rating: {final['feedback_rating'].mean():.2f} +/- {final['feedback_rating'].std():.2f}")
    
    if 'booked' in final.columns:
        print(f"  Booking rate: {final['booked'].mean():.1%}")
    
    if 'distance_from_home_km' in final.columns:
        print(f"  Avg distance: {final['distance_from_home_km'].mean():.1f} km")
    
    # User distribution
    if "preference" in final.columns:
        print(f"\n  User Personas:")
        persona_dist = final.groupby("preference")["user_id"].nunique().sort_values(ascending=False)
        for persona, count in persona_dist.items():
            interactions = len(final[final["preference"] == persona])
            print(f"    {persona}: {count} users ({interactions} interactions)")
    
    # Interaction types
    if "interaction_type" in final.columns:
        print(f"\n  Interaction Types:")
        type_dist = final["interaction_type"].value_counts()
        for itype, count in type_dist.items():
            print(f"    {itype}: {count:,} ({count/len(final)*100:.1f}%)")
    
    # Feature summary
    print(f"\n  Feature Summary:")
    print(f"    User wants_* features: {len([c for c in final.columns if c.startswith('wants_')])}")
    print(f"    POI tag_* features: {len([c for c in final.columns if c.startswith('tag_')])}")
    print(f"    POI cuisine_* features: {len([c for c in final.columns if c.startswith('cuisine_')])}")
    print(f"    Engineered match features: 7")
    
    return final


if __name__ == "__main__":
    final_data = merge_enhanced_data()
