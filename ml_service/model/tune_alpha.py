"""tune_alpha
=============

Finds the optimal fusion weight (alpha) for the late-fusion ensemble::

    final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score

Evaluation is performed with **NDCG** using a custom relevance mapping
instead of raw feedback scores, so the metric rewards ranking truly
positive interactions higher rather than rewarding predictions of the
most common label (2.0 = no interaction).

Relevance mapping
-----------------
    feedback_score >= 4.5  → relevance 3  (tripbag_add / navigate) 1
    feedback_score 3.5-4.0 → relevance 2  (click + dwell) 2
    feedback_score == 2.5  → relevance 1  (impression + low dwell) 6
    feedback_score <= 2.0  → relevance 0  (ignored / removed)

Data requirements
-----------------
- ``data/processed/xgboost_training_data.csv``  - XGBoost features + labels
- A trained DeepFM model  (``model/saved_models/deepfm_*``)
- A trained XGBoost model (``model/saved_models/xgboost_*``)

The script loads the XGBoost CSV (which has user_id, place_id, and
feedback_score), generates DeepFM scores via ``predict_score()`` and
XGBoost scores via the trained model, then sweeps alpha values and
reports NDCG@k for each.

Usage::

    python -m model.tune_alpha
    python -m model.tune_alpha --step 0.05 --top_k 10
    python -m model.tune_alpha --input data/processed/xgboost_training_data.csv
"""

import argparse
import logging
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR, seed_everything, chronological_user_split
from model.xgboost_config import ALL_FEATURES, LABEL_COL
from model.training.paths import XGBOOST_CSV_PATH, ALPHA_TUNING_RESULTS_PATH, PROCESSED_DIR

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Relevance mapping
# ---------------------------------------------------------------------------
def feedback_to_relevance(score: float) -> int:
    """Map a feedback score (1-5) to NDCG relevance grade (0-3)."""
    if score >= 4.5:
        return 3
    if score >= 3.5:
        return 2
    if score >= 2.5:
        return 1
    return 0


# ---------------------------------------------------------------------------
# NDCG implementation
# ---------------------------------------------------------------------------
def _dcg(relevances: np.ndarray, k: int) -> float:
    """Discounted Cumulative Gain at position k."""
    relevances = relevances[:k]
    positions = np.arange(1, len(relevances) + 1)
    return float(np.sum((2 ** relevances - 1) / np.log2(positions + 1)))


def ndcg_at_k(relevances: np.ndarray, k: int) -> float:
    """Normalized DCG at position k."""
    actual_dcg = _dcg(relevances, k)
    ideal_order = np.sort(relevances)[::-1]
    ideal_dcg = _dcg(ideal_order, k)
    if ideal_dcg == 0:
        return 0.0
    return actual_dcg / ideal_dcg


# ---------------------------------------------------------------------------
# Score generation
# ---------------------------------------------------------------------------
def generate_xgboost_scores(df: pd.DataFrame) -> np.ndarray:
    """Run the trained XGBoost model on the feature columns in *df*."""
    from model.xgboost_predict import XGBoostPredictor

    predictor = XGBoostPredictor()

    # Build feature matrix directly from CSV columns
    for col in ALL_FEATURES:
        if col not in df.columns:
            df[col] = 0.0

    X = df[predictor.feature_names].astype(np.float32)
    preds = predictor.model.predict(X)
    return np.clip(preds, 1.0, 5.0)


def generate_deepfm_scores(df: pd.DataFrame) -> np.ndarray:
    """Run DeepFM ``predict_score()`` for each row.

    The CSV now contains DeepFM-compatible features (user profile,
    preferences, context, POI metadata) extracted from recommendation_logs.
    We map column names to match what DeepFM expects (e.g. place_id → osm_id).
    """
    from model.deepfm_predict import DeepFMPredictor

    predictor = DeepFMPredictor()
    scores = []

    for _, row in df.iterrows():
        row_dict = row.to_dict()

        # DeepFM expects osm_id (sparse feature), CSV has place_id
        if "osm_id" not in row_dict and "place_id" in row_dict:
            row_dict["osm_id"] = row_dict["place_id"]

        try:
            score = predictor.predict_score(row_dict)
        except Exception:
            score = 3.0  # fallback
        scores.append(score)

    return np.array(scores, dtype=np.float32)


