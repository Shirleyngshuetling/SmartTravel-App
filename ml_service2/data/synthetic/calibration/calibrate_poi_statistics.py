"""
SmartTravel — POI Statistics Calibrator (OSM/Wikidata Edition)
--------------------------------------------------------------
Builds poi_calibration.pkl from OSM/Wikidata data (deepfm_training_dataset.csv).

Since OSM/Wikidata lacks Google's place_rating and user_ratings_total,
we build proxies using:
  destination_quality + popularity_score → rating proxy
  wikipedia_pageviews + poi_density → review count proxy
  ticket_price + fee/charge parsing → price level
  images JSON parsing → photo count
  
Output: poi_calibration.pkl used by generate_realistic_behavior.py
"""

from __future__ import annotations
import pandas as pd
import numpy as np
import pickle
import json
import re
from pathlib import Path
from typing import Dict, Tuple

# ==========================================================
# Paths
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[3]  # ml_service2/
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

DEEPFM_DATASET = PROCESSED_DIR / "deepfm_training_dataset.csv"
OUTPUT_PKL = CALIBRATION_DIR / "poi_calibration.pkl"

# Regex patterns for parsing
HOUR_RANGE_PATTERN = re.compile(r"(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?")
NUMBER_PATTERN = re.compile(r"-?\d+(?:\.\d+)?")


# ==========================================================
# Helper Functions
# ==========================================================
def load_poi_data() -> pd.DataFrame:
    """Load OSM/Wikidata POI dataset."""
    if not DEEPFM_DATASET.exists():
        raise FileNotFoundError(
            f"POI dataset not found at {DEEPFM_DATASET}. "
            "Generate deepfm_training_dataset.csv first."
        )
    
    df = pd.read_csv(DEEPFM_DATASET)
    print(f"Loaded {len(df):,} POIs from deepfm_training_dataset.csv")
    return df


def normalize_category(series: pd.Series) -> pd.Series:
    """Normalize category names to lowercase."""
    return (
        series.fillna("unknown")
        .astype(str)
        .str.strip()
        .str.lower()
    )


def build_rating_proxy(pois_df: pd.DataFrame) -> pd.Series:
    """
    Build rating proxy (1-5 scale) from OSM/Wikidata quality signals.
    
    Uses: destination_quality, popularity_score, wikipedia_pageviews_log, rating (OSM)
    """
    # Get raw OSM rating if available
    raw_rating = pd.to_numeric(pois_df.get("rating"), errors="coerce")
    
    # Get quality indicators
    destination_quality = pd.to_numeric(
        pois_df.get("destination_quality"), errors="coerce"
    ).fillna(0.6)
    
    popularity_score = pd.to_numeric(
        pois_df.get("popularity_score"), errors="coerce"
    ).fillna(0.4)
    
    wiki_log = pd.to_numeric(
        pois_df.get("wikipedia_pageviews_log"), errors="coerce"
    ).fillna(0.0)
    
    # Build proxy: 3.0 base + quality boost + popularity adjustment + wiki bonus
    fallback = (
        3.0 
        + (destination_quality * 1.7)  # Quality: 0-1.7 boost
        + (popularity_score - 0.5) * 0.6  # Popularity: -0.3 to +0.3
        + (wiki_log * 0.15)  # Wiki: bonus for high traffic
    )
    
    # Clamp fallback to realistic range
    fallback = np.clip(fallback, 1.3, 4.9)
    
    # Use OSM rating if available, otherwise use proxy
    rating_proxy = raw_rating.fillna(fallback)
    
    return pd.Series(np.clip(rating_proxy.fillna(3.7), 1.0, 5.0), index=pois_df.index)


