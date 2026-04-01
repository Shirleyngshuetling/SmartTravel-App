"""data.shared.paths - shared path constants for data building scripts.

Centralises all file paths so that build_deepfm_data, build_xgboost_data,
and merge_user_place_context don't each define their own copies.
"""

from pathlib import Path

from model.utils import DATA_DIR

PROCESSED_DIR = DATA_DIR / "processed"

# DeepFM paths
DEEPFM_DEFAULT_OUTPUT = PROCESSED_DIR / "retrain_data.csv"
DEEPFM_SYNTHETIC_PATH = PROCESSED_DIR / "user_feedback_place.csv"

# XGBoost paths
XGBOOST_DEFAULT_OUTPUT = PROCESSED_DIR / "xgboost_training_data.csv"

# Merge paths
MERGE_OUTPUT = PROCESSED_DIR / "user_feedback_place.csv"
