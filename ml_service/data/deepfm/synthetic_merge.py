"""data.deepfm.synthetic_merge - merge real data with synthetic training data.

Extracted from ``build_deepfm_data.py``.  Handles deduplication and
ratio-based sampling of synthetic rows.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Optional

import pandas as pd

from data.shared.paths import DEEPFM_SYNTHETIC_PATH

logger = logging.getLogger(__name__)


def merge_with_synthetic(
    real_df: pd.DataFrame,
    synthetic_path: Optional[Path] = None,
    synthetic_ratio: float = 0.0,
) -> pd.DataFrame:
    """Merge real training data with synthetic data at a given ratio.

    Parameters
    ----------
    real_df : pd.DataFrame
        Real training data (with ``is_synthetic=0`` already set).
    synthetic_path : Path, optional
        Path to synthetic CSV.  Defaults to ``DEEPFM_SYNTHETIC_PATH``.
    synthetic_ratio : float
        Ratio of synthetic rows to mix in (0=none, 1.0=equal amount).

    Returns
    -------
    pd.DataFrame
        Combined DataFrame with ``is_synthetic`` column.
    """
    if synthetic_ratio <= 0:
        return real_df

    synth_path = synthetic_path or DEEPFM_SYNTHETIC_PATH
    if not synth_path.exists():
        logger.warning("No existing synthetic data at %s - skipping merge", synth_path)
        return real_df

    # Deduplicate real data first so the ratio is based on unique rows
    real_before = len(real_df)
    real_df = real_df.drop_duplicates(subset=["user_id", "osm_id", "plan_id"], keep="first")
    real_after = len(real_df)
    if real_before != real_after:
        logger.info(
            "Deduplicated real data: %d → %d rows (%d duplicates removed)",
            real_before, real_after, real_before - real_after,
        )

    synth_df = pd.read_csv(synth_path)
    if "plan_id" not in synth_df.columns:
        synth_df["plan_id"] = ""
    n_synth = min(len(synth_df), int(len(real_df) * synthetic_ratio))

    if n_synth <= 0:
        return real_df

    sampled = synth_df.sample(n=n_synth, random_state=42)
    sampled["is_synthetic"] = 1

    real_df = pd.concat([real_df, sampled], ignore_index=True)

    # Deduplicate after merge: keep first occurrence (real data placed first)
    combined_before = len(real_df)
    real_df = real_df.drop_duplicates(subset=["user_id", "osm_id", "plan_id"], keep="first")
    logger.info(
        "Merged %d real + %d synthetic → %d total (after dedup, %d duplicates removed)",
        real_after, n_synth, len(real_df), combined_before - len(real_df),
    )

    return real_df
