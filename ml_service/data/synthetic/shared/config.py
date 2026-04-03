"""data.synthetic.shared.config — Shared constants for synthetic data generation.

Single source of truth for vocabulary, paths, constants, and tunables used by
both the user generator and the behavior simulator.
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict

from app.taxonomy import ALL_WANTS_TAGS

# ---------------------------------------------------------------------------
# Stable vocabulary (must match across all synthetic data modules)
# ---------------------------------------------------------------------------
WANTS_VOCAB: Dict[str, int] = {tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))}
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

# ---------------------------------------------------------------------------
# Seasons & Temporal Preferences
# ---------------------------------------------------------------------------
SEASONAL_PREFERENCES: Dict[str, Dict[str, float]] = {
    "winter": {"museum": 1.3, "theater": 1.2, "restaurant": 1.1, "park": 0.6},
    "spring": {"park": 1.3, "garden": 1.4, "cafe": 1.2, "museum": 0.9},
    "summer": {"park": 1.5, "beach": 1.6, "outdoor": 1.4, "restaurant": 1.2},
    "autumn": {"museum": 1.2, "cafe": 1.1, "restaurant": 1.1, "park": 0.9},
}

WEATHER_CONDITIONS = ["Clear", "Clouds", "Rain", "Snow", "Fog"]
WEATHER_TEMPS: Dict[str, tuple] = {
    "winter": (0, 10),
    "spring": (10, 18),
    "summer": (18, 28),
    "autumn": (8, 16),
}

# Context effect tunables
WEATHER_OUTDOOR_PENALTY = 1.5
WEATHER_INDOOR_BOOST = 0.8

# ---------------------------------------------------------------------------
# Noise + Latent Taste Tunables (reduce determinism)
# ---------------------------------------------------------------------------
USER_TASTE_STD = 0.05
CONTEXT_SCORE_NOISE_STD = 0.05
RATING_NOISE_STD = 0.05
CONTEXT_HOUR_JITTER_STD = 1.2
CONTEXT_TEMP_NOISE_STD = 1.5

# ---------------------------------------------------------------------------
# Stratified Sampling Configuration
# ---------------------------------------------------------------------------
RELEVANT_SAMPLE_RATIO = 0.45
