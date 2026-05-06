"""Unit tests for DeepFM model loader helpers."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock

import numpy as np
import pytest


pytestmark = pytest.mark.unit


def make_loader_instance(model_loader_module):
    """Create a ModelLoader instance without running its heavy constructor.

    Parameters
    ----------
    model_loader_module : types.ModuleType
        Imported model.deepfm.model_loader module.

    Returns
    -------
    model.deepfm.model_loader.ModelLoader
        Bare ModelLoader instance that can be configured for unit tests.
    """
    return model_loader_module.ModelLoader.__new__(model_loader_module.ModelLoader)


def test_get_varlen_vocab_switches_between_vocab_maps(import_deepfm_module):
    """Verify get_varlen_vocab returns the correct vocabulary mapping."""
    module = import_deepfm_module("model.deepfm.model_loader")
    loader = make_loader_instance(module)
    loader.wants_vocab = {"museum": 1}
    loader.cuisine_vocab = {"sushi": 2}

    assert loader.get_varlen_vocab("poi_cuisines") == {"sushi": 2}
    assert loader.get_varlen_vocab("travel_plan_onboarding_wants") == {"museum": 1}


def test_reconcile_vocab_sizes_uses_checkpoint_shapes(import_deepfm_module, monkeypatch):
    """Verify vocab sizes and hidden units are reconciled from checkpoint tensors."""
    module = import_deepfm_module("model.deepfm.model_loader")
    loader = make_loader_instance(module)

    loader.base_sparse_features = ["user_id"]
    loader.vocab_sizes = {"user_id": 3}

    checkpoint = {
        "embedding_dict.user_id.weight": np.zeros((7, 8), dtype=np.float32),
        "dnn.linears.0.weight": np.zeros((256, 64), dtype=np.float32),
        "dnn.linears.1.weight": np.zeros((128, 256), dtype=np.float32),
    }

    monkeypatch.setattr(module, "MODEL_PATH", SimpleNamespace(exists=lambda: True))
    monkeypatch.setattr(module.torch, "load", lambda *args, **kwargs: checkpoint)

    loader._reconcile_vocab_sizes()

    assert loader.vocab_sizes["user_id"] == 7
    assert loader.dnn_hidden_units == (256, 128)


def test_build_feature_columns_non_varlen_includes_binary_and_dense(import_deepfm_module):
    """Verify non-VarLen mode adds binary and dense feature columns."""
    module = import_deepfm_module("model.deepfm.model_loader")
    loader = make_loader_instance(module)

    loader.base_sparse_features = ["user_id"]
    loader.vocab_sizes = {"user_id": 10}
    loader.embedding_dim = 8
    loader.has_varlen = False
    loader.varlen_feature_defs = []
    loader.binary_features = ["wants_cafe"]
    loader.dense_features = ["temperature"]

    all_cols, fixlen_cols, varlen_cols = loader._build_feature_columns()

    assert len(varlen_cols) == 0
    assert len(all_cols) == len(fixlen_cols)
    assert any(col.name == "wants_cafe" for col in fixlen_cols)
    assert any(col.name == "temperature" for col in fixlen_cols)


def test_build_feature_columns_varlen_adds_varlen_features(import_deepfm_module):
    """Verify VarLen mode adds VarLenSparseFeat definitions."""
    module = import_deepfm_module("model.deepfm.model_loader")
    loader = make_loader_instance(module)

    loader.base_sparse_features = ["user_id"]
    loader.vocab_sizes = {"user_id": 10}
    loader.embedding_dim = 8
    loader.has_varlen = True
    loader.varlen_feature_defs = [
        {
            "field": "poi_tags",
            "weight_field": "poi_tag_weights",
            "vocab_size": 30,
            "max_len": 6,
        }
    ]
    loader.binary_features = ["wants_cafe"]
    loader.dense_features = ["temperature"]

    all_cols, fixlen_cols, varlen_cols = loader._build_feature_columns()

    assert len(varlen_cols) == 1
    assert varlen_cols[0].name == "poi_tags"
    assert len(all_cols) == len(fixlen_cols) + len(varlen_cols)


def test_load_model_uses_weighted_deepfm_for_varlen(import_deepfm_module, monkeypatch):
    """Verify _load_model selects WeightedDeepFM when VarLen features exist."""
    module = import_deepfm_module("model.deepfm.model_loader")
    loader = make_loader_instance(module)

    loader.has_varlen = True
    loader.varlen_feature_columns = [SimpleNamespace(name="poi_tags")]
    loader.varlen_feature_defs = [{"field": "poi_tags", "weight_field": "poi_tag_weights"}]
    loader.all_feature_columns = []
    loader.device = "cpu"
    loader.dnn_hidden_units = (128, 64)

    model_instance = MagicMock()
    weighted_ctor = MagicMock(return_value=model_instance)
    deepfm_ctor = MagicMock(return_value=MagicMock())

    monkeypatch.setattr(module, "MODEL_PATH", SimpleNamespace(exists=lambda: True))
    monkeypatch.setattr(module, "WeightedDeepFM", weighted_ctor)
    monkeypatch.setattr(module, "DeepFM", deepfm_ctor)
    monkeypatch.setattr(module.torch, "load", lambda *args, **kwargs: {"weights": 1})

    model = loader._load_model()

    assert model is model_instance
    assert weighted_ctor.call_count == 1
    assert deepfm_ctor.call_count == 0
    assert model_instance.load_state_dict.call_count == 1
    assert model_instance.eval.call_count == 1


def test_load_model_raises_when_checkpoint_missing(import_deepfm_module, monkeypatch):
    """Verify _load_model raises FileNotFoundError when model file is missing."""
    module = import_deepfm_module("model.deepfm.model_loader")
    loader = make_loader_instance(module)

    monkeypatch.setattr(module, "MODEL_PATH", SimpleNamespace(exists=lambda: False))

    with pytest.raises(FileNotFoundError):
        loader._load_model()
