# data/merge_enhanced_deepfm.py
"""
SmartTravel - Enhanced DeepFM Training Data Merger
--------------------------------------------------
Merges:
  • Users (with personas)
  • Places (20k UK POIs)
  • Feedback (realistic trip-based interactions)
  • Context (weather, events - optional)

Output: deepfm_training.csv with rich behavioral features
"""

import pandas as pd
import numpy as np
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"

def merge_enhanced_data():
    """
    Merge all datasets with rich feature engineering.
    """
    print("📂 Loading datasets...")
    
    # Load core datasets
    users = pd.read_csv(PROCESSED_DIR / "users.csv")
    feedback = pd.read_csv(PROCESSED_DIR / "feedback.csv")
    places = pd.read_csv(PROCESSED_DIR / "places_combined.csv")
    
    print(f"  ✓ Users: {len(users)}")
    print(f"  ✓ Feedback: {len(feedback)}")
    print(f"  ✓ Places: {len(places)}")
    
    # Optional: load runtime context (weather, events)
    context_path = PROCESSED_DIR / "runtime_context.csv"
    context = pd.read_csv(context_path) if context_path.exists() else None
    if context is not None:
        print(f"  ✓ Context: {len(context)}")
    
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
    
    # ==========================================================
    # Step 2: Merge with users
    # ==========================================================
    print("🔗 Merging with users...")
    merged = merged.merge(users, on="user_id", how="left")
    
    # ==========================================================
    # Step 3: Feature Engineering
    # ==========================================================
    print("⚙️ Engineering features...")
    
    # --- Temporal Features ---
    if "timestamp" in merged.columns:
        merged["timestamp"] = pd.to_datetime(merged["timestamp"])
        merged["hour"] = merged["timestamp"].dt.hour
        merged["day_of_week"] = merged["timestamp"].dt.dayofweek
        merged["month"] = merged["timestamp"].dt.month
    
    # --- Distance Buckets (for DeepFM categorical embeddings) ---
    if "distance_from_home_km" in merged.columns:
        merged["distance_bucket"] = pd.cut(
            merged["distance_from_home_km"],
            bins=[0, 10, 30, 60, 100, 200, 1000],
            labels=["very_close", "close", "medium", "far", "very_far", "extreme"]
        )
    
    # --- Price-Age Interaction ---
    merged["price_age_interaction"] = merged["price_level"] * (merged["age"] / 100)
    
    # --- Category Preference Match (binary) ---
    if "persona" in merged.columns:
        # This would require loading persona preferences, simplified here
        merged["category_match"] = merged.apply(
            lambda row: 1 if pd.notna(row.get("category")) else 0,
            axis=1
        )
    
    # --- Booking Success Rate (label for ranking) ---
    merged["target"] = merged["booked"].astype(int) if "booked" in merged.columns else 0
    
    # ==========================================================
    # Step 4: Add Context (if available)
    # ==========================================================
    if context is not None and "city" in context.columns:
        print("🌦️ Merging runtime context...")
        # Match on city (simplified - in production, match on city + date)
        merged = merged.merge(
            context[["city", "temperature", "condition"]],
            on="city",
            how="left"
        )
    
    # ==========================================================
    # Step 5: Select Final Features for DeepFM
    # ==========================================================
    print("📋 Selecting DeepFM features...")
    
    # Define feature columns
    feature_cols = [
        # User features
        "user_id", "age", "home_city", "persona", "price_sensitivity",
        
        # Place features
        "place_id", "place_name", "category", "city", 
        "place_rating", "price_level", "lat", "lon",
        
        # Interaction features
        "distance_from_home_km", "distance_bucket",
        "dwell_time_seconds", "clicked",
        
        # Temporal features
        "season", "is_weekend",
        
        # Engineered features
        "price_age_interaction",
        
        # Target
        "feedback_rating", "booked", "target"
    ]
    
    # Keep only existing columns
    available_cols = [col for col in feature_cols if col in merged.columns]
    final = merged[available_cols].copy()
    
    # ==========================================================
    # Step 6: Handle Missing Values
    # ==========================================================
    print("🧹 Cleaning data...")
    
    # Fill numeric nulls
    numeric_cols = final.select_dtypes(include=[np.number]).columns
    for col in numeric_cols:
        if col not in ["target", "feedback_rating", "booked"]:
            final[col] = final[col].fillna(final[col].median())
    
    # Fill categorical nulls
    categorical_cols = final.select_dtypes(include=["object", "category"]).columns
    for col in categorical_cols:
        final[col] = final[col].fillna("unknown")
    
    # ==========================================================
    # Step 7: Save Final Dataset
    # ==========================================================
    out_path = PROCESSED_DIR / "deepfm_training.csv"
    final.to_csv(out_path, index=False)
    
    print(f"\n✅ Saved DeepFM training dataset → {out_path}")
    print(f"📊 Rows: {len(final):,}")
    print(f"📋 Columns: {len(final.columns)}")
    print(f"\nFeature breakdown:")
    print(f"  • User features: {len([c for c in final.columns if c in ['user_id', 'age', 'home_city', 'persona', 'price_sensitivity']])}")
    print(f"  • Place features: {len([c for c in final.columns if c in ['place_id', 'place_name', 'category', 'city', 'place_rating', 'price_level']])}")
    print(f"  • Interaction features: {len([c for c in final.columns if 'distance' in c or 'dwell' in c])}")
    print(f"  • Target variables: {len([c for c in final.columns if c in ['feedback_rating', 'booked', 'target']])}")
    
    # ==========================================================
    # Step 8: Generate Statistics Report
    # ==========================================================
    print("\n📈 Dataset Statistics:")
    print(f"  • Unique users: {final['user_id'].nunique()}")
    print(f"  • Unique places: {final['place_id'].nunique()}")
    print(f"  • Avg rating: {final['feedback_rating'].mean():.2f}")
    if "booked" in final.columns:
        print(f"  • Booking rate: {final['booked'].mean():.1%}")
    if "distance_from_home_km" in final.columns:
        print(f"  • Avg distance: {final['distance_from_home_km'].mean():.1f} km")
    
    return final

if __name__ == "__main__":
    merge_enhanced_data()