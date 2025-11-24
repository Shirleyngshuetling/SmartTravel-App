"""
SmartTravel — POI Statistics Calibrator
---------------------------------------
Analyzes fetched Google Places & OSM data to extract real-world distributions:
  ✅ Category popularity (how common each POI type is in UK)
  ✅ Rating distribution per category
  ✅ Review count distribution per category
  ✅ Price distribution per category
  ✅ Opening hours patterns
  ✅ Quality baseline per category
  ✅ Photo count distribution (social proof)

Output: poi_calibration.pkl used by generate_realistic_behavior.py
"""

import pandas as pd
import numpy as np
import pickle
from pathlib import Path
from collections import defaultdict
from typing import Dict, Tuple

# ==========================================================
# Paths
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"

GOOGLE_ENHANCED = PROCESSED_DIR / "google_places_multilabel.csv"
OSM_ENHANCED = PROCESSED_DIR / "osm_places_multilabel.csv"
OUTPUT_PKL = PROCESSED_DIR / "poi_calibration.pkl"


# ==========================================================
# 1️⃣ Load POI Data
# ==========================================================
def load_poi_data():
    """Load Google and OSM enhanced data."""
    google_df = pd.DataFrame()
    osm_df = pd.DataFrame()
    
    if GOOGLE_ENHANCED.exists():
        google_df = pd.read_csv(GOOGLE_ENHANCED)
        print(f"✅ Loaded {len(google_df)} Google Places records")
    else:
        print("⚠️ Google enhanced data not found. Run fetch_places_google_enhanced.py first.")
    
    if OSM_ENHANCED.exists():
        osm_df = pd.read_csv(OSM_ENHANCED)
        print(f"✅ Loaded {len(osm_df)} OSM records")
    else:
        print("⚠️ OSM enhanced data not found. Run fetch_overpass_enhanced.py first.")
    
    return google_df, osm_df


# ==========================================================
# 2️⃣ Category Popularity Distribution
# ==========================================================
def calibrate_category_popularity(google_df: pd.DataFrame, osm_df: pd.DataFrame) -> Dict:
    """
    Calculate how common each POI category is in the UK.
    
    Returns:
        dict: {category: frequency_weight}
    """
    print("\n📊 Calibrating category popularity...")
    
    # Combine both sources
    all_categories = pd.concat([
        google_df["category"],
        osm_df["category"]
    ], ignore_index=True)
    
    # Normalize category names
    all_categories = all_categories.str.lower().str.strip()
    
    # Count occurrences
    category_counts = all_categories.value_counts()
    
    # Normalize to weights (0-1 scale)
    category_popularity = (category_counts / category_counts.sum()).to_dict()
    
    print(f"  Found {len(category_popularity)} unique categories")
    print(f"  Top 5 categories: {dict(list(category_popularity.items())[:5])}")
    
    return category_popularity


# ==========================================================
# 3️⃣ Rating Distribution Per Category
# ==========================================================
def calibrate_rating_distributions(google_df: pd.DataFrame) -> Dict[str, Tuple[float, float]]:
    """
    Calculate mean and std of ratings for each category.
    
    Returns:
        dict: {category: (mean_rating, std_rating)}
    """
    print("\n⭐ Calibrating rating distributions...")
    
    google_df = google_df.dropna(subset=["place_rating", "category"])
    
    rating_stats = {}
    for category in google_df["category"].unique():
        cat_ratings = google_df[google_df["category"] == category]["place_rating"]
        
        if len(cat_ratings) > 0:
            rating_stats[category.lower()] = (
                float(cat_ratings.mean()),
                float(cat_ratings.std()) if len(cat_ratings) > 1 else 0.3
            )
    
    # Global fallback
    global_mean = google_df["place_rating"].mean()
    global_std = google_df["place_rating"].std()
    rating_stats["_global"] = (float(global_mean), float(global_std))
    
    print(f"  Calibrated ratings for {len(rating_stats)} categories")
    print(f"  Global baseline: {global_mean:.2f} ± {global_std:.2f}")
    
    return rating_stats


