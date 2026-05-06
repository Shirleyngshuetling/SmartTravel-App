"""Unit tests for DeepFM feature encoding helpers."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock

import numpy as np
import pandas as pd
import pytest


pytestmark = pytest.mark.unit


def make_loader(*, has_varlen: bool = False):
    """Build a minimal ModelLoader-like object for encoder tests.

    Parameters
    ----------
    has_varlen : bool, optional
        Whether to configure loader with VarLen feature definitions.

    Returns
    -------
    types.SimpleNamespace
        Lightweight object exposing loader attributes used by FeatureEncoder.
    """
    scaler = MagicMock()
    scaler.transform.side_effect = lambda values: np.asarray(values, dtype=np.float32)

    city_encoder = SimpleNamespace(classes_=np.array(["London", "Paris"]))

    varlen_defs = []
    feature_names = [
        "city",
        "wants_cafe",
        "hour",
        "temperature",
        "poi_popularity_score",
        "tag_match_ratio",
    ]

    if has_varlen:
        varlen_defs = [
            {
                "field": "travel_plan_onboarding_wants",
                "weight_field": "travel_plan_onboarding_wants_weights",
                "max_len": 3,
                "vocab_size": 8,
            }
        ]
        feature_names.extend(["travel_plan_onboarding_wants", "travel_plan_onboarding_wants_weights"])

    return SimpleNamespace(
        base_sparse_features=["city"],
        label_encoders={"city": city_encoder},
        has_varlen=has_varlen,
        binary_features=["wants_cafe"],
        dense_features=["hour", "temperature", "poi_popularity_score", "tag_match_ratio"],
        engineered_match_features=["tag_match_ratio"],
        match_feature_weight=2.0,
        varlen_feature_defs=varlen_defs,
        feature_names=feature_names,
        scaler=scaler,
        get_varlen_vocab=lambda _field: {"museum": 1, "cafe": 2, "park": 3},
    )


def test_encode_single_handles_defaults_scaling_and_binary(import_deepfm_module):
    """Verify encode_single fills defaults and clips binary features."""
    module = import_deepfm_module("model.deepfm.feature_encoder")
    loader = make_loader(has_varlen=False)
    encoder = module.FeatureEncoder(loader)

    model_input = encoder.encode_single(
        {
            "city": "Paris",
            "wants_cafe": 2,
            "temperature": "18.5",
            "tag_match_ratio": 0.4,
        }
    )

    assert model_input["city"][0] == 1
    assert model_input["wants_cafe"][0] == 1.0
    assert model_input["hour"][0] == 14.0
    assert model_input["poi_popularity_score"][0] == 0.5
    assert model_input["tag_match_ratio"][0] == pytest.approx(0.8)


def test_encode_sparse_maps_unknown_values_to_zero(import_deepfm_module):
    """Verify sparse encoding maps unknown labels to index zero."""
    module = import_deepfm_module("model.deepfm.feature_encoder")
    loader = make_loader(has_varlen=False)
    encoder = module.FeatureEncoder(loader)

    encoded = encoder._encode_sparse(pd.DataFrame({"city": ["UnknownCity"]}))

    assert encoded["city"].iloc[0] == 0


def test_parse_varlen_field_single_row_uses_weights(import_deepfm_module):
    """Verify single-row VarLen parsing reads explicit weights."""
    module = import_deepfm_module("model.deepfm.feature_encoder")
    loader = make_loader(has_varlen=True)
    encoder = module.FeatureEncoder(loader)

    idx_arr, wt_arr = encoder._parse_varlen_field(
        data=pd.DataFrame([{}]),
        row_dict={
            "travel_plan_onboarding_wants": "museum|cafe|unknown",
            "travel_plan_onboarding_wants_weights": "0.7|0.4|1.0",
        },
        field_name="travel_plan_onboarding_wants",
        n_samples=1,
    )

    assert idx_arr.tolist() == [[1, 2, 0]]
    assert np.allclose(wt_arr, [[0.7, 0.4, 0.0]])


def test_parse_varlen_field_batch_defaults_weights_to_one(import_deepfm_module):
    """Verify batch VarLen parsing defaults missing weights to one."""
    module = import_deepfm_module("model.deepfm.feature_encoder")
    loader = make_loader(has_varlen=True)
    encoder = module.FeatureEncoder(loader)

    idx_arr, wt_arr = encoder._parse_varlen_field(
        data=pd.DataFrame(
            {
                "travel_plan_onboarding_wants": ["museum|cafe", "cafe"],
            }
        ),
        row_dict={},
        field_name="travel_plan_onboarding_wants",
        n_samples=2,
    )

    assert idx_arr.tolist() == [[1, 2, 0], [2, 0, 0]]
    assert np.allclose(wt_arr, [[1.0, 1.0, 0.0], [1.0, 0.0, 0.0]])


def test_encode_batch_returns_model_input_for_all_rows(import_deepfm_module):
    """Verify encode_batch returns encoded frame and model input arrays."""
    module = import_deepfm_module("model.deepfm.feature_encoder")
    loader = make_loader(has_varlen=False)
    encoder = module.FeatureEncoder(loader)

    encoded_df, model_input = encoder.encode_batch(
        pd.DataFrame(
            {
                "city": ["London", "Paris"],
                "temperature": [10.0, 20.0],
            }
        )
    )

    assert len(encoded_df) == 2
    assert "hour" in encoded_df.columns
    assert set(model_input) >= {"city", "hour", "temperature"}
    assert model_input["city"].dtype == np.int64
