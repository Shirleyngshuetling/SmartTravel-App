"""Unit tests for XGBoost training preprocessing helpers."""

from __future__ import annotations

from pathlib import Path
import sys
import types
from unittest.mock import MagicMock
import pickle

import numpy as np
import pandas as pd
import pytest


pytest.importorskip("xgboost")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model.xgboost_train import preprocess, ALL_FEATURES, LABEL_COL


def build_training_frame() -> pd.DataFrame:
    """Build a minimal training DataFrame for xgboost_train tests.

    Returns
    -------
    pandas.DataFrame
        Frame containing required identity and label fields.
    """
    return pd.DataFrame(
        {
            "user_id": ["u1", "u1", "u2"],
            "place_id": ["p1", "p2", "p3"],
            "time_window": ["2026-01-01", "2026-01-02", "2026-01-01"],
            "rec_id": ["rec_1735689600000_a", "rec_1735776000000_b", "rec_1735689600000_c"],
            LABEL_COL: [4.0, 3.5, 2.5],
        }
    )


@pytest.mark.unit
def test_preprocess_fills_missing_features_and_drops_missing_labels():
    """Verify preprocess fills feature gaps and drops unlabeled rows."""
    df = pd.DataFrame(
        {
            "avg_dwell_ms": [100.0, np.nan, 50.0],
            "cat_ctr": [0.5, 0.2, np.nan],
            LABEL_COL: [4.0, np.nan, 2.5],
        }
    )

    X, y, feature_names = preprocess(df)

    assert feature_names == ALL_FEATURES
    assert list(X.columns) == ALL_FEATURES
    assert len(X) == 2
    assert len(y) == 2
    assert not X.isna().any().any()


@pytest.mark.unit
def test_preprocess_raises_when_label_column_missing():
    """Verify preprocess raises ValueError when feedback label is missing."""
    df = pd.DataFrame(
        {
            "avg_dwell_ms": [100.0],
            "cat_ctr": [0.5],
        }
    )

    with pytest.raises(ValueError):
        preprocess(df)


@pytest.mark.unit
def test_load_data_uses_chronological_train_split(tmp_path, monkeypatch):
    """Verify load_data returns chronological train split and holds tune rows."""
    from model import xgboost_train as xtrain

    csv_path = tmp_path / "xgb.csv"
    full_df = build_training_frame()
    full_df.to_csv(csv_path, index=False)

    train_df = full_df.iloc[[0, 2]].copy()
    tune_df = full_df.iloc[[1]].copy()
    monkeypatch.setattr(xtrain, "chronological_user_split", lambda df, train_frac=0.8: (train_df, tune_df))

    loaded = xtrain.load_data(csv_path, rebuild=False)

    assert len(loaded) == len(train_df)
    assert set(loaded["place_id"]) == {"p1", "p3"}


@pytest.mark.unit
def test_load_data_rebuilds_csv_when_requested(tmp_path, monkeypatch):
    """Verify load_data rebuild path imports build_xgboost_dataset and writes CSV."""
    from model import xgboost_train as xtrain

    csv_path = tmp_path / "rebuilt.csv"
    source_df = build_training_frame()

    fake_build_module = types.ModuleType("data.build_xgboost_data")

    def _builder(path_arg):
        source_df.to_csv(path_arg, index=False)

    fake_build_module.build_xgboost_dataset = _builder
    monkeypatch.setitem(sys.modules, "data.build_xgboost_data", fake_build_module)

    monkeypatch.setattr(
        xtrain,
        "chronological_user_split",
        lambda df, train_frac=0.8: (df.iloc[:2].copy(), df.iloc[2:].copy()),
    )

    loaded = xtrain.load_data(csv_path, rebuild=True)

    assert csv_path.exists()
    assert len(loaded) == 2


@pytest.mark.unit
def test_load_data_auto_builds_when_csv_missing(tmp_path, monkeypatch):
    """Verify load_data builds data automatically when CSV path is missing."""
    from model import xgboost_train as xtrain

    csv_path = tmp_path / "missing.csv"
    built_df = build_training_frame()

    fake_build_module = types.ModuleType("data.build_xgboost_data")

    def _builder(path_arg):
        built_df.to_csv(path_arg, index=False)

    fake_build_module.build_xgboost_dataset = _builder
    monkeypatch.setitem(sys.modules, "data.build_xgboost_data", fake_build_module)

    monkeypatch.setattr(
        xtrain,
        "chronological_user_split",
        lambda df, train_frac=0.8: (df.iloc[:2].copy(), df.iloc[2:].copy()),
    )

    loaded = xtrain.load_data(csv_path, rebuild=False)

    assert csv_path.exists()
    assert len(loaded) == 2


@pytest.mark.unit
def test_save_model_artifacts_writes_model_and_feature_names(tmp_path, monkeypatch):
    """Verify save_model_artifacts persists model and feature name artifacts."""
    from model import xgboost_train as xtrain

    model_path = tmp_path / "xgb_model.json"
    names_path = tmp_path / "xgb_features.pkl"
    report_path = tmp_path / "xgb_report.txt"

    monkeypatch.setattr(xtrain, "MODEL_DIR_SAVED", tmp_path)
    monkeypatch.setattr(xtrain, "XGBOOST_MODEL_PATH", model_path)
    monkeypatch.setattr(xtrain, "XGBOOST_FEATURE_NAMES_PATH", names_path)
    monkeypatch.setattr(xtrain, "XGBOOST_REPORT_PATH", report_path)

    model = MagicMock()
    feature_names = ["avg_dwell_ms", "cat_ctr"]
    metrics = {
        "n_train": 10,
        "n_val": 2,
        "best_iteration": 7,
        "train_rmse": 0.1,
        "val_rmse": 0.2,
        "train_mae": 0.1,
        "val_mae": 0.2,
        "train_r2": 0.9,
        "val_r2": 0.8,
        "feature_importance": [("avg_dwell_ms", 0.6), ("cat_ctr", 0.4)],
    }

    xtrain.save_model_artifacts(model, feature_names, metrics)

    model.save_model.assert_called_once_with(str(model_path))
    assert names_path.exists()
    with open(names_path, "rb") as f:
        stored_names = pickle.load(f)
    assert stored_names == feature_names
    assert report_path.exists()