# ==========================================================
# 4️⃣ Review Count Distribution Per Category
# ==========================================================
def calibrate_review_distributions(google_df: pd.DataFrame) -> Dict[str, Tuple[float, float]]:
    """
    Calculate review count statistics per category (log-normal distribution).
    
    Returns:
        dict: {category: (median_reviews, percentile_90)}
    """
    print("\n💬 Calibrating review count distributions...")
    
    google_df = google_df[google_df["user_ratings_total"] > 0]
    
    review_stats = {}
    for category in google_df["category"].unique():
        cat_reviews = google_df[google_df["category"] == category]["user_ratings_total"]
        
        if len(cat_reviews) > 0:
            review_stats[category.lower()] = (
                float(cat_reviews.median()),
                float(cat_reviews.quantile(0.9))
            )
    
    # Global fallback
    global_median = google_df["user_ratings_total"].median()
    global_p90 = google_df["user_ratings_total"].quantile(0.9)
    review_stats["_global"] = (float(global_median), float(global_p90))
    
    print(f"  Calibrated review counts for {len(review_stats)} categories")
    print(f"  Global median: {global_median:.0f} reviews")
    
    return review_stats


# ==========================================================
# 5️⃣ Price Distribution Per Category
# ==========================================================
def calibrate_price_distributions(google_df: pd.DataFrame) -> Dict[str, Dict]:
    """
    Calculate price level distribution per category.
    
    Returns:
        dict: {category: {1: prob, 2: prob, 3: prob, 4: prob}}
    """
    print("\n💰 Calibrating price distributions...")
    
    google_df = google_df.dropna(subset=["price_level", "category"])
    
    price_stats = {}
    for category in google_df["category"].unique():
        cat_prices = google_df[google_df["category"] == category]["price_level"]
        
        if len(cat_prices) > 0:
            price_dist = cat_prices.value_counts(normalize=True).to_dict()
            price_stats[category.lower()] = price_dist
    
    # Global fallback
    global_price_dist = google_df["price_level"].value_counts(normalize=True).to_dict()
    price_stats["_global"] = global_price_dist
    
    print(f"  Calibrated prices for {len(price_stats)} categories")
    
    return price_stats


# ==========================================================
# 6️⃣ Opening Hours Patterns
# ==========================================================
def calibrate_opening_hours(google_df: pd.DataFrame, osm_df: pd.DataFrame) -> Dict:
    """
    Extract opening hours availability and typical patterns.
    
    Returns:
        dict: {
            "has_hours_ratio": float,
            "typical_open": int (hour),
            "typical_close": int (hour)
        }
    """
    print("\n🕐 Calibrating opening hours patterns...")
    
    # Combine opening hours data
    google_hours = google_df["opening_hours"].notna().sum() if "opening_hours" in google_df else 0
    osm_hours = osm_df["opening_hours"].notna().sum() if "opening_hours" in osm_df else 0
    
    total_places = len(google_df) + len(osm_df)
    has_hours_ratio = (google_hours + osm_hours) / total_places if total_places > 0 else 0
    
    # Default UK business hours (can be enhanced with parsing)
    hours_stats = {
        "has_hours_ratio": float(has_hours_ratio),
        "typical_open": 9,   # 9 AM
        "typical_close": 18,  # 6 PM
        "weekend_open": 10,
        "weekend_close": 17,
    }
    
    print(f"  Places with hours data: {has_hours_ratio:.1%}")
    
    return hours_stats


