"""Unit tests for ensemble fusion predictor."""

from __future__ import annotations

from pathlib import Path
import sys
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
import pytest


pytest.importorskip("xgboost")
pytest.importorskip("deepctr_torch")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model.ensemble_predict import EnsemblePredictor


def build_stub_ensemble(alpha: float = 0.75) -> EnsemblePredictor:
    """Create an EnsemblePredictor instance with mocked sub-models.

    Parameters
    ----------
    alpha : float, optional
        DeepFM fusion weight to assign on the stub instance.

    Returns
    -------
    model.ensemble_predict.EnsemblePredictor
        Predictor instance with mocked ``deepfm`` and ``xgboost`` members.
    """
    with patch.object(EnsemblePredictor, "__init__", lambda self, alpha=0.85: None):
        predictor = EnsemblePredictor()
    predictor.alpha = alpha
    predictor.deepfm = MagicMock()
    predictor.xgboost = MagicMock()
    return predictor


@pytest.mark.unit
def test_ensemble_init_rejects_invalid_alpha():
    """Verify constructor rejects alpha outside [0, 1]."""
    with pytest.raises(ValueError):
        EnsemblePredictor(alpha=-0.1)

    with pytest.raises(ValueError):
        EnsemblePredictor(alpha=1.1)


@pytest.mark.unit
def test_set_alpha_validates_range():
    """Verify set_alpha accepts valid values and rejects invalid ones."""
    predictor = build_stub_ensemble(alpha=0.5)

    predictor.set_alpha(0.7)
    assert predictor.alpha == 0.7

    with pytest.raises(ValueError):
        predictor.set_alpha(-0.2)


@pytest.mark.unit
def test_rank_candidates_fuses_scores_and_clips_range():
    """Verify rank_candidates fuses tower scores and clips to [1, 5]."""
    predictor = build_stub_ensemble(alpha=0.75)

    predictor.deepfm.rank_candidates.return_value = [
        {
            "place_id": "101",
            "prediction": 4.0,
            "tag_match_ratio": 0.8,
            "weighted_match_score": 0.9,
        },
        {
            "place_id": "202",
            "prediction": 1.0,
            "tag_match_ratio": 0.0,
            "weighted_match_score": 0.0,
        },
    ]
    predictor.xgboost.predict_candidates.return_value = np.array([6.0, 0.0], dtype=np.float32)

    candidates = pd.DataFrame({"osm_id": ["101", "202"]})

    fused = predictor.rank_candidates(
        user_info={"user_id": "u001"},
        candidates_df=candidates,
        behavioral={},
        context={"hour": 14},
        poi_ctr_lookup={},
        top_k=2,
    )

    assert len(fused) == 2
    assert fused[0]["place_id"] == "101"
    assert fused[0]["prediction"] == pytest.approx(4.5)
    assert fused[1]["prediction"] == 1.0
    assert all(1.0 <= row["prediction"] <= 5.0 for row in fused)


@pytest.mark.unit
def test_rank_candidates_uses_xgb_fallback_when_score_missing():
    """Verify rank_candidates uses fallback XGBoost score when ID is missing."""
    predictor = build_stub_ensemble(alpha=0.5)

    predictor.deepfm.rank_candidates.return_value = [
        {"place_id": "missing", "prediction": 4.0},
    ]
    predictor.xgboost.predict_candidates.return_value = np.array([3.0], dtype=np.float32)

    candidates = pd.DataFrame({"osm_id": ["known"]})

    fused = predictor.rank_candidates(
        user_info={"user_id": "u001"},
        candidates_df=candidates,
        behavioral={},
        top_k=1,
    )

    # Fallback x_score is 2.0 when place_id is missing from xgb mapping.
    assert fused[0]["xgb_score"] == 2.0
    assert fused[0]["prediction"] == pytest.approx(3.0)
