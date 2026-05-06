"""ensemble_predict
==================

Late-fusion ensemble that combines DeepFM (preference/tag-matching tower)
and XGBoost (behavioural tower) scores via a configurable alpha weight::

    final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score

At startup both sub-predictors are loaded.  The recommendation endpoint
calls ``rank_candidates()`` which internally runs both models and merges
their outputs.

Why late-fusion?
----------------
DeepFM excels at matching user preferences (onboarding + learned) to POI
tags, while XGBoost excels at modelling behavioural signals (dwell time,
CTR, session patterns).  By keeping them separate and fusing at the score
level we get:
- Independent model updates (retrain one without the other)
- Graceful degradation (if XGBoost fails, DeepFM alone still works)
- Interpretable per-tower scores for debugging

Usage::

    ensemble = EnsemblePredictor(alpha=0.6)
    results  = ensemble.rank_candidates(
        user_info, candidates_df, behavioral, context,
    )
"""

import logging
import sys
from pathlib import Path

import numpy as np

CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.config import DEFAULT_ALPHA, MAX_ALPHA
from model.deepfm_predict import DeepFMPredictor
from model.xgboost_predict import XGBoostPredictor

logger = logging.getLogger(__name__)

# Default XGBoost score when a POI has no behavioural data.
# 2.0 is below the midpoint (3.0) - we prefer POIs the user has
# shown some behavioural signal for.
XGB_SCORE_FALLBACK = 2.0


class EnsemblePredictor:
    """Late-fusion weighted ensemble of DeepFM + XGBoost.

    The ensemble runs both towers independently and fuses their scores::

        final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score

    Where:
    - ``alpha`` (default 0.85) is the DeepFM weight, tuned via NDCG
    - DeepFM scores user-POI preference match (onboarding + learned tags)
    - XGBoost scores behavioural alignment (dwell, CTR, session patterns)

    If XGBoost is unavailable (model file missing), the ensemble falls
    back to DeepFM-only scoring.
    """

    def __init__(self, alpha: float = DEFAULT_ALPHA):
        """Initialize both sub-predictors and set the fusion weight.

        Parameters
        ----------
        alpha : float
            Weight for DeepFM score.  ``1 - alpha`` is applied to XGBoost.
            Must be in [0, 1].  Values above MAX_ALPHA are capped.
            Typical values: 0.6-0.9.
            Higher alpha = more emphasis on tag matching.
            Lower alpha = more emphasis on behavioural signals.
        """
        if not 0.0 <= alpha <= 1.0:
            raise ValueError(f"alpha must be in [0, 1], got {alpha}")

        if alpha > MAX_ALPHA:
            alpha = MAX_ALPHA

        self.alpha = alpha
        print(f"\n[ENSEMBLE] Initializing with alpha={alpha:.2f} "
              f"(DeepFM={alpha:.0%}, XGBoost={1-alpha:.0%})")

        # Load both towers - DeepFM is required, XGBoost is optional
        self.deepfm = DeepFMPredictor()
        self.xgboost = XGBoostPredictor()

        print(f"[ENSEMBLE] Both towers loaded. Ready.\n")

    # ------------------------------------------------------------------
    def set_alpha(self, alpha: float) -> None:
        """Update the fusion weight at runtime without reloading models.

        Useful for A/B testing different alpha values or adjusting
        the balance based on user feedback.

        Parameters
        ----------
        alpha : float
            New DeepFM weight (must be in [0, 1]). Values above
            MAX_ALPHA are capped.
        """
        if not 0.0 <= alpha <= 1.0:
            raise ValueError(f"alpha must be in [0, 1], got {alpha}")
        if alpha > MAX_ALPHA:
            alpha = MAX_ALPHA
        self.alpha = alpha

    # ------------------------------------------------------------------
    def rank_candidates(
        self,
        user_info: dict,
        candidates_df,
        behavioral: dict,
        context: dict | None = None,
        poi_ctr_lookup: dict | None = None,
        top_k: int = 50,
        compute_tag_matching: bool = True,
    ) -> list[dict]:
        """Run both towers and return fused top-k results.

        Pipeline:
        1. DeepFM tower: scores all candidates based on tag/preference matching
        2. XGBoost tower: scores all candidates based on behavioural signals
        3. Fusion: weighted average of both scores
        4. Sort by fused score and return top-k

        Parameters
        ----------
        user_info : dict
            User attributes for DeepFM (user_id, age, wants, etc.).
        candidates_df : DataFrame
            Candidate POIs (must contain columns required by both towers).
        behavioral : dict
            User behavioural snapshot from ``feature_store`` (for XGBoost).
        context : dict, optional
            Runtime context for DeepFM (weather, season, hour).
        poi_ctr_lookup : dict, optional
            ``{place_id: global_poi_ctr}`` fallback for XGBoost.
        top_k : int
            Number of results to return.
        compute_tag_matching : bool
            Whether DeepFM should compute tag-matching features on the fly.

        Returns
        -------
        list[dict]
            Sorted list of dicts with ``place_id``, ``prediction`` (fused),
            ``deepfm_score``, ``xgb_score``, plus POI metadata.
        """
        import pandas as pd

        # --- DeepFM tower: preference/tag-matching scoring ---
        # Request ALL candidates (not just top_k) so we can fuse with XGBoost
        deepfm_results = self.deepfm.rank_candidates(
            user_info=user_info,
            candidates_df=candidates_df,
            context=context,
            top_k=len(candidates_df),
            compute_tag_matching=compute_tag_matching,
        )
        deepfm_scores = {
            str(r["place_id"]): r["prediction"]
            for r in deepfm_results
        }

        # --- XGBoost tower: behavioural scoring ---
        # Scores based on dwell time, CTR, session patterns, etc.
        xgb_scores_arr = self.xgboost.predict_candidates(
            behavioral=behavioral,
            candidates_df=candidates_df,
            poi_ctr_lookup=poi_ctr_lookup,
        )
        place_id_col = "osm_id" if "osm_id" in candidates_df.columns else "place_id"
        xgb_scores = {
            str(pid): float(s)
            for pid, s in zip(candidates_df[place_id_col], xgb_scores_arr)
        }

        # --- Late-fusion: weighted average of both tower scores ---
        fused = _fuse_scores(
            deepfm_results, xgb_scores, self.alpha
        )

        # Sort by fused score descending and return top-k
        fused.sort(key=lambda r: r["prediction"], reverse=True)
        return fused[:top_k]