# ---------------------------------------------------------------------------
# Alpha sweep
# ---------------------------------------------------------------------------
def sweep_alpha(
    deepfm_scores: np.ndarray,
    xgb_scores: np.ndarray,
    relevances: np.ndarray,
    user_ids: np.ndarray,
    *,
    alpha_min: float = 0.0,
    alpha_max: float = 1.0,
    step: float = 0.05,
    top_k: int = 10,
) -> list[dict]:
    """Sweep alpha values and compute per-user NDCG@k, returning results.

    For each alpha the per-user item lists are ranked by fused score and
    the mean NDCG@k across users is computed.
    """
    # Group indices by user
    user_groups: dict[str, list[int]] = defaultdict(list)
    for i, uid in enumerate(user_ids):
        user_groups[uid].append(i)

    alphas = np.arange(alpha_min, alpha_max + step / 2, step)
    results = []

    for alpha in alphas:
        fused = alpha * deepfm_scores + (1.0 - alpha) * xgb_scores
        user_ndcgs = []

        for uid, indices in user_groups.items():
            idx = np.array(indices)
            if len(idx) < 2:
                continue  # need at least 2 items to rank

            # Sort by fused score descending
            order = np.argsort(-fused[idx])
            ranked_rels = relevances[idx][order]
            user_ndcgs.append(ndcg_at_k(ranked_rels, top_k))

        mean_ndcg = float(np.mean(user_ndcgs)) if user_ndcgs else 0.0

        results.append({
            "alpha": round(float(alpha), 4),
            "mean_ndcg": round(mean_ndcg, 6),
            "n_users": len(user_ndcgs),
        })

    return results


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main(args=None):
    parser = argparse.ArgumentParser(
        description="Tune ensemble alpha using NDCG with relevance mapping."
    )
    parser.add_argument("--input", type=str, default=str(XGBOOST_CSV_PATH), help="Training CSV path")
    parser.add_argument("--step", type=float, default=0.05, help="Alpha step size")
    parser.add_argument("--top_k", type=int, default=10, help="NDCG cutoff position")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(args)

    seed_everything(args.seed)

    logger.info("=" * 60)
    logger.info("ALPHA TUNING - Late-Fusion Ensemble")
    logger.info("=" * 60)

    # Load data
    csv_path = Path(args.input)
    if not csv_path.exists():
        logger.error("Training CSV not found at %s", csv_path)
        sys.exit(1)

    full_df = pd.read_csv(csv_path)
    logger.info("Loaded %d rows from %s", len(full_df), csv_path)

    # Use only the held-out tune split (last 20% of each user's
    # chronological interactions) so XGBoost scores are evaluated on
    # data it was NOT trained on - prevents memorised labels from
    # artificially driving alpha toward 0.
    _, df = chronological_user_split(full_df, train_frac=0.8)
    logger.info("Using tune split: %d rows", len(df))

    if len(df) < 2:
        logger.error("Tune split too small (%d rows). Need more interaction data.", len(df))
        sys.exit(1)

    if LABEL_COL not in df.columns:
        logger.error("Label column '%s' missing from CSV", LABEL_COL)
        sys.exit(1)

    # Derive relevances
    relevances = df[LABEL_COL].apply(feedback_to_relevance).values.astype(np.float64)
    logger.info(
        "Relevance distribution: 0=%d, 1=%d, 2=%d, 3=%d",
        (relevances == 0).sum(),
        (relevances == 1).sum(),
        (relevances == 2).sum(),
        (relevances == 3).sum(),
    )

    user_ids = df["user_id"].values.astype(str)
    logger.info("Unique users: %d", len(set(user_ids)))

    # Generate scores from both towers
    logger.info("--- Generating XGBoost scores ---")
    xgb_scores = generate_xgboost_scores(df)

    logger.info("--- Generating DeepFM scores ---")
    deepfm_scores = generate_deepfm_scores(df)

    # Sweep
    logger.info("--- Sweeping alpha (step=%.3f, NDCG@%d) ---", args.step, args.top_k)
    results = sweep_alpha(
        deepfm_scores, xgb_scores, relevances, user_ids,
        step=args.step, top_k=args.top_k,
    )

    # Report
    logger.info("\n--- Results ---")
    logger.info("%-8s  %-12s  %s", "alpha", "NDCG@" + str(args.top_k), "n_users")
    logger.info("-" * 36)

    best = max(results, key=lambda r: r["mean_ndcg"])
    for r in results:
        marker = " <-- BEST" if r["alpha"] == best["alpha"] else ""
        logger.info(
            "%-8.3f  %-12.6f  %d%s",
            r["alpha"], r["mean_ndcg"], r["n_users"], marker,
        )

    logger.info("\nOptimal alpha: %.4f  (NDCG@%d = %.6f)", best["alpha"], args.top_k, best["mean_ndcg"])

    # Save results
    results_df = pd.DataFrame(results)
    out_path = PROCESSED_DIR / "alpha_tuning_results.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    results_df.to_csv(out_path, index=False)
    logger.info("Results saved to %s", out_path)

    logger.info("\n" + "=" * 60)
    logger.info("DONE")
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
