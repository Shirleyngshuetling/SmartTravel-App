"""Unit tests for alpha tuning math and score wrapper helpers."""

from __future__ import annotations

from pathlib import Path
import sys
import types

import numpy as np
import pandas as pd
import pytest


pytest.importorskip("xgboost")
pytest.importorskip("sklearn")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model import tune_alpha as ta


@pytest.mark.unit
def test_feedback_to_relevance_thresholds():
    """Verify feedback scores map to expected NDCG relevance buckets."""
    assert ta.feedback_to_relevance(4.5) == 3
    assert ta.feedback_to_relevance(4.49) == 2
    assert ta.feedback_to_relevance(3.5) == 2
    assert ta.feedback_to_relevance(2.5) == 1
    assert ta.feedback_to_relevance(2.49) == 0


@pytest.mark.unit
def test_ndcg_at_k_perfect_worst_and_zero_ideal():
    """Verify NDCG behavior for ideal, poor, and zero-relevance rankings."""
    perfect = np.array([3, 2, 1, 0], dtype=np.float64)
    worst = np.array([0, 1, 2, 3], dtype=np.float64)
    zeros = np.array([0, 0, 0], dtype=np.float64)

    assert ta.ndcg_at_k(perfect, k=4) == pytest.approx(1.0)
    assert ta.ndcg_at_k(worst, k=4) < 1.0
    assert ta.ndcg_at_k(zeros, k=3) == 0.0


@pytest.mark.unit
def test_sweep_alpha_prefers_tower_with_better_rankings():
    """Verify alpha sweep selects the tower with stronger ranking quality."""
    user_ids = np.array(["u1", "u1", "u2", "u2"])
    relevances = np.array([3, 0, 3, 0], dtype=np.float64)

    # DeepFM ranks positives above negatives.
    deepfm_scores = np.array([4.0, 2.0, 4.0, 2.0], dtype=np.float32)
    # XGBoost does the opposite ranking with larger margin,
    # so alpha=0.5 still follows XGBoost and alpha=1.0 is uniquely best.
    xgb_scores = np.array([1.0, 5.0, 1.0, 5.0], dtype=np.float32)

    results = ta.sweep_alpha(
        deepfm_scores,
        xgb_scores,
        relevances,
        user_ids,
        alpha_min=0.0,
        alpha_max=1.0,
        step=0.5,
        top_k=2,
    )

    best = max(results, key=lambda r: r["mean_ndcg"])
    assert best["alpha"] == 1.0
    assert best["mean_ndcg"] == pytest.approx(1.0)


@pytest.mark.unit
def test_generate_xgboost_scores_adds_missing_features_and_clips(monkeypatch):
    """Verify generate_xgboost_scores fills missing columns and clips outputs."""
    class _StubModel:
        def predict(self, X):
            return np.array([0.2, 6.2], dtype=np.float32)

    class _StubXGBoostPredictor:
        def __init__(self):
            self.feature_names = ["avg_dwell_ms", "cat_ctr"]
            self.model = _StubModel()

    fake_module = types.ModuleType("model.xgboost_predict")
    fake_module.XGBoostPredictor = _StubXGBoostPredictor
    monkeypatch.setitem(sys.modules, "model.xgboost_predict", fake_module)

    df = pd.DataFrame({"avg_dwell_ms": [10.0, 20.0]})
    preds = ta.generate_xgboost_scores(df)

    assert preds.tolist() == pytest.approx([1.0, 5.0])
    # Function should have backfilled ALL_FEATURES columns in-place.
    assert all(col in df.columns for col in ta.ALL_FEATURES)


@pytest.mark.unit
def test_generate_deepfm_scores_uses_fallback_on_prediction_error(monkeypatch):
    """Verify generate_deepfm_scores uses neutral fallback on prediction errors."""
    class _StubDeepFMPredictor:
        def predict_score(self, row_dict):
            if row_dict.get("user_id") == "bad":
                raise RuntimeError("boom")
            return 4.2

    fake_module = types.ModuleType("model.deepfm_predict")
    fake_module.DeepFMPredictor = _StubDeepFMPredictor
    monkeypatch.setitem(sys.modules, "model.deepfm_predict", fake_module)

    df = pd.DataFrame(
        {
            "user_id": ["good", "bad"],
            "place_id": ["p1", "p2"],
        }
    )

    scores = ta.generate_deepfm_scores(df)

    assert scores.tolist() == pytest.approx([4.2, 3.0])


@pytest.mark.unit
def test_main_exits_when_input_csv_missing(tmp_path):
    """Verify main exits with code 1 when the input CSV path is missing."""
    missing = tmp_path / "missing.csv"

    with pytest.raises(SystemExit) as exc:
        ta.main(["--input", str(missing)])

    assert exc.value.code == 1


@pytest.mark.unit
def test_main_exits_when_label_column_is_missing(tmp_path, monkeypatch):
    """Verify main exits with code 1 when the label column is absent."""
    csv_path = tmp_path / "train.csv"
    df = pd.DataFrame(
        {
            "user_id": ["u1", "u1"],
            "place_id": ["p1", "p2"],
            "avg_dwell_ms": [10.0, 11.0],
        }
    )
    df.to_csv(csv_path, index=False)

    monkeypatch.setattr(ta, "chronological_user_split", lambda full_df, train_frac=0.8: (full_df.iloc[:1], full_df))

    with pytest.raises(SystemExit) as exc:
        ta.main(["--input", str(csv_path)])

    assert exc.value.code == 1