def build_review_proxy(pois_df: pd.DataFrame) -> pd.Series:
    """
    Build review count proxy from Wikipedia traffic + density + popularity.
    
    Uses: wikipedia_pageviews_avg, wikipedia_pageviews_log, poi_density,
          popularity_score, is_destination_attraction
    """
    wiki_avg = pd.to_numeric(
        pois_df.get("wikipedia_pageviews_avg"), errors="coerce"
    ).fillna(0.0)
    
    wiki_log = pd.to_numeric(
        pois_df.get("wikipedia_pageviews_log"), errors="coerce"
    ).fillna(0.0)
    
    density = pd.to_numeric(
        pois_df.get("poi_density"), errors="coerce"
    ).fillna(0.5)
    
    popularity = pd.to_numeric(
        pois_df.get("popularity_score"), errors="coerce"
    ).fillna(0.4)
    
    destination_flag = pd.to_numeric(
        pois_df.get("is_destination_attraction", 0), errors="coerce"
    ).fillna(0.0)
    
    # Build proxy
    proxy = (
        25.0  # Base reviews
        + (wiki_avg * 0.7)  # Wikipedia traffic indicator
        + (wiki_log * 12.0)  # Log-scaled Wikipedia bonus
        + (density * 40.0)  # High density = more visitors = more reviews
        + (popularity * 260.0)  # Popularity boost
        + (destination_flag * 120.0)  # Major attractions get many reviews
    )
    
    return pd.Series(np.clip(proxy, 1, 5000), index=pois_df.index)


def calibrate_price_distributions(pois_df: pd.DataFrame) -> Dict[str, Dict[int, float]]:
    """
    Price distribution calibration SKIPPED - only 4.7% of OSM POIs have pricing data.
    Returns category-based default distributions instead.
    
    Returns:
        dict: {category: {1: prob, 2: prob, 3: prob, 4: prob}}
    """
    print("\n[INFO] Price distributions (using category-based defaults - pricing data too sparse)...")
    
    categories = normalize_category(pois_df.get("category", pd.Series(dtype=str)))
    tag_source = pois_df.get("tags", pois_df.get("category_type", pd.Series(dtype=str)))
    category_types = tag_source.fillna("unknown").astype(str).str.lower()
    
    price_stats: Dict[str, Dict[int, float]] = {}
    
    # Category-type based heuristics (since actual pricing is 95% empty)
    for category in categories.unique():
        cat_mask = categories == category
        cat_type = category_types[cat_mask].mode()[0] if cat_mask.any() else "unknown"
        
        # Default distributions by category type
        if cat_type in {"park", "outdoor"}:
            price_stats[category] = {1: 0.9, 2: 0.1}  # Mostly free
        elif cat_type in {"museum", "historic", "attraction"}:
            price_stats[category] = {1: 0.3, 2: 0.5, 3: 0.2}  # Budget to moderate
        elif cat_type in {"restaurant", "dining", "nightlife"}:
            price_stats[category] = {2: 0.3, 3: 0.5, 4: 0.2}  # Moderate to expensive
        else:
            price_stats[category] = {1: 0.2, 2: 0.4, 3: 0.3, 4: 0.1}  # Mixed
    
    # Global fallback
    price_stats["_global"] = {1: 0.3, 2: 0.4, 3: 0.2, 4: 0.1}
    
    print(f"  Using category-based defaults for {len(price_stats)} categories (actual pricing data: 4.7%)")
    
    return price_stats


def count_images(value) -> int:
    """Count number of images from images field (JSON array or comma-separated)."""
    if pd.isna(value):
        return 0
    
    text = str(value).strip()
    if not text:
        return 0
    
    # Try JSON parsing
    try:
        data = json.loads(text)
        if isinstance(data, list):
            return len(data)
    except Exception:
        pass
    
    # Fallback: count HTTP URLs or commas (ensure at least 1 if content exists)
    http_count = text.count("http")
    if http_count > 0:
        return http_count
    
    comma_count = text.count(",")
    if comma_count > 0:
        return comma_count + 1
    
    # If text exists but no clear delimiters, assume 1 image
    return 1 if text else 0


def extract_hours(hours_str: str) -> Tuple[float | None, float | None]:
    """Extract opening and closing hours from opening_hours string."""
    if not isinstance(hours_str, str):
        return None, None
    
    match = HOUR_RANGE_PATTERN.search(hours_str)
    if not match:
        return None, None
    
    def to_hour(hours: str | None, minutes: str | None) -> float:
        h_val = int(hours) % 24
        m_val = int(minutes) if minutes else 0
        return h_val + m_val / 60.0
    
    open_hour = to_hour(match.group(1), match.group(2))
    close_hour = to_hour(match.group(3), match.group(4))
    
    return open_hour, close_hour



