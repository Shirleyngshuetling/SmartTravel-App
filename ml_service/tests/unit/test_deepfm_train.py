"""Unit tests for DeepFM training guard and preprocessing behavior."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
import sys

import numpy as np
import pandas as pd
import pytest


pytest.importorskip("torch")
pytest.importorskip("deepctr_torch")
pytest.importorskip("seaborn")
pytest.importorskip("matplotlib")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model import deepfm_train as dtrain


pytestmark = pytest.mark.unit


def build_train_args(data_path: str):
    """Build minimal args object for DeepFM train entry tests.

    Parameters
    ----------
    data_path : str
        CSV path passed into ``train_multilabel``.

    Returns
    -------
    types.SimpleNamespace
        Namespace containing the minimal required training arguments.
    """
    return SimpleNamespace(
        data_path=data_path,
        n_layers=2,
        n_units_l0=64,
        n_units_l1=32,
        n_units_l2=16,
        lr=0.000357,
        dnn_dropout=0.0596,
        l2_reg_embedding=0.000058,
        l2_reg_dnn=0.001048,
        batch_size=32,
        embedding_dim=8,
        varlen_max_len=25,
        drop_match_features=True,
        match_feature_weight=0.35,
    )


def _minimal_training_df(include_target: bool = True) -> pd.DataFrame:
    """Return a tiny but valid dataframe for fast train pipeline tests."""
    data = {
        "poi_category": ["museum", "park", "museum", "cafe", "park", "museum", "cafe", "museum", "park", "cafe", "museum", "park"],
        "time_of_day": ["morning", "afternoon", "evening", "night", "morning", "afternoon", "evening", "night", "morning", "afternoon", "evening", "night"],
        "weather_condition": ["clear", "rain", "clear", "cloudy", "clear", "rain", "clear", "cloudy", "clear", "rain", "clear", "cloudy"],
        "season": ["spring", "summer", "winter", "spring", "summer", "winter", "spring", "summer", "winter", "spring", "summer", "winter"],
    }
    if include_target:
        data["feedback_rating"] = [1.8, 2.1, 2.2, 2.4, 3.0, 3.4, 3.6, 3.8, 4.0, 4.2, 4.6, 5.0]
    return pd.DataFrame(data)


@pytest.mark.unit
def test_train_multilabel_returns_when_input_csv_missing(tmp_path):
    """Verify train_multilabel returns early when input CSV is missing."""
    args = build_train_args(str(tmp_path / "missing.csv"))

    result = dtrain.train_multilabel(args)
    assert result is None


@pytest.mark.unit
def test_train_multilabel_uses_default_path_when_data_path_is_none(tmp_path, monkeypatch):
    """Verify DEFAULT_CSV_PATH is used when args.data_path is not provided."""
    monkeypatch.setattr(dtrain, "DEFAULT_CSV_PATH", tmp_path / "missing_default.csv")

    args = build_train_args(None)
    result = dtrain.train_multilabel(args)
    assert result is None


@pytest.mark.unit
def test_train_multilabel_raises_when_target_missing(tmp_path, monkeypatch):
    """Verify a clear error is raised when feedback_rating is absent."""
    csv_path = tmp_path / "train.csv"
    csv_path.write_text("placeholder", encoding="utf-8")

    monkeypatch.setattr(dtrain, "seed_everything", lambda *_: None)
    monkeypatch.setattr(dtrain, "select_dense_features", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(dtrain.pd, "read_csv", lambda *_args, **_kwargs: _minimal_training_df(include_target=False))

    args = build_train_args(str(csv_path))
    with pytest.raises(ValueError, match="Target 'feedback_rating' not found"):
        dtrain.train_multilabel(args)


@pytest.mark.unit
def test_train_multilabel_season_encoder_includes_all_seasons(tmp_path, monkeypatch):
    """Verify season LabelEncoder supports all four seasons regardless of sample coverage."""

    class _StopAfterEncoderSave(Exception):
        pass

    captured = {}

    def _capture_first_pickle_dump(obj, _file_handle):
        captured["encoders"] = obj
        raise _StopAfterEncoderSave

    csv_path = tmp_path / "train.csv"
    csv_path.write_text("placeholder", encoding="utf-8")

    monkeypatch.setattr(dtrain, "seed_everything", lambda *_: None)
    monkeypatch.setattr(dtrain, "select_dense_features", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(dtrain.pd, "read_csv", lambda *_args, **_kwargs: _minimal_training_df(include_target=True))
    monkeypatch.setattr(dtrain.pickle, "dump", _capture_first_pickle_dump)

    args = build_train_args(str(csv_path))
    with pytest.raises(_StopAfterEncoderSave):
        dtrain.train_multilabel(args)

    season_encoder = captured["encoders"]["season"]
    assert set(season_encoder.classes_) == {"autumn", "spring", "summer", "winter"}


@pytest.mark.unit
def test_train_multilabel_varlen_missing_weight_column_uses_uniform_weights(tmp_path, monkeypatch):
    """Verify missing VarLen weight columns fall back to uniform weights."""

    class _StopAfterEncoderSave(Exception):
        pass

    csv_path = tmp_path / "train.csv"
    csv_path.write_text("placeholder", encoding="utf-8")

    ones_like_calls = {"count": 0}
    real_ones_like = np.ones_like

    def _ones_like_spy(*args, **kwargs):
        ones_like_calls["count"] += 1
        return real_ones_like(*args, **kwargs)

    def _stop_dump(_obj, _file_handle):
        raise _StopAfterEncoderSave

    df = _minimal_training_df(include_target=True).copy()
    df["travel_plan_onboarding_wants"] = ["museum,cafe"] * len(df)

    monkeypatch.setattr(dtrain, "seed_everything", lambda *_: None)
    monkeypatch.setattr(dtrain, "select_dense_features", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(
        dtrain,
        "get_varlen_feature_defs",
        lambda _df, max_len: [
            ("travel_plan_onboarding_wants", "travel_plan_onboarding_wants_weights", {"museum": 1, "cafe": 2}, 3, max_len)
        ],
    )
    monkeypatch.setattr(
        dtrain,
        "parse_varlen_column",
        lambda series, _vocab, max_len: np.ones((len(series), max_len), dtype=np.int64),
    )
    monkeypatch.setattr(
        dtrain,
        "parse_weight_column",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("parse_weight_column should not be called for missing weight columns")),
    )
    monkeypatch.setattr(dtrain.np, "ones_like", _ones_like_spy)
    monkeypatch.setattr(dtrain.pd, "read_csv", lambda *_args, **_kwargs: df)
    monkeypatch.setattr(dtrain.pickle, "dump", _stop_dump)

    args = build_train_args(str(csv_path))
    with pytest.raises(_StopAfterEncoderSave):
        dtrain.train_multilabel(args)

    assert ones_like_calls["count"] >= 1


@pytest.mark.unit
def test_train_multilabel_returns_when_model_has_no_trainable_params(tmp_path, monkeypatch):
    """Verify training exits early when model exposes zero trainable parameters."""

    class _FakeParam:
        def __init__(self, requires_grad: bool):
            self.requires_grad = requires_grad

        def numel(self):
            return 1

    class _FrozenModel:
        def parameters(self):
            return [_FakeParam(requires_grad=False)]

        def named_parameters(self):
            return []

    def _fixed_split(df, test_size, random_state):
        del test_size, random_state
        return df.iloc[:-2].copy(), df.iloc[-2:].copy()

    csv_path = tmp_path / "train.csv"
    csv_path.write_text("placeholder", encoding="utf-8")

    model_dir = tmp_path / "saved_models"
    model_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(dtrain, "seed_everything", lambda *_: None)
    monkeypatch.setattr(dtrain.pd, "read_csv", lambda *_args, **_kwargs: _minimal_training_df(include_target=True))
    monkeypatch.setattr(dtrain, "select_dense_features", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(dtrain, "train_test_split", _fixed_split)
    monkeypatch.setattr(
        dtrain,
        "build_feature_columns",
        lambda **_kwargs: ([dtrain.SparseFeat("poi_category", vocabulary_size=8, embedding_dim=8)], [], ["poi_category"]),
    )
    monkeypatch.setattr(dtrain, "select_device", lambda: "cpu")
    monkeypatch.setattr(dtrain, "build_model", lambda **_kwargs: _FrozenModel())

    monkeypatch.setattr(dtrain, "MODEL_DIR_SAVED", model_dir)
    monkeypatch.setattr(dtrain, "MODEL_PATH", model_dir / "deepfm_smarttravel_multilabel.pth")
    monkeypatch.setattr(dtrain, "ENCODER_PATH", model_dir / "label_encoders_multilabel.pkl")
    monkeypatch.setattr(dtrain, "SCALER_PATH", model_dir / "dense_scaler_multilabel.pkl")
    monkeypatch.setattr(dtrain, "CONFIG_PATH", model_dir / "model_config_multilabel.pkl")

    args = build_train_args(str(csv_path))
    result = dtrain.train_multilabel(args)

    assert result is None
    assert (model_dir / "model_config_multilabel.pkl").exists()
