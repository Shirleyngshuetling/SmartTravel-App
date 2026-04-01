"""Unit tests for DeepFM predictor behavior."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
import pytest


pytestmark = pytest.mark.unit


def build_predictor(
    module,
    *,
    single_prediction: float = 4.2,
    batch_predictions: list[float] | None = None,
    has_varlen: bool = True,
):
    """Create a DeepFMPredictor instance with mocked internals.

    Parameters
    ----------
    module : types.ModuleType
        Imported model.deepfm_predict module.
    single_prediction : float, optional
        Prediction value used by predict_score tests.
    batch_predictions : list[float] | None, optional
        Per-row predictions used by rank_candidates tests.
    has_varlen : bool, optional
        Whether to configure loader as VarLen mode.

    Returns
    -------
    model.deepfm_predict.DeepFMPredictor
        Predictor instance with mocked loader and encoder.
    """
    predictor = module.DeepFMPredictor.__new__(module.DeepFMPredictor)

    def _predict(model_input, batch_size=None):
        if batch_size is None:
            return np.array([single_prediction], dtype=np.float32)

        first_value = next(iter(model_input.values()))
        n_rows = len(first_value)
        if batch_predictions is None:
            return np.full(n_rows, single_prediction, dtype=np.float32)
        return np.array(batch_predictions, dtype=np.float32)

    model = MagicMock()
    model.predict.side_effect = _predict

    loader = SimpleNamespace(
        model=model,
        has_varlen=has_varlen,
        wants_features=["wants_museum", "wants_cafe"],
        tag_features=["tag_museum", "tag_park"],
    )

    def _encode_batch(model_features_df: pd.DataFrame):
        n_rows = len(model_features_df)
        model_input = {"user_id": np.arange(n_rows, dtype=np.int64)}
        return model_features_df.copy(), model_input

    encoder = MagicMock()
    encoder.encode_single.return_value = {"user_id": np.array([1], dtype=np.int64)}
    encoder.encode_batch.side_effect = _encode_batch

    predictor.loader = loader
    predictor.encoder = encoder
    return predictor


def test_predict_score_clips_values_to_max_rating(import_deepfm_module):
    """Verify predict_score clips values above 5.0."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, single_prediction=9.8)

    result = predictor.predict_score({"user_id": "u1", "osm_id": "123"})

    assert result == 5.0


def test_predict_score_uses_fallback_for_non_finite_output(import_deepfm_module):
    """Verify predict_score returns 3.0 for non-finite model output."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, single_prediction=np.nan)

    result = predictor.predict_score({"user_id": "u1", "osm_id": "123"})

    assert result == 3.0


def test_rank_candidates_returns_sorted_top_k_results(import_deepfm_module):
    """Verify rank_candidates sorts descending and renames osm_id to place_id."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, batch_predictions=[2.4, 4.8, 3.1])

    candidates = pd.DataFrame(
        {
            "osm_id": ["123", "456", "789"],
            "name": ["Tower Bridge", "Big Ben", "British Museum"],
            "category": ["attraction", "attraction", "museum"],
            "city": ["London", "London", "London"],
            "poi_tags": ["bridge", "historic", "museum"],
            "poi_cuisines": ["", "", ""],
        }
    )

    results = predictor.rank_candidates(
        user_info={"age": 30},
        candidates_df=candidates,
        context={"season": "spring"},
        top_k=2,
        compute_tag_matching=False,
    )

    assert len(results) == 2
    assert results[0]["place_id"] == "456"
    assert results[1]["place_id"] == "789"
    assert "osm_id" not in results[0]

    encoded_df = predictor.encoder.encode_batch.call_args.args[0]
    assert set(encoded_df["user_id"]) == {"unknown"}
    assert set(encoded_df["season"]) == {"spring"}


def test_rank_candidates_computes_matching_features_when_missing(import_deepfm_module):
    """Verify rank_candidates computes tag matching when the feature is absent."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, batch_predictions=[4.1])

    candidates = pd.DataFrame(
        {
            "osm_id": ["123"],
            "name": ["Tower Bridge"],
            "category": ["attraction"],
            "city": ["London"],
            "poi_tags": ["bridge"],
            "poi_cuisines": [""],
        }
    )

    with patch.object(
        module,
        "compute_tag_matching_features",
        side_effect=lambda df, _loader: df.assign(tag_match_ratio=0.2),
    ) as match_mock:
        predictor.rank_candidates(
            user_info={"user_id": "u1"},
            candidates_df=candidates,
            top_k=1,
            compute_tag_matching=True,
        )

    assert match_mock.call_count == 1


def test_rank_candidates_skips_matching_when_feature_exists(import_deepfm_module):
    """Verify rank_candidates skips matching computation when already present."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, batch_predictions=[4.1])

    candidates = pd.DataFrame(
        {
            "osm_id": ["123"],
            "name": ["Tower Bridge"],
            "category": ["attraction"],
            "city": ["London"],
            "tag_match_ratio": [0.9],
        }
    )

    with patch.object(module, "compute_tag_matching_features") as match_mock:
        predictor.rank_candidates(
            user_info={"user_id": "u1"},
            candidates_df=candidates,
            top_k=1,
            compute_tag_matching=True,
        )

    assert match_mock.call_count == 0


def test_explain_prediction_uses_varlen_fallback(import_deepfm_module):
    """Verify explain_prediction falls back to learned_general_wants."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, has_varlen=True)
    predictor.predict_score = MagicMock(return_value=4.4)

    explanation = predictor.explain_prediction(
        user_info={
            "travel_plan_onboarding_wants": "",
            "learned_general_wants": "museum|cafe",
        },
        place_info={
            "name": "City Museum",
            "category": "museum",
            "poi_tags": "museum|historic",
            "poi_cuisines": "",
        },
    )

    assert explanation["predicted_rating"] == 4.4
    assert set(explanation["matching_tags"]) == {"museum"}
    assert explanation["tag_match_ratio"] == 0.5


def test_explain_prediction_legacy_mode_uses_binary_features(import_deepfm_module):
    """Verify explain_prediction uses wants_/tag_ fields in legacy mode."""
    module = import_deepfm_module("model.deepfm_predict")
    predictor = build_predictor(module, has_varlen=False)
    predictor.predict_score = MagicMock(return_value=4.1)
    predictor.loader.wants_features = ["wants_museum", "wants_cafe"]
    predictor.loader.tag_features = ["tag_museum", "tag_park"]

    explanation = predictor.explain_prediction(
        user_info={"wants_museum": 1, "wants_cafe": 0},
        place_info={"tag_museum": 1, "tag_park": 0, "name": "Museum"},
    )

    assert explanation["user_wants"] == ["museum"]
    assert explanation["place_tags"] == ["museum"]
    assert explanation["matching_tags"] == ["museum"]