# ==========================================================
# Calibration Functions
# ==========================================================
def calibrate_category_popularity(pois_df: pd.DataFrame) -> Dict[str, float]:
    """
    Calculate how common each POI category is.
    
    Returns:
        dict: {category: frequency_weight}
    """
    print("\n[INFO] Calibrating category popularity...")
    
    categories = normalize_category(pois_df.get("category", pd.Series(dtype=str)))
    counts = categories.value_counts()
    popularity = (counts / counts.sum()).to_dict()
    
    print(f"  Category popularity calibrated for {len(popularity)} categories")
    print(f"  Top 5 categories: {dict(list(popularity.items())[:5])}")
    
    return popularity




def calibrate_rating_distributions(pois_df: pd.DataFrame) -> Dict[str, Tuple[float, float]]:
    """
    Calculate mean and std of rating proxy for each category.
    Uses destination_quality + popularity_score + Wikipedia signals.
    
    Returns:
        dict: {category: (mean_rating, std_rating)}
    """
    print("\n Calibrating rating distributions (using proxy)...")
    
    rating_proxy = build_rating_proxy(pois_df)
    categories = normalize_category(pois_df.get("category", pd.Series(dtype=str)))
    
    df = pd.DataFrame({"category": categories, "rating": rating_proxy}).dropna()
    
    rating_stats: Dict[str, Tuple[float, float]] = {}
    for category, group in df.groupby("category"):
        if group.empty:
            continue
        mean = float(group["rating"].mean())
        std = float(group["rating"].std(ddof=0))
        rating_stats[category] = (mean, std if std > 0 else 0.25)
    
    # Global fallback
    global_mean = float(df["rating"].mean())
    global_std = float(df["rating"].std(ddof=0))
    rating_stats["_global"] = (global_mean, global_std if global_std > 0 else 0.35)
    
    print(f"  Calibrated ratings for {len(rating_stats)} categories (incl. global)")
    print(f"  Global baseline: {global_mean:.2f} ± {global_std:.2f}")
    
    return rating_stats


def calibrate_review_distributions(pois_df: pd.DataFrame) -> Dict[str, Tuple[float, float]]:
    """
    Calculate review count proxy statistics per category.
    Uses Wikipedia pageviews + density + popularity as proxy.
    
    Returns:
        dict: {category: (median_reviews, percentile_90)}
    """
    print("\n Calibrating review count distributions (using proxy)...")
    
    review_proxy = build_review_proxy(pois_df)
    categories = normalize_category(pois_df.get("category", pd.Series(dtype=str)))
    
    df = pd.DataFrame({"category": categories, "reviews": review_proxy})
    
    review_stats: Dict[str, Tuple[float, float]] = {}
    for category, group in df.groupby("category"):
        if group.empty:
            continue
        median = float(group["reviews"].median())
        p90 = float(group["reviews"].quantile(0.9))
        review_stats[category] = (median, max(p90, median + 5))
    
    # Global fallback
    global_median = float(df["reviews"].median())
    global_p90 = float(df["reviews"].quantile(0.9))
    review_stats["_global"] = (global_median, max(global_p90, global_median + 10))
    
    print(f"  Calibrated review counts for {len(review_stats)} categories (incl. global)")
    print(f"  Global median: {global_median:.0f} reviews")
    
    return review_stats


def calibrate_opening_hours(pois_df: pd.DataFrame) -> Dict[str, float]:
    """
    Extract opening hours availability and typical patterns from OSM data.
    
    Returns:
        dict: {
            "has_hours_ratio": float,
            "typical_open": hour,
            "typical_close": hour,
            "weekend_open": hour,
            "weekend_close": hour
        }
    """
    print("\nCalibrating opening hours patterns...")
    
    hours_series = pois_df.get("opening_hours")
    if hours_series is None:
        return {
            "has_hours_ratio": 0.0,
            "typical_open": 9,
            "typical_close": 18,
            "weekend_open": 10,
            "weekend_close": 17,
        }
    
    has_hours_ratio = float(hours_series.notna().mean())
    
    # Parse hours from a sample of entries
    open_hours = []
    close_hours = []
    for value in hours_series.dropna().head(5000):  # Sample for speed
        opened, closed = extract_hours(value)
        if opened is not None:
            open_hours.append(opened)
        if closed is not None:
            close_hours.append(closed)
    
    def safe_median(values, default):
        return float(np.median(values)) if values else default
    
    stats = {
        "has_hours_ratio": has_hours_ratio,
        "typical_open": safe_median(open_hours, 9),
        "typical_close": safe_median(close_hours, 18),
        "weekend_open": safe_median(open_hours, 10),
        "weekend_close": safe_median(close_hours, 17),
    }
    
    print(
        f"  Opening hours: {has_hours_ratio:.1%} of POIs provide schedules "
        f"(median {stats['typical_open']:.1f}-{stats['typical_close']:.1f}h)"
    )
    
    return stats




