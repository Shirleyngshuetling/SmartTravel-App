"""Unit tests for XGBoost behavioral predictor helpers and ranking."""

from __future__ import annotations

from pathlib import Path
import sys
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
import pytest


pytest.importorskip("xgboost")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model import xgboost_predict as xp


def build_stub_predictor() -> xp.XGBoostPredictor:
    """Create an XGBoostPredictor with mocked internals.

    Returns
    -------
    model.xgboost_predict.XGBoostPredictor
        Predictor instance created via patched constructor.
    """
    with patch.object(xp.XGBoostPredictor, "__init__", lambda self: None):
        predictor = xp.XGBoostPredictor()
    return predictor


@pytest.mark.unit
def test_extract_category_features_prefers_contradiction_scores_dict():
    """Verify category feature helper prefers contradiction_scores dict values."""
    behavioral = {
        "avg_dwell_ms_by_category": {"museum": 1200.0},
        "category_interactions": {
            "museum": {"clicks": 3, "impressions": 6, "adds": 2, "removes": 1}
        },
        "contradiction_scores": {"museum": 0.75},
    }

    feats = xp._extract_category_features(
        behavioral, poi_category="Museum", poi_tags="museum|art"
    )

    assert feats["cat_avg_dwell_ms"] == 1200.0
    assert feats["cat_clicks"] == 3
    assert feats["cat_ctr"] == pytest.approx(0.5)
    assert feats["cat_contradiction_score"] == 0.75


@pytest.mark.unit
def test_extract_category_features_falls_back_to_remove_add_ratio():
    """Verify category feature helper falls back to remove/add ratio."""
    behavioral = {
        "avg_dwell_ms_by_category": {"park": 500.0},
        "category_interactions": {
            "park": {"clicks": 2, "impressions": 4, "adds": 4, "removes": 2}
        },
        "contradiction_scores": {},
    }

    feats = xp._extract_category_features(
        behavioral, poi_category="park", poi_tags="park|outdoor"
    )

    assert feats["cat_contradiction_score"] == pytest.approx(0.5)


@pytest.mark.unit
def test_build_feature_matrix_aligns_columns_and_fills_defaults():
    """Verify _build_feature_matrix alignment and CTR fallback behavior."""
    predictor = build_stub_predictor()
    predictor.feature_names = [
        "avg_dwell_ms",
        "cat_clicks",
        "cat_impressions",
        "cat_ctr",
        "poi_popularity_score",
        "global_poi_ctr",
        "missing_col",
    ]
    predictor._user_behavioral_keys = ["avg_dwell_ms"]
    predictor._category_keys = ["cat_clicks", "cat_impressions", "cat_ctr"]
    predictor._poi_keys = ["poi_popularity_score", "global_poi_ctr"]

    behavioral = {
        "avg_dwell_ms": 1234.0,
        "category_interactions": {
            "museum": {"clicks": 3, "impressions": 6, "adds": 1, "removes": 0}
        },
    }
    candidates = pd.DataFrame(
        {
            "osm_id": ["p1", "p2"],
            "category": ["museum", "park"],
            "poi_tags": [["museum", "art"], "park|nature"],
            "popularity_score": [0.9, 0.7],
            "global_poi_ctr": [np.nan, 0.42],
        }
    )

    matrix = predictor._build_feature_matrix(
        behavioral, candidates, poi_ctr_lookup={"p1": 0.21}
    )

    assert list(matrix.columns) == predictor.feature_names
    assert matrix.dtypes.tolist() == [np.float32] * len(predictor.feature_names)

    # Current implementation falls back only when value is None (not NaN).
    assert np.isnan(matrix.loc[0, "global_poi_ctr"])
    assert matrix.loc[1, "global_poi_ctr"] == pytest.approx(0.42)
    assert matrix.loc[0, "missing_col"] == 0.0

    # When the column is absent, lookup fallback is used.
    candidates_no_ctr = candidates.drop(columns=["global_poi_ctr"])
    matrix_no_ctr = predictor._build_feature_matrix(
        behavioral, candidates_no_ctr, poi_ctr_lookup={"p1": 0.21}
    )
    assert matrix_no_ctr.loc[0, "global_poi_ctr"] == pytest.approx(0.21)


@pytest.mark.unit
def test_predict_candidates_clips_to_valid_rating_range():
    """Verify predict_candidates clips model outputs to valid rating range."""
    predictor = build_stub_predictor()
    predictor.feature_names = ["f1"]
    predictor._user_behavioral_keys = ["f1"]
    predictor._category_keys = []
    predictor._poi_keys = []
    predictor.model = MagicMock()
    predictor.model.predict.return_value = np.array([0.2, 3.3, 6.4], dtype=np.float32)

    candidates = pd.DataFrame({"osm_id": ["a", "b", "c"]})
    scores = predictor.predict_candidates({"f1": 1.0}, candidates)

    assert scores.tolist() == pytest.approx([1.0, 3.3, 5.0])


@pytest.mark.unit
def test_rank_candidates_sorts_descending_and_limits_top_k():
    """Verify rank_candidates sorts by score descending and applies top_k."""
    predictor = build_stub_predictor()
    predictor.predict_candidates = MagicMock(
        return_value=np.array([2.5, 4.5, 3.0], dtype=np.float32)
    )

    candidates = pd.DataFrame({"osm_id": ["a", "b", "c"]})
    ranked = predictor.rank_candidates({}, candidates, top_k=2)

    assert [row["place_id"] for row in ranked] == ["b", "c"]
    assert ranked[0]["xgb_score"] == 4.5
