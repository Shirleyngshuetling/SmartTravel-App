"""xgboost_train
===============

Trains an XGBoost regression model on user behavioural features extracted
from ``recommendation_logs``.  The model learns to predict a feedback score
(1–5 scale, same as DeepFM) from continuous behavioural signals that DeepFM
is not designed to exploit — dwell times, CTRs, retention rates, planning
intensity, session patterns, and category-level engagement.

This model forms the **behavioural tower** of a late-fusion ensemble::

    final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score

Data
----
Reads ``data/processed/xgboost_training_data.csv`` produced by
``data.build_xgboost_data``.  If the file doesn't exist the script can
generate it automatically (requires MongoDB access).

Outputs
-------
- ``model/saved_models/xgboost_behavioral.json``  — trained model
- ``model/saved_models/xgboost_feature_names.pkl`` — ordered feature list
- ``model/saved_models/xgboost_training_report.txt`` — metrics summary

Usage::

    python -m model.xgboost_train
    python -m model.xgboost_train --rebuild_data
    python -m model.xgboost_train --n_estimators 500 --max_depth 6
"""

import argparse
import logging
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR, seed_everything, chronological_user_split

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

PROCESSED_DIR = DATA_DIR / "processed"
CSV_PATH = PROCESSED_DIR / "xgboost_training_data.csv"
SAVED_MODELS_DIR = MODEL_DIR / "saved_models"

# ---------------------------------------------------------------------------
# Feature configuration
# ---------------------------------------------------------------------------

# Behavioural features (user-level, from feature_store snapshot in rec logs)
USER_BEHAVIORAL_FEATURES = [
    "avg_dwell_ms",
    "avg_card_dwell_ms",
    "avg_modal_dwell_ms",
    "avg_roadmap_dwell_ms",
    "total_clicks",
    "total_impressions",
    "tripbag_retention_rate",
    "navigate_count",
    "manual_reorder_count",
    "ai_sort_count",
    "avg_session_duration_ms",
    "total_sessions",
    "ctr_7d",
    "last_modal_dwell_ms",
    "clicks_last_session",
    "user_age",
    "total_events",
    "navigate_rate",
    "planning_intensity_ratio",
    "ctr_last_session",
    # Visit execution features
    "total_pois_completed",
    "avg_completion_ratio",
    "total_visit_sessions",
    "total_media_pins",
    "total_pin_shares",
    "has_exported_calendar",
    "visit_navigate_click_count",
]

# Per-category features (relative to the recommended POI's category)
CATEGORY_FEATURES = [
    "cat_avg_dwell_ms",
    "cat_clicks",
    "cat_impressions",
    "cat_adds",
    "cat_removes",
    "cat_contradiction_score",
    "cat_ctr",
]

# Contextual time features (cyclical encoding of recommendation-time hour)
CONTEXT_FEATURES = [
    "rec_hour_sin",
    "rec_hour_cos",
]

# POI-level features
POI_FEATURES = [
    "poi_popularity_score",
    "global_poi_ctr",
]

ALL_FEATURES = USER_BEHAVIORAL_FEATURES + CATEGORY_FEATURES + CONTEXT_FEATURES + POI_FEATURES

LABEL_COL = "feedback_score"


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------
def load_data(csv_path: Path, rebuild: bool = False) -> pd.DataFrame:
    """Load XGBoost training CSV (train split only).

    The full CSV is split per-user chronologically: the first 80 % of
    each user's interactions are returned for training; the last 20 %
    are reserved for alpha tuning (see ``tune_alpha.py``).
    """
    if rebuild or not csv_path.exists():
        logger.info("Building XGBoost training data from MongoDB ...")
        from data.build_xgboost_data import build_xgboost_dataset
        build_xgboost_dataset(csv_path)

    if not csv_path.exists():
        raise FileNotFoundError(
            f"Training CSV not found at {csv_path}. "
            "Run `python -m data.build_xgboost_data` first or use --rebuild_data."
        )

    df = pd.read_csv(csv_path)
    logger.info("Loaded %d rows, %d columns from %s", len(df), len(df.columns), csv_path)

    train_df, tune_df = chronological_user_split(df, train_frac=0.8)
    logger.info(
        "Using train split: %d rows (held out %d for alpha tuning)",
        len(train_df), len(tune_df),
    )
    return train_df