def calibrate_quality_baseline(pois_df: pd.DataFrame) -> Dict[str, float]:
    """
    Calculate baseline quality score per category (25th percentile).
    Uses rating proxy as quality indicator.
    
    Returns:
        dict: {category: baseline_rating}
    """
    print("\nCalibrating quality baselines (using rating proxy)...")
    
    rating_proxy = build_rating_proxy(pois_df)
    categories = normalize_category(pois_df.get("category", pd.Series(dtype=str)))
    
    df = pd.DataFrame({"category": categories, "rating": rating_proxy})
    
    baselines: Dict[str, float] = {}
    for category, group in df.groupby("category"):
        baselines[category] = float(group["rating"].quantile(0.25))
    
    baselines["_global"] = float(df["rating"].quantile(0.25))
    
    print(f"  Calibrated baselines for {len(baselines)} categories (incl. global)")
    
    return baselines


def calibrate_photo_distribution(pois_df: pd.DataFrame) -> Tuple[float, float]:
    """
    Calculate photo count statistics from images field.
    
    Returns:
        (median_photos, p90_photos)
    """
    print("\n[INFO] Calibrating photo count distribution (parsing images JSON)...")
    
    image_counts = pois_df.get("images")
    if image_counts is None:
        return 3.0, 15.0
    
    counts = image_counts.apply(count_images)
    median_photos = float(counts.median())
    p90_photos = float(counts.quantile(0.9))
    
    print(f"  Median photos: {median_photos:.0f}, P90: {p90_photos:.0f}")
    
    return median_photos, p90_photos




# ==========================================================
# Main Calibration Routine
# ==========================================================
def calibrate_poi_statistics() -> bool:
    """
    Main function to calibrate all POI-side statistics from OSM/Wikidata data.
    Saves results to poi_calibration.pkl
    """
    print("=" * 60)
    print("POI STATISTICS CALIBRATION (OSM/Wikidata)")
    print("=" * 60)
    
    try:
        pois_df = load_poi_data()
    except FileNotFoundError as err:
        print(f"\n{err}")
        return False
    
    if pois_df.empty:
        print("\ndeepfm_training_dataset.csv is empty — cannot calibrate.")
        return False
    
    # Run calibrations
    calibration = {
        "category_popularity": calibrate_category_popularity(pois_df),
        "rating_distributions": calibrate_rating_distributions(pois_df),
        "review_distributions": calibrate_review_distributions(pois_df),
        "price_distributions": calibrate_price_distributions(pois_df),
        "opening_hours": calibrate_opening_hours(pois_df),
        "quality_baseline": calibrate_quality_baseline(pois_df),
        "photo_stats": calibrate_photo_distribution(pois_df),
        
        # Metadata
        "total_pois": len(pois_df),
        "categories_count": int(
            normalize_category(pois_df.get("category", pd.Series(dtype=str))).nunique()
        ),
        "cities_count": int(pois_df.get("city", pd.Series(dtype=str)).nunique()),
        "source": "deepfm_training_dataset",
    }
    
    # Save calibration
    with open(OUTPUT_PKL, "wb") as f:
        pickle.dump(calibration, f)
    
    print("\n" + "=" * 60)
    print(f"[SUCCESS] POI calibration saved: {OUTPUT_PKL}")
    print("=" * 60)
    print(f"\n[INFO] Summary:")
    print(f"  Total POIs analyzed: {calibration['total_pois']:,}")
    print(f"  Unique categories: {calibration['categories_count']:,}")
    print(f"  Cities covered: {calibration['cities_count']:,}")
    
    return True


# ==========================================================
# Entry Point
# ==========================================================
if __name__ == "__main__":
    if calibrate_poi_statistics():
        print("\nPOI calibration complete!")
        print("\nNext step: Run generate_realistic_behavior.py to use these distributions.")
    else:
        print("\nCalibration failed. Check error messages above.")
