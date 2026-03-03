"""ensemble_predict
==================

Late-fusion ensemble that combines DeepFM (preference/tag-matching tower)
and XGBoost (behavioural tower) scores via a configurable alpha weight::

    final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score

At startup both sub-predictors are loaded.  The recommendation endpoint
calls ``rank_candidates()`` which internally runs both models and merges
their outputs.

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

from model.deepfm_predict import DeepFMPredictor
from model.xgboost_predict import XGBoostPredictor

logger = logging.getLogger(__name__)

DEFAULT_ALPHA = 0.85


class EnsemblePredictor:
    """Late-fusion weighted ensemble of DeepFM + XGBoost."""

    def __init__(self, alpha: float = DEFAULT_ALPHA):
        """
        Parameters
        ----------
        alpha : float
            Weight for DeepFM score.  ``1 - alpha`` is applied to XGBoost.
            Must be in [0, 1].
        """
        if not 0.0 <= alpha <= 1.0:
            raise ValueError(f"alpha must be in [0, 1], got {alpha}")

        self.alpha = alpha
        print(f"\n[ENSEMBLE] Initializing with alpha={alpha:.2f} "
              f"(DeepFM={alpha:.0%}, XGBoost={1-alpha:.0%})")

        self.deepfm = DeepFMPredictor()
        self.xgboost = XGBoostPredictor()

        print(f"[ENSEMBLE] Both towers loaded. Ready.\n")

    # ------------------------------------------------------------------
    def set_alpha(self, alpha: float) -> None:
        """Update the fusion weight at runtime."""
        if not 0.0 <= alpha <= 1.0:
            raise ValueError(f"alpha must be in [0, 1], got {alpha}")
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

        # --- DeepFM tower ---
        deepfm_results = self.deepfm.rank_candidates(
            user_info=user_info,
            candidates_df=candidates_df,
            context=context,
            top_k=len(candidates_df),  # get all scores, not just top_k
            compute_tag_matching=compute_tag_matching,
        )
        deepfm_scores = {
            str(r["place_id"]): r["prediction"]
            for r in deepfm_results
        }

        # --- XGBoost tower ---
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

        # --- Fuse ---
        alpha = self.alpha
        fused: list[dict] = []

        for r in deepfm_results:
            pid = str(r["place_id"])
            d_score = r["prediction"]
            x_score = xgb_scores.get(pid, 2.0)  # fallback for missing
            final = alpha * d_score + (1.0 - alpha) * x_score

            fused.append({
                "place_id": pid,
                "prediction": float(np.clip(final, 1.0, 5.0)),
                "deepfm_score": float(d_score),
                "xgb_score": float(x_score),
                "score": float(np.clip(final, 1.0, 5.0)),
                "tag_match_ratio": r.get("tag_match_ratio", 0.0),
                "weighted_match_score": r.get("weighted_match_score", 0.0),
            })

        fused.sort(key=lambda r: r["prediction"], reverse=True)
        return fused[:top_k]