def _fuse_scores(
    deepfm_results: list[dict],
    xgb_scores: dict[str, float],
    alpha: float,
) -> list[dict]:
    """Fuse DeepFM and XGBoost scores into a single prediction.

    For each candidate POI, computes::

        final = alpha * deepfm_score + (1 - alpha) * xgb_score

    If a POI has no XGBoost score (e.g. no behavioural data), uses
    ``XGB_SCORE_FALLBACK`` (2.0) as a conservative default.

    Parameters
    ----------
    deepfm_results : list[dict]
        Results from DeepFM tower (must have ``place_id`` and ``prediction``).
    xgb_scores : dict
        ``{place_id: xgboost_score}`` mapping.
    alpha : float
        DeepFM weight in [0, 1].

    Returns
    -------
    list[dict]
        Fused results with ``prediction``, ``deepfm_score``, ``xgb_score``,
        and tag-matching metadata.
    """
    fused: list[dict] = []

    for r in deepfm_results:
        pid = str(r["place_id"])
        d_score = r["prediction"]
        x_score = xgb_scores.get(pid, XGB_SCORE_FALLBACK)

        # Weighted fusion
        final = alpha * d_score + (1.0 - alpha) * x_score

        fused.append({
            "place_id": pid,
            # Clip to valid rating range [1.0, 5.0]
            "prediction": float(np.clip(final, 1.0, 5.0)),
            "deepfm_score": float(d_score),
            "xgb_score": float(x_score),
            "score": float(np.clip(final, 1.0, 5.0)),
            # Pass through tag-matching metadata from DeepFM
            "tag_match_ratio": r.get("tag_match_ratio", 0.0),
            "weighted_match_score": r.get("weighted_match_score", 0.0),
        })

    return fused
