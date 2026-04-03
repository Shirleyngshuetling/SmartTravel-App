"""data.synthetic.behavior.poi_loader — Load POI dataset and feature helpers.

Extracted from ``generate_realistic_behavior.py``.  Loads the POI training
dataset and provides utilities for extracting tag/cuisine features,
parsing VarLen preferences, and POI calibration helpers.
"""

from __future__ import annotations

import math
import pickle
import random
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.taxonomy import SEMANTIC_MAP, CUISINE_KEYWORDS
from data.synthetic.shared.config import (
    POI_DATASET,
    CALIBRATION_DIR,
    EARTH_RADIUS_KM,
)

logger = logging.getLogger(__name__)


# =========================================================================
# POI Dataset Loading
# =========================================================================
def load_poi_dataset(path: Path | None = None) -> pd.DataFrame:
    """Load the POI training dataset.

    Parameters
    ----------
    path : Path, optional
        Path to the CSV.  Defaults to ``POI_DATASET``.

    Returns
    -------
    pd.DataFrame
        POI dataset with tag_*, cuisine_*, and quality features.
    """
    path = path or POI_DATASET
    if not path.exists():
        raise FileNotFoundError(
            f"POI dataset not found at {path}. "
            "Run the data processing pipeline first."
        )
    df = pd.read_csv(path)
    logger.info("Loaded %d POIs from %s", len(df), path)
    return df


# =========================================================================
# Feature Column Extraction
# =========================================================================
def get_tag_fields(pois_df: pd.DataFrame) -> List[str]:
    """Extract all tag_* columns from POI dataframe."""
    return [col for col in pois_df.columns if col.startswith("tag_")]


def get_cuisine_fields(pois_df: pd.DataFrame) -> List[str]:
    """Extract all cuisine_* columns from POI dataframe."""
    return [col for col in pois_df.columns if col.startswith("cuisine_")]


def get_wants_fields(users_df: pd.DataFrame) -> List[str]:
    """Extract all wants_* columns from user dataframe (legacy support)."""
    return [col for col in users_df.columns if col.startswith("wants_")]


# =========================================================================
# VarLen Preference Parsing
# =========================================================================
def parse_varlen_prefs(
    row: pd.Series,
    wants_col: str = "travel_plan_onboarding_wants",
    weights_col: str | None = None,
) -> Dict[str, float]:
    """Parse pipe-separated wants into {tag: weight} dict.

    For travel_plan_onboarding_wants: all tags get equal weight (1.0)
    For other VarLen columns: parse actual weights from weights column.

    Parameters
    ----------
    row : pd.Series
        Row containing the wants/weights columns.
    wants_col : str
        Column name for the pipe-separated tags.
    weights_col : str | None
        Column name for the pipe-separated weights.

    Returns
    -------
    dict
        Mapping from tag name to weight.
    """
    tags_str = str(row.get(wants_col, ""))
    if not tags_str or tags_str == "nan":
        return {}

    tags = tags_str.split("|")

    # Travel plan onboarding preferences: equal weights (swipe cards are binary)
    if wants_col == "travel_plan_onboarding_wants":
        result = {}
        for tag in tags:
            tag = tag.strip()
            if tag:
                result[tag] = 1.0
        return result

    # General wants and learned wants: parse actual weights
    if weights_col is None:
        return {tag.strip(): 1.0 for tag in tags if tag.strip()}

    weights_str = str(row.get(weights_col, ""))
    weights = weights_str.split("|") if weights_str and weights_str != "nan" else []
    result = {}
    for i, tag in enumerate(tags):
        tag = tag.strip()
        if not tag:
            continue
        w = float(weights[i]) if i < len(weights) else 1.0
        result[tag] = w
    return result


# =========================================================================
# POI Calibration Loading & Helpers
# =========================================================================
def load_poi_calibration() -> Optional[Dict[str, Any]]:
    """Load POI calibration data if available.

    Returns
    -------
    dict or None
        POI calibration dictionary, or None if not found.
    """
    poi_calibration_path = CALIBRATION_DIR / "poi_calibration.pkl"
    if poi_calibration_path.exists():
        with open(poi_calibration_path, "rb") as f:
            calib = pickle.load(f)
        print(f"[INFO] Loaded POI calibration: {calib['total_pois']} POIs analyzed")
        return calib
    else:
        print("[WARNING] POI calibration not found. Run calibrate_poi_statistics.py first.")
        print("          Behavior generation will use defaults (less realistic).")
        return None


def get_poi_calibrated_rating(category: str, poi_calib: Optional[Dict] = None) -> float:
    """Get calibrated rating for a POI category."""
    if not poi_calib:
        return random.uniform(3.5, 4.5)

    category_clean = str(category).lower().strip()
    rating_stats = poi_calib.get("rating_distributions", {})

    if category_clean in rating_stats:
        mean, std = rating_stats[category_clean]
    else:
        mean, std = rating_stats.get("_global", (4.0, 0.5))

    rating = np.random.normal(mean, std)
    return float(np.clip(rating, 1.0, 5.0))


def get_poi_calibrated_review_count(category: str, poi_calib: Optional[Dict] = None) -> int:
    """Get calibrated review count for a POI category."""
    if not poi_calib:
        return random.randint(10, 200)

    category_clean = str(category).lower().strip()
    review_stats = poi_calib.get("review_distributions", {})

    if category_clean in review_stats:
        median, p90 = review_stats[category_clean]
    else:
        median, p90 = review_stats.get("_global", (50, 200))

    log_median = np.log(max(median, 1))
    log_p90 = np.log(max(p90, 10))
    sigma = (log_p90 - log_median) / 1.28

    review_count = int(np.random.lognormal(log_median, sigma))
    return max(1, min(review_count, 5000))


def calculate_social_proof_boost(review_count: int) -> float:
    """Calculate social proof boost based on review count."""
    if review_count < 10:
        return -0.3
    elif review_count < 50:
        return 0.0
    elif review_count < 200:
        return 0.2
    else:
        return 0.4


def calculate_category_popularity_boost(
    category: str, poi_calib: Optional[Dict] = None
) -> float:
    """Calculate category popularity boost."""
    if not poi_calib:
        return 1.0

    category_clean = str(category).lower().strip()
    popularity = poi_calib.get("category_popularity", {})

    pop_weight = popularity.get(category_clean, 0.01)
    return 0.5 + (pop_weight * 10.0)


# =========================================================================
# Distance Calculation
# =========================================================================
def calculate_distance_km(
    lat1: float, lon1: float, lat2: float, lon2: float
) -> float:
    """Calculate the geographic distance between two points using geopy.

    Returns
    -------
    float
        Distance in kilometres.  Returns 9999.0 on failure.
    """
    try:
        from geopy.distance import geodesic
        return geodesic((lat1, lon1), (lat2, lon2)).km
    except Exception:
        return 9999.0


def compute_haversine_distances(
    lat_deg: float, lon_deg: float,
    poi_lat_rad: np.ndarray, poi_lon_rad: np.ndarray,
) -> np.ndarray:
    """Vectorized haversine distance from a single origin to many POIs."""
    lat_rad = math.radians(lat_deg)
    lon_rad = math.radians(lon_deg)
    dlat = poi_lat_rad - lat_rad
    dlon = poi_lon_rad - lon_rad
    sin_dlat = np.sin(dlat / 2.0)
    sin_dlon = np.sin(dlon / 2.0)
    a = sin_dlat * sin_dlat + np.cos(lat_rad) * np.cos(poi_lat_rad) * sin_dlon * sin_dlon
    a = np.clip(a, 0.0, 1.0)
    return 2.0 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(a))