# ==========================================================
# 7️⃣ Quality Baseline Per Category
# ==========================================================
def calibrate_quality_baseline(google_df: pd.DataFrame) -> Dict[str, float]:
    """
    Calculate baseline quality score per category (percentile 25).
    This represents the "minimum acceptable" quality for each category.
    
    Returns:
        dict: {category: baseline_rating}
    """
    print("\n🎯 Calibrating quality baselines...")
    
    google_df = google_df.dropna(subset=["place_rating", "category"])
    
    quality_baseline = {}
    for category in google_df["category"].unique():
        cat_ratings = google_df[google_df["category"] == category]["place_rating"]
        
        if len(cat_ratings) > 0:
            # 25th percentile = minimum acceptable quality
            baseline = float(cat_ratings.quantile(0.25))
            quality_baseline[category.lower()] = baseline
    
    # Global fallback
    quality_baseline["_global"] = float(google_df["place_rating"].quantile(0.25))
    
    print(f"  Calibrated baselines for {len(quality_baseline)} categories")
    
    return quality_baseline


# ==========================================================
# 8️⃣ Photo Count Distribution (Social Proof)
# ==========================================================
def calibrate_photo_distribution(google_df: pd.DataFrame) -> Tuple[float, float]:
    """
    Calculate photo count statistics (indicator of popularity).
    
    Returns:
        (median_photos, p90_photos)
    """
    print("\n📸 Calibrating photo count distribution...")
    
    if "photo_count" in google_df.columns:
        photos = google_df["photo_count"].dropna()
        median_photos = float(photos.median())
        p90_photos = float(photos.quantile(0.9))
    else:
        median_photos, p90_photos = 5.0, 20.0  # Reasonable defaults
    
    print(f"  Median photos: {median_photos:.0f}, P90: {p90_photos:.0f}")
    
    return median_photos, p90_photos


# ==========================================================
# 9️⃣ Main Calibration Function
# ==========================================================
def calibrate_poi_statistics():
    """
    Main function to calibrate all POI-side statistics.
    Saves results to poi_calibration.pkl
    """
    print("=" * 60)
    print("POI STATISTICS CALIBRATION")
    print("=" * 60)
    
    # Load data
    google_df, osm_df = load_poi_data()
    
    if google_df.empty and osm_df.empty:
        print("\n❌ No POI data available. Please run enhanced fetch scripts first:")
        print("   python fetch_places_google_enhanced.py")
        print("   python fetch_overpass_enhanced.py")
        return False
    
    # Run calibrations
    calibration = {
        "category_popularity": calibrate_category_popularity(google_df, osm_df),
        "rating_distributions": calibrate_rating_distributions(google_df),
        "review_distributions": calibrate_review_distributions(google_df),
        "price_distributions": calibrate_price_distributions(google_df),
        "opening_hours": calibrate_opening_hours(google_df, osm_df),
        "quality_baseline": calibrate_quality_baseline(google_df),
        "photo_stats": calibrate_photo_distribution(google_df),
        
        # Metadata
        "total_pois": len(google_df) + len(osm_df),
        "google_pois": len(google_df),
        "osm_pois": len(osm_df),
        "categories_count": len(set(list(google_df["category"].unique()) + list(osm_df["category"].unique()))),
    }
    
    # Save calibration
    with open(OUTPUT_PKL, "wb") as f:
        pickle.dump(calibration, f)
    
    print("\n" + "=" * 60)
    print(f"✅ POI calibration saved → {OUTPUT_PKL}")
    print("=" * 60)
    print(f"\n📊 Summary:")
    print(f"  Total POIs analyzed: {calibration['total_pois']}")
    print(f"  Unique categories: {calibration['categories_count']}")
    print(f"  Google Places: {calibration['google_pois']}")
    print(f"  OSM Places: {calibration['osm_pois']}")
    
    return True


# ==========================================================
# 🔟 Entry Point
# ==========================================================
if __name__ == "__main__":
    success = calibrate_poi_statistics()
    
    if success:
        print("\n✅ POI calibration complete!")
        print("\nNext step: Run generate_realistic_behavior.py to use these distributions.")
    else:
        print("\n❌ Calibration failed. Check error messages above.")