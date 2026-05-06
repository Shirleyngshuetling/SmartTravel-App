"""data.merge.validation - Data quality checks and missing value handling.

Extracted from ``merge_user_place_context.py``.  Handles filling missing
values, boolean conversion, and quality reporting.
"""

from __future__ import annotations

import logging

import numpy as np
import pandas as pd

from data.merge.loaders import VARLEN_COLS

logger = logging.getLogger(__name__)

# VarLen string columns that should be filled with empty string
VARLEN_STR_COLS = [
    "travel_plan_onboarding_wants",
    "learned_general_wants", "learned_general_weights",
    "learned_plan_wants", "learned_plan_weights",
    "poi_tags", "poi_tag_weights",
    "poi_cuisines", "poi_cuisine_weights",
]


def fill_missing_values(df: pd.DataFrame) -> pd.DataFrame:
    """Fill missing values with appropriate defaults.

    - Binary features (wants_*, is_*, is_weekend) → 0
    - VarLen string columns → empty string
    - Numeric features → median
    - Categorical features → "unknown"
    - Target (feedback_rating) → left as-is (NaNs will be caught by quality check)

    Parameters
    ----------
    df : pd.DataFrame
        Merged DataFrame with potential missing values.

    Returns
    -------
    pd.DataFrame
        DataFrame with missing values filled.
    """
    # Binary features
    binary_cols = [
        c for c in df.columns
        if c.startswith("wants_") or c.startswith("is_") or c == "is_weekend"
    ]
    for col in binary_cols:
        df[col] = df[col].fillna(0).astype(int)
    if binary_cols:
        logger.info("Filled %d binary features with 0", len(binary_cols))

    # VarLen string columns
    varlen_str = [c for c in VARLEN_STR_COLS if c in df.columns]
    for col in varlen_str:
        df[col] = df[col].fillna("")
    if varlen_str:
        logger.info("Filled %d VarLen string columns with empty string", len(varlen_str))

    # Numeric features (excluding binary and target)
    numeric_cols = df.select_dtypes(include=[np.number]).columns
    numeric_to_fill = [
        c for c in numeric_cols
        if c not in binary_cols and c != "feedback_rating"
    ]
    for col in numeric_to_fill:
        median_val = df[col].median()
        df[col] = df[col].fillna(median_val if not pd.isna(median_val) else 0)
    if numeric_to_fill:
        logger.info("Filled %d numeric features with median", len(numeric_to_fill))

    # Categorical features
    cat_cols = df.select_dtypes(include=["object", "category"]).columns
    cat_to_fill = [c for c in cat_cols if c not in varlen_str]
    for col in cat_to_fill:
        df[col] = df[col].fillna("unknown")
    if cat_to_fill:
        logger.info("Filled %d categorical features with 'unknown'", len(cat_to_fill))

    return df


def check_data_quality(df: pd.DataFrame) -> dict:
    """Run data quality checks and return a summary report.

    Parameters
    ----------
    df : pd.DataFrame
        Final DataFrame to check.

    Returns
    -------
    dict
        Quality report with NaN counts, rating distribution, and tag matching stats.
    """
    report: dict = {}

    # NaN check
    nan_total = df.isna().sum().sum()
    report["nan_total"] = int(nan_total)
    if nan_total > 0:
        cols_with_nans = df.isna().sum()
        cols_with_nans = cols_with_nans[cols_with_nans > 0]
        report["nan_by_column"] = cols_with_nans.to_dict()
        logger.warning("%d NaN values in %d columns", nan_total, len(cols_with_nans))
    else:
        logger.info("No NaN values")

    # Rating distribution
    if "feedback_rating" in df.columns:
        report["rating_mean"] = float(df["feedback_rating"].mean())
        report["rating_std"] = float(df["feedback_rating"].std())
        report["rating_distribution"] = (
            df["feedback_rating"].value_counts().sort_index().to_dict()
        )
        logger.info(
            "Rating distribution: mean=%.2f, std=%.2f",
            report["rating_mean"], report["rating_std"],
        )

    # Tag matching stats
    if "tag_match_ratio" in df.columns:
        # Handle duplicate labels by collapsing to the first non-null numeric value.
        def _as_numeric_series(col_name: str) -> pd.Series:
            col = df[col_name]
            if isinstance(col, pd.DataFrame):
                numeric = col.apply(pd.to_numeric, errors="coerce")
                return numeric.bfill(axis=1).iloc[:, 0]
            return pd.to_numeric(col, errors="coerce")

        match_ratio = _as_numeric_series("tag_match_ratio")
        overlap_count = (
            _as_numeric_series("tag_overlap_count")
            if "tag_overlap_count" in df.columns
            else pd.Series(np.nan, index=df.index)
        )

        if not match_ratio.isna().all():
            report["avg_match_ratio"] = float(match_ratio.mean())
            report["avg_overlap"] = float(overlap_count.mean())
            logger.info(
                "Tag matching: avg_ratio=%.1f%%, avg_overlap=%.2f",
                report["avg_match_ratio"] * 100, report["avg_overlap"],
            )
        else:
            logger.warning("tag_match_ratio contains all NaN values")

    return report
