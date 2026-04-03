"""data.merge.feature_engineering - Tag matching and temporal features.

Extracted from ``merge_user_place_context.py``.  Reuses
``data.shared.tag_matching`` for tag matching computation.
"""

from __future__ import annotations

import logging

import numpy as np
import pandas as pd

from data.shared.tag_matching import compute_tag_match_features

logger = logging.getLogger(__name__)


def compute_tag_matching(df: pd.DataFrame, fmt: str = "varlen") -> pd.DataFrame:
    """Compute semantic tag matching features for all rows.

    For VarLen format: compares ``travel_plan_onboarding_wants`` (or
    ``learned_general_wants`` fallback) against ``poi_tags`` and
    ``poi_cuisines``.

    For binary format: compares ``wants_*`` columns against ``tag_*``
    and ``cuisine_*`` columns.

    Parameters
    ----------
    df : pd.DataFrame
        Merged DataFrame with user and POI feature columns.
    fmt : str
        ``"varlen"`` or ``"binary"``.

    Returns
    -------
    pd.DataFrame
        DataFrame with added tag matching columns.
    """
    if fmt == "varlen":
        return _compute_varlen_matching(df)
    else:
        return _compute_binary_matching(df)


def _compute_varlen_matching(df: pd.DataFrame) -> pd.DataFrame:
    """Compute tag matching for VarLen (pipe-separated) format."""
    logger.info("Computing weighted match from VarLen preferences vs poi_tags/poi_cuisines")
    logger.info("Using travel_plan_onboarding_wants for active plans, learned_general_wants for null plans")

    results = df.apply(compute_tag_match_features, axis=1, result_type="expand")

    # Ensure results columns are numeric
    for col in results.columns:
        results[col] = pd.to_numeric(results[col], errors="coerce")

    # Overwrite any pre-existing engineered columns to avoid duplicate labels.
    df = df.drop(columns=[c for c in results.columns if c in df.columns], errors="ignore")
    df = pd.concat([df, results], axis=1)

    # Safely compute stats with NaN handling
    match_ratio_mean = results["tag_match_ratio"].mean()
    overlap_nonzero = (results["tag_overlap_count"] > 0).sum()

    logger.info(
        "  Average match ratio: %.3f | Non-zero: %d / %d",
        match_ratio_mean,
        overlap_nonzero,
        len(df),
    )
    return df


def _compute_binary_matching(df: pd.DataFrame) -> pd.DataFrame:
    """Compute tag matching for legacy binary (wants_*/tag_*) format."""
    logger.info("Creating semantic match features from wants_* vs tag_*")

    from app.taxonomy import SEMANTIC_MAP, CUISINE_KEYWORDS, CATEGORY_KEYWORDS

    wants_cols = [c for c in df.columns if c.startswith("wants_")]
    tag_cols = [c for c in df.columns if c.startswith("tag_")]
    cuisine_cols = [c for c in df.columns if c.startswith("cuisine_")]

    match_counts = []
    match_ratios = []
    weighted_scores = []

    for _, row in df.iterrows():
        matches = 0
        total_wants = 0

        for wants_col in wants_cols:
            if row.get(wants_col, 0) == 1:
                total_wants += 1
                tag_name = wants_col.replace("wants_", "")
                has_match = False

                tag_col = f"tag_{tag_name}"
                if tag_col in tag_cols and row.get(tag_col, 0) == 1:
                    has_match = True
                elif tag_name in CUISINE_KEYWORDS:
                    cuisine_col = f"cuisine_{tag_name}"
                    if cuisine_col in cuisine_cols and row.get(cuisine_col, 0) == 1:
                        has_match = True
                elif tag_name in SEMANTIC_MAP:
                    for category in SEMANTIC_MAP[tag_name]:
                        category_col = f"tag_{category}"
                        if category_col in tag_cols and row.get(category_col, 0) == 1:
                            has_match = True
                            break
                elif tag_name in CATEGORY_KEYWORDS:
                    category_col = f"tag_{tag_name}"
                    if category_col in tag_cols and row.get(category_col, 0) == 1:
                        has_match = True

                if has_match:
                    matches += 1

        total_wants = max(total_wants, 1)
        match_ratio = matches / total_wants
        match_counts.append(matches)
        match_ratios.append(match_ratio)
        weighted_scores.append(matches * match_ratio)

    df["tag_overlap_count"] = match_counts
    df["tag_match_ratio"] = match_ratios
    df["weighted_match_score"] = weighted_scores
    df["preference_alignment"] = match_ratios
    df["category_group_match"] = match_counts
    df["is_preferred_category_group"] = (pd.Series(match_ratios) > 0.5).astype(int).values

    # Ensure numeric dtypes
    df["tag_match_ratio"] = pd.to_numeric(df["tag_match_ratio"], errors="coerce")
    df["tag_overlap_count"] = pd.to_numeric(df["tag_overlap_count"], errors="coerce")
    df["weighted_match_score"] = pd.to_numeric(df["weighted_match_score"], errors="coerce")

    logger.info(
        "  Average match ratio: %.3f | Non-zero: %d / %d",
        df["tag_match_ratio"].mean(),
        sum(1 for c in match_counts if c > 0),
        len(match_counts),
    )
    return df


def add_temporal_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add temporal features from timestamp column.

    Adds ``hour``, ``day_of_week``, ``month`` if timestamp exists.
    """
    if "timestamp" not in df.columns:
        return df

    df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")
    if "hour" not in df.columns:
        df["hour"] = df["timestamp"].dt.hour
    if "day_of_week" not in df.columns:
        df["day_of_week"] = df["timestamp"].dt.dayofweek
    if "month" not in df.columns:
        df["month"] = df["timestamp"].dt.month

    logger.info("Added temporal features")
    return df


def add_distance_buckets(df: pd.DataFrame) -> pd.DataFrame:
    """Add distance bucket categorical feature."""
    if "distance_from_home_km" not in df.columns:
        return df

    df["distance_bucket"] = pd.cut(
        df["distance_from_home_km"],
        bins=[0, 10, 30, 60, 100, 200, 1000],
        labels=["very_close", "close", "medium", "far", "very_far", "extreme"],
    ).astype(str)
    logger.info("Added distance buckets")
    return df


def add_price_age_interaction(df: pd.DataFrame) -> pd.DataFrame:
    """Add price × age interaction feature."""
    if "price_level" not in df.columns or "age" not in df.columns:
        return df

    df["price_age_interaction"] = df["price_level"] * (df["age"] / 100)
    logger.info("Added price-age interaction")
    return df
