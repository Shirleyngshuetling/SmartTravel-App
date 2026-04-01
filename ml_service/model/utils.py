"""
SmartTravel - Model Utilities
-----------------------------
Defines global paths, reproducibility helpers, and data-splitting utilities.
Used across training, inference, and pipelines.

Exports
-------
DATA_DIR, MODEL_DIR  - Resolved Path objects for data and model directories
seed_everything      - Set random seeds for reproducible results
chronological_user_split - Per-user chronological train/tune split
"""

from __future__ import annotations

import logging
import os
import random
import re
from pathlib import Path

import numpy as np
import pandas as pd
import torch

# ==========================================================
# Path Configuration
# ==========================================================
# Resolve paths relative to this file's location (ml_service/model/utils.py)
# ROOT → ml_service/
# DATA_DIR → ml_service/data/
# MODEL_DIR → ml_service/model/
ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
MODEL_DIR = ROOT / "model"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# Seed Utility for Reproducibility
# ==========================================================
def seed_everything(seed: int = 42):
    """Set random seeds for reproducible results across all libraries.

    Seeds the following:
    - Python's built-in ``random`` module
    - NumPy's random number generator
    - PyTorch's CPU and CUDA random number generators
    - Python's hash seed (via PYTHONHASHSEED env var)

    Call this at the start of any training or inference script where
    reproducibility matters.

    Parameters
    ----------
    seed : int
        Seed value (default 42).
    """
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)


# ==========================================================
# Chronological Per-User Split
# ==========================================================
logger = logging.getLogger(__name__)

# Regex to extract the epoch-millisecond timestamp embedded in rec_id values.
# Example rec_id: "rec_1704067200000_u0001" → extracts "1704067200000"
_TS_RE = re.compile(r"_(\d{13})_")


def _sort_key(row: pd.Series) -> tuple:
    """Return (time_window, rec_id_timestamp) for chronological ordering.

    Uses a two-level sort key:
    1. ``time_window`` - coarse-grained date bucket
    2. Timestamp from ``rec_id`` - fine-grained ordering within the same window

    This ensures interactions are sorted chronologically even when the
    time_window alone is not unique.
    """
    tw = row.get("time_window", "")
    rec_id = str(row.get("rec_id", ""))
    m = _TS_RE.search(rec_id)
    ts = int(m.group(1)) if m else 0
    return (tw, ts)


def chronological_user_split(
    df: pd.DataFrame,
    train_frac: float = 0.8,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Split *df* into train / tune sets using a per-user chronological cut.

    For every user the interactions are sorted by ``time_window`` (date) and
    the millisecond timestamp embedded in ``rec_id``.  The first
    *train_frac* fraction of each user's interactions go into the training
    set; the remainder go into the tuning set.

    This approach prevents data leakage - the model never trains on
    interactions that occurred after tuning-set interactions for the same user.

    Users with fewer than 2 interactions are placed entirely in the
    training set (nothing useful to tune on).

    Parameters
    ----------
    df : pd.DataFrame
        Interaction data with columns: ``user_id``, ``time_window``, ``rec_id``.
    train_frac : float
        Fraction of each user's interactions to use for training (default 0.8).

    Returns
    -------
    tuple[pd.DataFrame, pd.DataFrame]
        (train_df, tune_df) - chronologically split DataFrames.
    """
    df = df.copy()
    df["_sort_key"] = df.apply(_sort_key, axis=1)
    df = df.sort_values("_sort_key")

    train_parts: list[pd.DataFrame] = []
    tune_parts: list[pd.DataFrame] = []

    for uid, group in df.groupby("user_id"):
        group = group.sort_values("_sort_key")
        n = len(group)
        if n < 2:
            # Not enough data to split - put everything in training
            train_parts.append(group)
            continue
        cut = max(1, int(n * train_frac))
        train_parts.append(group.iloc[:cut])
        tune_parts.append(group.iloc[cut:])

    train_df = pd.concat(train_parts, ignore_index=True).drop(columns=["_sort_key"])
    tune_df = (
        pd.concat(tune_parts, ignore_index=True).drop(columns=["_sort_key"])
        if tune_parts
        else pd.DataFrame(columns=df.columns).drop(columns=["_sort_key"])
    )

    logger.info(
        "Chrono split: %d train rows, %d tune rows (%.0f%%/%.0f%%)",
        len(train_df),
        len(tune_df),
        100 * len(train_df) / max(len(df), 1),
        100 * len(tune_df) / max(len(df), 1),
    )

    return train_df, tune_df
