"""data.synthetic.shared.config — Shared constants for synthetic data generation.

Single source of truth for vocabulary, paths, and constants used by both
the user generator and the behavior simulator.
"""

from __future__ import annotations

from pathlib import Path

from app.taxonomy import ALL_WANTS_TAGS

# ---------------------------------------------------------------------------
# Stable vocabulary (must match across all synthetic data modules)
# ---------------------------------------------------------------------------
WANTS_VOCAB: dict[str, int] = {tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))}
WANTS_VOCAB_SIZE: int = len(WANTS_VOCAB) + 1  # +1 for padding idx 0

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
EARTH_RADIUS_KM = 6371.0

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parents[3]  # ml_service/
DATA_DIR = BASE_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

# Input files
POI_DATASET = PROCESSED_DIR / "deepfm_training_dataset.csv"
USER_DATASET = PROCESSED_DIR / "users.csv"
TRAVEL_PLANS_DATASET = PROCESSED_DIR / "travel_plans.csv"

# Output files
OUTPUT_FEEDBACK = PROCESSED_DIR / "feedback.csv"
OUTPUT_USERS = PROCESSED_DIR / "users.csv"
OUTPUT_TRAVEL_PLANS = PROCESSED_DIR / "travel_plans.csv"
