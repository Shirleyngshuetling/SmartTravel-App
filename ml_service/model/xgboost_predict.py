"""xgboost_predict
=================

Inference wrapper for the trained XGBoost behavioural model.

Loads the saved model and feature list, accepts a user's behavioural
snapshot (from ``feature_store``) plus per-candidate POI metadata, and
returns a predicted feedback score (1-5) for each candidate.

This forms the **behavioural tower** of the late-fusion ensemble::

    final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score

Usage::

    predictor = XGBoostPredictor()
    scores = predictor.predict_candidates(behavioral_features, candidates_df)
"""

import logging
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import MODEL_DIR
from app.taxonomy import normalise_category

logger = logging.getLogger(__name__)

SAVED_MODELS_DIR = MODEL_DIR / "saved_models"
MODEL_PATH = SAVED_MODELS_DIR / "xgboost_behavioral.json"
FEATURE_NAMES_PATH = SAVED_MODELS_DIR / "xgboost_feature_names.pkl"


class XGBoostPredictor:
    """Inference wrapper for the XGBoost behavioural model."""

    def __init__(self):
        print("\n" + "=" * 70)
        print("Initializing XGBoost Behavioral Predictor")
        print("=" * 70)

        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"XGBoost model not found at {MODEL_PATH}. "
                "Train it first: python -m model.xgboost_train"
            )
        if not FEATURE_NAMES_PATH.exists():
            raise FileNotFoundError(
                f"Feature names not found at {FEATURE_NAMES_PATH}. "
                "Train it first: python -m model.xgboost_train"
            )

        self.model = xgb.XGBRegressor()
        self.model.load_model(str(MODEL_PATH))
        print(f"[INFO] XGBoost model loaded from {MODEL_PATH}")

        with open(FEATURE_NAMES_PATH, "rb") as f:
            self.feature_names: list[str] = pickle.load(f)
        print(f"[INFO] {len(self.feature_names)} features loaded")

        # Separate feature groups for building rows
        self._user_behavioral_keys = [
            f for f in self.feature_names
            if not f.startswith("cat_")
            and f not in ("poi_popularity_score", "global_poi_ctr")
        ]
        self._category_keys = [f for f in self.feature_names if f.startswith("cat_")]
        self._poi_keys = [
            f for f in self.feature_names
            if f in ("poi_popularity_score", "global_poi_ctr")
        ]

        print("=" * 70)
        print("XGBoost Predictor ready!")
        print("=" * 70 + "\n")

    # ------------------------------------------------------------------
    # Category-specific features
    # ------------------------------------------------------------------
    @staticmethod
    def _extract_category_features(
        behavioral: dict,
        poi_category: str,
        poi_tags: str = "",
    ) -> dict:
        """Extract per-category behavioural signals for a specific POI category."""
        raw_cat = str(poi_category or "unknown")
        cat_key = normalise_category(raw_cat) or raw_cat
        raw_first_tag = str((poi_tags or "").split("|")[0]).strip()
        first_tag = normalise_category(raw_first_tag) or raw_first_tag

        dwell_by_cat = behavioral.get("avg_dwell_ms_by_category") or {}
        cat_avg_dwell = dwell_by_cat.get(cat_key, 0.0) if isinstance(dwell_by_cat, dict) else 0.0

        cat_inter = behavioral.get("category_interactions") or {}
        cat_data = cat_inter.get(cat_key, {}) if isinstance(cat_inter, dict) else {}
        contradiction_scores = behavioral.get("contradiction_scores") or {}
        contradiction_candidates = [
            first_tag,
            raw_first_tag,
            first_tag.lower() if first_tag else "",
            raw_first_tag.lower() if raw_first_tag else "",
        ]

        impressions = int(cat_data.get("impressions", 0))
        clicks = int(cat_data.get("clicks", 0))
        adds = int(cat_data.get("adds", 0))
        removes = int(cat_data.get("removes", 0))

        cat_contradiction = None
        if isinstance(contradiction_scores, dict):
            for candidate in contradiction_candidates:
                if not candidate:
                    continue
                if candidate in contradiction_scores:
                    raw_score = contradiction_scores.get(candidate)
                    if isinstance(raw_score, dict):
                        raw_score = (
                            raw_score.get("contradiction_score")
                            if raw_score.get("contradiction_score") is not None
                            else raw_score.get("score", raw_score.get("value", 0.0))
                        )
                    try:
                        cat_contradiction = float(raw_score)
                    except (TypeError, ValueError):
                        cat_contradiction = 0.0
                    break

        if cat_contradiction is None:
            cat_contradiction = (removes / adds) if adds > 0 else 0.0

        cat_contradiction = max(0.0, min(cat_contradiction, 1.0))

        return {
            "cat_avg_dwell_ms": float(cat_avg_dwell),
            "cat_clicks": clicks,
            "cat_impressions": impressions,
            "cat_adds": adds,
            "cat_removes": removes,
            "cat_contradiction_score": cat_contradiction,
            "cat_ctr": clicks / impressions if impressions > 0 else 0.0,
        }

    # ------------------------------------------------------------------
    # Build feature matrix for a batch of candidates
    # ------------------------------------------------------------------
    def _build_feature_matrix(
        self,
        behavioral: dict,
        candidates_df: pd.DataFrame,
        poi_ctr_lookup: dict | None = None,
    ) -> pd.DataFrame:
        """Build a DataFrame aligned to ``self.feature_names`` for all candidates.

        Parameters
        ----------
        behavioral : dict
            User behavioural snapshot from ``feature_store``.
        candidates_df : DataFrame
            Must contain ``category`` (or ``poi_category``) and
            ``popularity_score`` (or ``poi_popularity_score``) columns.
        poi_ctr_lookup : dict, optional
            ``{place_id: global_poi_ctr}`` fallback when candidates lack the
            column.
        """
        poi_ctr_lookup = poi_ctr_lookup or {}
        rows = []

        for _, cand in candidates_df.iterrows():
            row: dict = {}

            # User-level scalar features
            for key in self._user_behavioral_keys:
                val = behavioral.get(key)
                row[key] = float(val) if val is not None else 0.0

            # Per-category features
            poi_cat = cand.get("category") or cand.get("poi_category") or "unknown"
            poi_tags = cand.get("poi_tags") or cand.get("tags") or ""
            if isinstance(poi_tags, list):
                poi_tags = "|".join(str(t) for t in poi_tags)
            cat_feats = self._extract_category_features(behavioral, poi_cat, str(poi_tags))
            row.update(cat_feats)

            # POI-level features
            place_id = str(cand.get("osm_id") or cand.get("place_id", ""))
            row["poi_popularity_score"] = float(
                cand.get("poi_popularity_score")
                or cand.get("popularity_score")
                or 0.5
            )
            row["global_poi_ctr"] = float(
                cand.get("global_poi_ctr")
                if cand.get("global_poi_ctr") is not None
                else poi_ctr_lookup.get(place_id, 0.0)
            )

            rows.append(row)

        df = pd.DataFrame(rows)

        # Ensure all expected columns exist and are in the right order
        for col in self.feature_names:
            if col not in df.columns:
                df[col] = 0.0

        return df[self.feature_names].astype(np.float32)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------
    def predict_candidates(
        self,
        behavioral: dict,
        candidates_df: pd.DataFrame,
        poi_ctr_lookup: dict | None = None,
    ) -> np.ndarray:
        """Return an array of predicted scores (1-5) for each candidate row.

        Parameters
        ----------
        behavioral : dict
            User behavioural snapshot from ``feature_store``.
        candidates_df : DataFrame
            Candidate POIs (one row per place).
        poi_ctr_lookup : dict, optional
            ``{place_id: global_poi_ctr}`` fallback.

        Returns
        -------
        np.ndarray
            Predicted feedback scores clipped to [1.0, 5.0].
        """
        X = self._build_feature_matrix(behavioral, candidates_df, poi_ctr_lookup)
        preds = self.model.predict(X)
        return np.clip(preds, 1.0, 5.0)

    def rank_candidates(
        self,
        behavioral: dict,
        candidates_df: pd.DataFrame,
        poi_ctr_lookup: dict | None = None,
        top_k: int = 50,
    ) -> list[dict]:
        """Rank candidates by XGBoost predicted score.

        Returns a list of dicts with ``place_id`` and ``xgb_score``,
        sorted descending.
        """
        scores = self.predict_candidates(behavioral, candidates_df, poi_ctr_lookup)

        place_ids = (
            candidates_df["osm_id"].astype(str)
            if "osm_id" in candidates_df.columns
            else candidates_df["place_id"].astype(str)
        )

        results = [
            {"place_id": pid, "xgb_score": float(s)}
            for pid, s in zip(place_ids, scores)
        ]
        results.sort(key=lambda r: r["xgb_score"], reverse=True)
        return results[:top_k]
