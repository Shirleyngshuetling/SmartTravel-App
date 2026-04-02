"""data.merge.merger - Merge users, feedback, and places datasets.

Extracted from ``merge_user_place_context.py``.  Handles the merge logic
with orphan detection and column standardization.
"""

from __future__ import annotations

import logging
from typing import Tuple

import pandas as pd
from pandas.api.types import is_bool_dtype, is_object_dtype, is_string_dtype

logger = logging.getLogger(__name__)


def merge_datasets(
    users: pd.DataFrame,
    feedback: pd.DataFrame,
    places: pd.DataFrame,
) -> pd.DataFrame:
    """Merge feedback with places and users.

    Pipeline:
    1. Check if feedback already has POI features (skip place merge if so)
    2. Merge feedback with places on osm_id
    3. Merge with users on user_id
    4. Standardize column names (poi_id/osm_id, poi_name, poi_category, poi_city)

    Parameters
    ----------
    users : pd.DataFrame
        User data with user_id and wants_* preference features.
    feedback : pd.DataFrame
        Interaction data (user_id, poi_id, ratings, engagement).
    places : pd.DataFrame
        POI data with osm_id, tag_*, cuisine_* features.

    Returns
    -------
    pd.DataFrame
        Merged DataFrame with all features.
    """
    # Check if feedback already has POI features
    has_poi_features = "tag_cafe" in feedback.columns or "tag_museum" in feedback.columns

    if has_poi_features:
        logger.info("Feedback already contains POI tag features - skipping place merge")
        merged = feedback.copy()
    else:
        logger.info("Merging feedback with places")
        fb = feedback.copy()
        if "poi_id" in fb.columns and "osm_id" not in fb.columns:
            fb = fb.rename(columns={"poi_id": "osm_id"})

        merged = fb.merge(places, on="osm_id", how="left", suffixes=("", "_place"))

        orphaned = merged["name"].isna().sum() if "name" in merged.columns else 0
        if orphaned > 0:
            logger.warning("%d feedback entries missing places - dropping", orphaned)
            merged = merged.dropna(subset=["name"])

        logger.info("After place merge: %d rows", len(merged))

    # Check if user features already present
    has_user_features = "age" in merged.columns or "persona" in merged.columns

    if has_user_features:
        logger.info("User features already in dataset")
    else:
        logger.info("Merging user data")
        user_cols = [c for c in users.columns if c not in merged.columns or c == "user_id"]
        merged = merged.merge(users[user_cols], on="user_id", how="left")

        missing = merged["age"].isna().sum() if "age" in merged.columns else 0
        if missing > 0:
            logger.warning("%d rows missing user data - dropping", missing)
            merged = merged.dropna(subset=["age"])

        logger.info("After user merge: %d rows", len(merged))

    # Standardize column names
    merged = _standardize_columns(merged)
    return merged


def _standardize_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Ensure consistent POI identifier and name columns.

    - Ensures both ``poi_id`` and ``osm_id`` exist
    - Adds ``poi_name`` from ``name`` if needed
    - Adds ``poi_category`` from ``category`` if needed
    - Adds ``poi_city`` from ``city`` if needed
    """
    if "poi_id" in df.columns and "osm_id" not in df.columns:
        df = df.rename(columns={"poi_id": "osm_id"})
        logger.info("Renamed 'poi_id' → 'osm_id'")
    elif "osm_id" in df.columns and "poi_id" not in df.columns:
        df["poi_id"] = df["osm_id"]
        logger.info("Added 'poi_id' from 'osm_id'")

    if "poi_name" not in df.columns and "name" in df.columns:
        df["poi_name"] = df["name"]
    if "poi_category" not in df.columns and "category" in df.columns:
        df["poi_category"] = df["category"]
    if "poi_city" not in df.columns and "city" in df.columns:
        df["poi_city"] = df["city"]

    return df


def fix_boolean_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Convert boolean columns to 0/1 integers.

    Handles both native bool dtype and string representations
    (``"True"``/``"False"``).
    """
    bool_cols = []
    for col in df.columns:
        series = df[col]
        if is_bool_dtype(series.dtype):
            bool_cols.append(col)
            continue

        if is_object_dtype(series.dtype) or is_string_dtype(series.dtype):
            non_null = series.dropna()
            if non_null.empty:
                continue
            normalized = non_null.astype(str).str.strip().str.lower()
            if normalized.isin(["true", "false", "1", "0"]).all():
                bool_cols.append(col)

    if not bool_cols:
        return df

    logger.info("Converting %d boolean columns to int", len(bool_cols))
    for col in bool_cols:
        normalized = df[col].astype(str).str.strip().str.lower()
        df[col] = normalized.map({"true": 1, "false": 0, "1": 1, "0": 0}).fillna(0).astype(int)
    return df
