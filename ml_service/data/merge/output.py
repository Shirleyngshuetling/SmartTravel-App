"""data.merge.output - Column selection and CSV saving.

Extracted from ``merge_user_place_context.py``.  Handles selecting the
final feature set and saving to CSV.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Optional

import pandas as pd

from data.shared.paths import PROCESSED_DIR

logger = logging.getLogger(__name__)

# Core features for DeepFM (base model - no clickstream signals)
CORE_FEATURES = [
    # Identifiers
    "user_id", "poi_id", "osm_id",
    # User features
    "age", "price_sensitivity",
    # POI features
    "poi_category",
    # Temporal features
    "season", "time_of_day", "hour",
    # Context features
    "temperature", "weather_condition",
    # Metadata
    "timestamp",
    # Tag matching features (engineered)
    "tag_overlap_count", "tag_match_ratio",
    "weighted_match_score", "preference_alignment",
    "category_group_match", "is_preferred_category_group",
    # Target
    "feedback_rating",
]

# VarLen pipe-separated columns
VARLEN_FEATURE_COLS = [
    "travel_plan_onboarding_wants",
    "learned_general_wants", "learned_general_weights",
    "learned_plan_wants", "learned_plan_weights",
    "poi_tags", "poi_tag_weights",
    "poi_cuisines", "poi_cuisine_weights",
]

# Raw columns used only for computation - exclude from output
RAW_COLS = [
    "swiped_tags", "negative_tags", "preference_strength",
    "types_list", "name",
]


def select_features(
    df: pd.DataFrame,
    fmt: str = "varlen",
) -> pd.DataFrame:
    """Select final feature columns for DeepFM training.

    Parameters
    ----------
    df : pd.DataFrame
        Merged and validated DataFrame.
    fmt : str
        ``"varlen"`` or ``"binary"`` - determines which feature columns to include.

    Returns
    -------
    pd.DataFrame
        DataFrame with only the selected feature columns.
    """
    all_features = list(CORE_FEATURES)

    if fmt == "varlen":
        all_features.extend(VARLEN_FEATURE_COLS)
    else:
        # Binary format: include all wants_*, tag_*, cuisine_* columns
        all_features.extend(
            c for c in df.columns
            if c.startswith("wants_") or c.startswith("tag_") or c.startswith("cuisine_")
        )

    # Drop duplicate source columns to avoid ambiguous label lookups downstream.
    if df.columns.duplicated().any():
        dup_names = sorted(set(df.columns[df.columns.duplicated()].tolist()))
        logger.warning("Dropping duplicate source columns: %s", ", ".join(dup_names))
        df = df.loc[:, ~df.columns.duplicated(keep="first")]

    # Keep only columns that exist
    available = [c for c in all_features if c in df.columns]

    # Remove raw computation-only columns and deduplicate requested feature names.
    final = list(dict.fromkeys(c for c in available if c not in RAW_COLS))

    logger.info(
        "Selected %d features: %d core, %d format-specific",
        len(final),
        len([c for c in CORE_FEATURES if c in final]),
        len(final) - len([c for c in CORE_FEATURES if c in final]),
    )
    return df[final]


def save_dataset(
    df: pd.DataFrame,
    output_path: Path | None = None,
) -> Path:
    """Save the final dataset to CSV.

    Parameters
    ----------
    df : pd.DataFrame
        Final dataset to save.
    output_path : Path, optional
        Output path.  Defaults to ``PROCESSED_DIR / "user_feedback_place.csv"``.

    Returns
    -------
    Path
        The path where the CSV was saved.
    """
    output_path = output_path or PROCESSED_DIR / "user_feedback_place.csv"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(output_path, index=False)

    logger.info("Saved dataset to %s (%d rows, %d columns)", output_path, len(df), len(df.columns))
    return output_path


def print_summary(df: pd.DataFrame, fmt: str = "varlen") -> None:
    """Print a summary of the final dataset.

    Parameters
    ----------
    df : pd.DataFrame
        Final dataset.
    fmt : str
        ``"varlen"`` or ``"binary"`` - affects which feature counts are shown.
    """
    print("\n" + "=" * 60)
    print("TRAINING DATA PREPARATION COMPLETE")
    print("=" * 60)
    print(f"\nFinal Dataset Statistics:")
    print(f"  Total rows: {len(df):,}")
    print(f"  Total features: {len(df.columns)}")
    print(f"  Memory: {df.memory_usage(deep=True).sum() / 1024**2:.1f} MB")
    print(f"\n  Unique users: {df['user_id'].nunique()}")
    if "poi_id" in df.columns:
        print(f"  Unique POIs: {df['poi_id'].nunique()}")
    if "poi_city" in df.columns:
        print(f"  Cities: {df['poi_city'].nunique()}")

    if "feedback_rating" in df.columns:
        print(f"\n  Avg rating: {df['feedback_rating'].mean():.2f} +/- {df['feedback_rating'].std():.2f}")

    if "preference" in df.columns:
        print(f"\n  User Personas:")
        persona_dist = df.groupby("preference")["user_id"].nunique().sort_values(ascending=False)
        for persona, count in persona_dist.items():
            interactions = len(df[df["preference"] == persona])
            print(f"    {persona}: {count} users ({interactions} interactions)")

    print(f"\n  Feature Summary:")
    if fmt == "varlen":
        vl_present = [c for c in VARLEN_FEATURE_COLS if c in df.columns]
        print(f"    VarLen preference columns: {vl_present}")
    else:
        print(f"    User wants_* features: {len([c for c in df.columns if c.startswith('wants_')])}")
        print(f"    POI tag_* features: {len([c for c in df.columns if c.startswith('tag_')])}")
        print(f"    POI cuisine_* features: {len([c for c in df.columns if c.startswith('cuisine_')])}")
    print(f"    Engineered match features: 7")