# ---------------------------------------------------------------------------
# Preprocessing
# ---------------------------------------------------------------------------
def preprocess(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series, list[str]]:
    """Clean and prepare features + labels.

    Returns (X, y, feature_names).
    """
    # Ensure all expected columns exist
    for col in ALL_FEATURES:
        if col not in df.columns:
            logger.warning("Missing feature column '%s' — filling with 0", col)
            df[col] = 0.0

    if LABEL_COL not in df.columns:
        raise ValueError(f"Label column '{LABEL_COL}' not found in CSV")

    # Coerce to numeric
    for col in ALL_FEATURES + [LABEL_COL]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    # Drop rows with missing labels
    before = len(df)
    df = df.dropna(subset=[LABEL_COL])
    if len(df) < before:
        logger.info("Dropped %d rows with missing labels", before - len(df))

    # Fill missing features with 0 (cold-start users have null behavioural data)
    df[ALL_FEATURES] = df[ALL_FEATURES].fillna(0.0)

    X = df[ALL_FEATURES]
    y = df[LABEL_COL]

    logger.info("Features: %d | Samples: %d", len(ALL_FEATURES), len(X))
    logger.info("Label stats: mean=%.2f, std=%.2f, min=%.1f, max=%.1f",
                y.mean(), y.std(), y.min(), y.max())

    return X, y, ALL_FEATURES


# ---------------------------------------------------------------------------
# Training
# ---------------------------------------------------------------------------
def train_xgboost(
    X: pd.DataFrame,
    y: pd.Series,
    feature_names: list[str],
    *,
    n_estimators: int = 300,
    max_depth: int = 5,
    learning_rate: float = 0.05,
    subsample: float = 0.8,
    colsample_bytree: float = 0.8,
    early_stopping_rounds: int = 20,
    test_size: float = 0.2,
    seed: int = 42,
) -> tuple[xgb.XGBRegressor, dict]:
    """Train XGBoost regressor with early stopping.

    Returns (model, metrics_dict).
    """
    seed_everything(seed)

    X_train, X_val, y_train, y_val = train_test_split(
        X, y, test_size=test_size, random_state=seed,
    )
    logger.info("Train: %d | Val: %d", len(X_train), len(X_val))

    model = xgb.XGBRegressor(
        n_estimators=n_estimators,
        max_depth=max_depth,
        learning_rate=learning_rate,
        subsample=subsample,
        colsample_bytree=colsample_bytree,
        objective="reg:squarederror",
        eval_metric="rmse",
        early_stopping_rounds=early_stopping_rounds,
        random_state=seed,
        verbosity=1,
    )

    model.fit(
        X_train, y_train,
        eval_set=[(X_train, y_train), (X_val, y_val)],
        verbose=True,
    )

    # Evaluate
    y_pred_train = model.predict(X_train)
    y_pred_val = model.predict(X_val)

    # Clip predictions to valid range
    y_pred_train = np.clip(y_pred_train, 1.0, 5.0)
    y_pred_val = np.clip(y_pred_val, 1.0, 5.0)

    metrics = {
        "train_rmse": float(np.sqrt(mean_squared_error(y_train, y_pred_train))),
        "val_rmse": float(np.sqrt(mean_squared_error(y_val, y_pred_val))),
        "train_mae": float(mean_absolute_error(y_train, y_pred_train)),
        "val_mae": float(mean_absolute_error(y_val, y_pred_val)),
        "train_r2": float(r2_score(y_train, y_pred_train)),
        "val_r2": float(r2_score(y_val, y_pred_val)),
        "best_iteration": model.best_iteration,
        "n_train": len(X_train),
        "n_val": len(X_val),
    }

    # Feature importance
    importance = model.feature_importances_
    feat_imp = sorted(
        zip(feature_names, importance),
        key=lambda x: x[1],
        reverse=True,
    )

    logger.info("\n--- Evaluation ---")
    logger.info("  Train RMSE: %.4f | Val RMSE: %.4f", metrics["train_rmse"], metrics["val_rmse"])
    logger.info("  Train MAE:  %.4f | Val MAE:  %.4f", metrics["train_mae"], metrics["val_mae"])
    logger.info("  Train R²:   %.4f | Val R²:   %.4f", metrics["train_r2"], metrics["val_r2"])
    logger.info("  Best iteration: %d", metrics["best_iteration"])

    logger.info("\n--- Top 15 Feature Importances ---")
    for fname, imp in feat_imp[:15]:
        logger.info("  %-30s %.4f", fname, imp)

    metrics["feature_importance"] = feat_imp

    return model, metrics


