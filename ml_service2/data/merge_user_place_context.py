"""
SmartTravel - Enhanced DeepFM Training Data Merger 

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
    """
    print("=" * 60)
    print("SMART TRAVEL - DEEPFM TRAINING DATA MERGER")
    print("=" * 60)
    
    # ==========================================================
    # Step 1: Load Datasets
    # ==========================================================
    
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    feedback = pd.read_csv(PROCESSED_DIR / "feedback.csv")
    
    
    # ==========================================================
    # ==========================================================
    
    
    if bool_cols:
        print(f"  Converting {len(bool_cols)} boolean columns to int")
        for col in bool_cols:
    
    # ==========================================================
    # ==========================================================
    
    
    if len(tag_cols) == 0:
    
    if len(wants_cols) == 0:
    
    # ==========================================================
    # ==========================================================
    
    
    user_cols_to_merge = [c for c in users.columns 
                          if c not in merged.columns or c == "user_id"]
    
    merged = merged.merge(users[user_cols_to_merge], on="user_id", how="left")
    
    # Check for missing users
    if missing_users > 0:
        merged = merged.dropna(subset=["age"])
    
    
    # ==========================================================
    # ==========================================================
    if "persona" in merged.columns:
        merged = merged.rename(columns={"persona": "preference"})
    
    # ==========================================================
    # ==========================================================
    print("\n🎯 Computing tag matching features...")
    
    
    
    # ==========================================================
    # Step 8: Feature Engineering
    # ==========================================================
    
    # Temporal features
    if "timestamp" in merged.columns:
        merged["timestamp"] = pd.to_datetime(merged["timestamp"], errors="coerce")
        if "hour" not in merged.columns:
            merged["hour"] = merged["timestamp"].dt.hour
        if "day_of_week" not in merged.columns:
            merged["day_of_week"] = merged["timestamp"].dt.dayofweek
        if "month" not in merged.columns:
            merged["month"] = merged["timestamp"].dt.month
    
    # Distance buckets (for categorical features)
    if "distance_from_home_km" in merged.columns:
        merged["distance_bucket"] = pd.cut(
            merged["distance_from_home_km"],
            bins=[0, 10, 30, 60, 100, 200, 1000],
            labels=["very_close", "close", "medium", "far", "very_far", "extreme"]
        ).astype(str)
    
    # Price-Age interaction
    if "price_level" in merged.columns and "age" in merged.columns:
        merged["price_age_interaction"] = merged["price_level"] * (merged["age"] / 100)
    
    # ==========================================================
    # ==========================================================
    
    # Core features for DeepFM
    core_features = [
        # User features
        
        
        # Interaction features
        "distance_from_home_km", "dwell_time_seconds", "clicked",
        
        # Temporal features
        "season", "is_weekend", "time_of_day", "hour",
        
        # Context features
        "temperature", "weather_condition", "event_count", "event_rank",
        
        # Metadata
        
        "tag_overlap_count", "tag_match_ratio", "has_negative_tag",
        "weighted_match_score", "preference_alignment",
        "category_group_match", "is_preferred_category_group",
        
        # Targets
        "feedback_rating", "booked",
    ]
    
    
    # Combine all features
    all_features = core_features + binary_features
    
    # Keep only columns that exist
    available_features = [col for col in all_features if col in merged.columns]
    
    # Remove raw columns used only for computation
    final_features = [col for col in available_features if col not in raw_cols]
    
    final = merged[final_features].copy()
    
    
    # ==========================================================
    # Step 10: Handle Missing Values
    # ==========================================================
    
    # Fill binary features with 0
    binary_cols_in_df = [col for col in final.columns 
                         if col.startswith("wants_") or col.startswith("is_") 
                         or col in ["clicked", "is_weekend", "booked", "has_negative_tag"]]
    
    for col in binary_cols_in_df:
        final[col] = final[col].fillna(0).astype(int)
    
    
    # Fill numeric features with median
    numeric_cols = final.select_dtypes(include=[np.number]).columns
    numeric_to_fill = [col for col in numeric_cols 
                      if col not in binary_cols_in_df 
                      and col not in ["feedback_rating", "booked"]]
    
    for col in numeric_to_fill:
        median_val = final[col].median()
        final[col] = final[col].fillna(median_val if not pd.isna(median_val) else 0)
    
    
    # Fill categorical features with "unknown"
    categorical_cols = final.select_dtypes(include=["object", "category"]).columns
    for col in categorical_cols:
        final[col] = final[col].fillna("unknown")
    
    
    # ==========================================================
    # Step 11: Data Quality Checks
    # ==========================================================
    
    # Check for remaining NaNs
    nan_counts = final.isna().sum()
    if nan_counts.sum() > 0:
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
    final.to_csv(out_path, index=False)
    
    print("\n" + "=" * 60)
    print("=" * 60)
    
    
    
    
    if "preference" in final.columns:
        for persona, count in persona_dist.items():
    
    # Interaction types
    if "interaction_type" in final.columns:
        print(f"\n  Interaction Types:")
        type_dist = final["interaction_type"].value_counts()
        for itype, count in type_dist.items():
    
    
    return final


if __name__ == "__main__":
    final_data = merge_enhanced_data()