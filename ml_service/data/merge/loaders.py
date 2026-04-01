"""data.merge.loaders - Load synthetic datasets for DeepFM training.

Extracted from ``merge_user_place_context.py``.  Handles loading users,
feedback, and places CSVs with format detection (VarLen vs legacy binary).
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Tuple

import pandas as pd

from data.shared.paths import PROCESSED_DIR

logger = logging.getLogger(__name__)

# VarLen pipe-separated columns expected in the dataset
VARLEN_COLS = [
    "travel_plan_onboarding_wants",
    "learned_general_wants", "learned_general_weights",
    "learned_plan_wants", "learned_plan_weights",
    "poi_tags", "poi_tag_weights",
    "poi_cuisines", "poi_cuisine_weights",
]


def load_datasets(
    users_path: Path | None = None,
    feedback_path: Path | None = None,
    places_path: Path | None = None,
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Load users, feedback, and places CSVs.

    Parameters
    ----------
    users_path : Path, optional
        Path to users CSV.  Defaults to ``PROCESSED_DIR / "users.csv"``.
    feedback_path : Path, optional
        Path to feedback CSV.  Defaults to ``PROCESSED_DIR / "feedback.csv"``.
    places_path : Path, optional
        Path to places CSV.  Defaults to
        ``PROCESSED_DIR / "deepfm_training_dataset.csv"``.

    Returns
    -------
    tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]
        (users, feedback, places) DataFrames.
    """
    users_path = users_path or PROCESSED_DIR / "users.csv"
    feedback_path = feedback_path or PROCESSED_DIR / "feedback.csv"
    places_path = places_path or PROCESSED_DIR / "deepfm_training_dataset.csv"

    logger.info("Loading datasets...")
    users = pd.read_csv(users_path)
    feedback = pd.read_csv(feedback_path)
    places = pd.read_csv(places_path)

    logger.info(
        "  Users: %d rows | Feedback: %d interactions | Places: %d POIs",
        len(users), len(feedback), len(places),
    )
    return users, feedback, places


def detect_feature_format(df: pd.DataFrame) -> str:
    """Detect whether a DataFrame uses VarLen or legacy binary format.

    Parameters
    ----------
    df : pd.DataFrame
        A DataFrame that may contain user/POI feature columns.

    Returns
    -------
    str
        ``"varlen"`` if ``travel_plan_onboarding_wants`` is present,
        ``"binary"`` otherwise.
    """
    if "travel_plan_onboarding_wants" in df.columns:
        return "varlen"
    if any(col.startswith("wants_") for col in df.columns):
        return "binary"
    return "unknown"


def get_feature_columns(df: pd.DataFrame, fmt: str | None = None) -> dict[str, list[str]]:
    """Return feature column groups by type.

    Parameters
    ----------
    df : pd.DataFrame
        DataFrame to inspect.
    fmt : str, optional
        Force format (``"varlen"`` or ``"binary"``).  If None, auto-detected.

    Returns
    -------
    dict
        ``{"varlen": [...], "tag": [...], "cuisine": [...], "wants": [...]}``
    """
    if fmt is None:
        fmt = detect_feature_format(df)

    tag_cols = [c for c in df.columns if c.startswith("tag_")]
    cuisine_cols = [c for c in df.columns if c.startswith("cuisine_")]
    wants_cols = [c for c in df.columns if c.startswith("wants_")]

    varlen_cols = [c for c in VARLEN_COLS if c in df.columns] if fmt == "varlen" else []

    return {
        "varlen": varlen_cols,
        "tag": tag_cols,
        "cuisine": cuisine_cols,
        "wants": wants_cols,
    }