# ---------------------------------------------------------------------------
# Save artifacts
# ---------------------------------------------------------------------------
def save_model(
    model: xgb.XGBRegressor,
    feature_names: list[str],
    metrics: dict,
) -> None:
    """Persist the trained model and metadata."""
    SAVED_MODELS_DIR.mkdir(parents=True, exist_ok=True)

    # Model
    model_path = SAVED_MODELS_DIR / "xgboost_behavioral.json"
    model.save_model(str(model_path))
    logger.info("Model saved to %s", model_path)

    # Feature names (needed at inference time for column alignment)
    feat_path = SAVED_MODELS_DIR / "xgboost_feature_names.pkl"
    with open(feat_path, "wb") as f:
        pickle.dump(feature_names, f)
    logger.info("Feature names saved to %s", feat_path)

    # Human-readable report
    report_path = SAVED_MODELS_DIR / "xgboost_training_report.txt"
    with open(report_path, "w") as f:
        f.write("XGBoost Behavioral Model — Training Report\n")
        f.write("=" * 50 + "\n\n")
        f.write(f"Train samples:   {metrics['n_train']}\n")
        f.write(f"Val samples:     {metrics['n_val']}\n")
        f.write(f"Best iteration:  {metrics['best_iteration']}\n\n")
        f.write(f"Train RMSE: {metrics['train_rmse']:.4f}\n")
        f.write(f"Val RMSE:   {metrics['val_rmse']:.4f}\n")
        f.write(f"Train MAE:  {metrics['train_mae']:.4f}\n")
        f.write(f"Val MAE:    {metrics['val_mae']:.4f}\n")
        f.write(f"Train R²:   {metrics['train_r2']:.4f}\n")
        f.write(f"Val R²:     {metrics['val_r2']:.4f}\n\n")
        f.write("Feature Importance (descending)\n")
        f.write("-" * 50 + "\n")
        for fname, imp in metrics["feature_importance"]:
            f.write(f"  {fname:<30s} {imp:.4f}\n")
    logger.info("Report saved to %s", report_path)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def main(args=None):
    parser = argparse.ArgumentParser(
        description="Train XGBoost behavioural model for late-fusion ensemble."
    )
    parser.add_argument("--input", type=str, default=str(CSV_PATH), help="Training CSV path")
    parser.add_argument("--rebuild_data", action="store_true", help="Rebuild CSV from MongoDB before training")
    parser.add_argument("--n_estimators", type=int, default=300)
    parser.add_argument("--max_depth", type=int, default=5)
    parser.add_argument("--learning_rate", type=float, default=0.05)
    parser.add_argument("--subsample", type=float, default=0.8)
    parser.add_argument("--colsample_bytree", type=float, default=0.8)
    parser.add_argument("--early_stopping_rounds", type=int, default=20)
    parser.add_argument("--test_size", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(args)

    logger.info("=" * 60)
    logger.info("XGBOOST BEHAVIORAL MODEL TRAINING")
    logger.info("=" * 60)

    # Load
    csv_path = Path(args.input)
    df = load_data(csv_path, rebuild=args.rebuild_data)

    # Preprocess
    X, y, feature_names = preprocess(df)

    if len(X) < 10:
        logger.error("Not enough training data (%d rows). Need at least 10.", len(X))
        sys.exit(1)

    # Train
    model, metrics = train_xgboost(
        X, y, feature_names,
        n_estimators=args.n_estimators,
        max_depth=args.max_depth,
        learning_rate=args.learning_rate,
        subsample=args.subsample,
        colsample_bytree=args.colsample_bytree,
        early_stopping_rounds=args.early_stopping_rounds,
        test_size=args.test_size,
        seed=args.seed,
    )

    # Save
    save_model(model, feature_names, metrics)

    logger.info("\n" + "=" * 60)
    logger.info("TRAINING COMPLETE")
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
