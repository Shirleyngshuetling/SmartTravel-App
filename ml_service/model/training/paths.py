"""Shared path constants for model training scripts.

Centralises all file paths so that train/finetune/evaluate/tune_alpha
scripts don't each define their own copies.
"""

from pathlib import Path

from model.utils import DATA_DIR, MODEL_DIR

MODEL_DIR_SAVED = MODEL_DIR / "saved_models"
MODEL_DIR_SAVED.mkdir(parents=True, exist_ok=True)

PROCESSED_DIR = DATA_DIR / "processed"

# ---------------------------------------------------------------------------
# DeepFM paths
# ---------------------------------------------------------------------------
MODEL_PATH = MODEL_DIR_SAVED / "deepfm_smarttravel_multilabel.pth"
ENCODER_PATH = MODEL_DIR_SAVED / "label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR_SAVED / "dense_scaler_multilabel.pkl"
CONFIG_PATH = MODEL_DIR_SAVED / "model_config_multilabel.pkl"

DEFAULT_CSV_PATH = DATA_DIR / "processed" / "user_feedback_place.csv"
RETRAIN_CSV_PATH = DATA_DIR / "processed" / "retrain_data.csv"
METRICS_LOG_PATH = DATA_DIR / "processed" / "metrics_log.csv"

# ---------------------------------------------------------------------------
# XGBoost paths
# ---------------------------------------------------------------------------
XGBOOST_MODEL_PATH = MODEL_DIR_SAVED / "xgboost_behavioral.json"
XGBOOST_FEATURE_NAMES_PATH = MODEL_DIR_SAVED / "xgboost_feature_names.pkl"
XGBOOST_REPORT_PATH = MODEL_DIR_SAVED / "xgboost_training_report.txt"
XGBOOST_CSV_PATH = PROCESSED_DIR / "xgboost_training_data.csv"

# ---------------------------------------------------------------------------
# Alpha tuning paths
# ---------------------------------------------------------------------------
ALPHA_TUNING_RESULTS_PATH = PROCESSED_DIR / "alpha_tuning_results.csv"
