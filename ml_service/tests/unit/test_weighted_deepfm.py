"""Unit tests for WeightedDeepFM helper methods."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest


torch = pytest.importorskip("torch")
pytest.importorskip("deepctr_torch")

from model import weighted_deepfm as wdfm_module


pytestmark = pytest.mark.unit


def build_weighted_deepfm():
    """Create a bare WeightedDeepFM instance for helper-method tests.

    Returns
    -------
    model.weighted_deepfm.WeightedDeepFM
        Instance created via ``__new__`` with test-friendly defaults.
    """
    model = wdfm_module.WeightedDeepFM.__new__(wdfm_module.WeightedDeepFM)
    model.varlen_weight_map = {}
    model.feature_index = {}
    model.weighted_pooling = MagicMock()
    return model


def test_resolve_weights_prefers_explicit_weight_map_entry():
    """Verify _resolve_weights prefers explicit varlen_weight_map key first."""
    model = build_weighted_deepfm()
    model.varlen_weight_map = {"learned_general_wants": "learned_general_weights"}
    model.feature_index = {
        "learned_general_weights": (2, 5),
        "learned_general_wants_weights": (0, 2),
    }
    X = torch.arange(20, dtype=torch.float32).reshape(2, 10)

    resolved = model._resolve_weights("learned_general_wants", X)

    assert torch.equal(resolved, X[:, 2:5])


def test_resolve_weights_falls_back_to_default_suffix_key():
    """Verify _resolve_weights falls back to feature_name_weights pattern."""
    model = build_weighted_deepfm()
    model.feature_index = {"poi_tags_weights": (1, 4)}
    X = torch.arange(18, dtype=torch.float32).reshape(2, 9)

    resolved = model._resolve_weights("poi_tags", X)

    assert torch.equal(resolved, X[:, 1:4])


def test_resolve_weights_uses_semantic_tag_weight_pattern():
    """Verify _resolve_weights uses semantic replacement pattern for tag fields."""
    model = build_weighted_deepfm()
    model.feature_index = {"poi_tag_weights": (3, 5)}
    X = torch.arange(24, dtype=torch.float32).reshape(2, 12)

    resolved = model._resolve_weights("poi_tags", X)

    assert torch.equal(resolved, X[:, 3:5])


def test_resolve_weights_returns_none_when_key_not_found():
    """Verify _resolve_weights returns None when no candidate key exists."""
    model = build_weighted_deepfm()
    model.feature_index = {"unrelated": (0, 1)}
    X = torch.arange(10, dtype=torch.float32).reshape(1, 10)

    resolved = model._resolve_weights("learned_plan_wants", X)

    assert resolved is None


def test_apply_weighted_pooling_uses_unweighted_fallback_when_missing_weights(monkeypatch):
    """Verify _apply_weighted_pooling falls back to unweighted_mean_pool when needed."""
    model = build_weighted_deepfm()

    embeddings = torch.tensor([[[1.0, 2.0], [3.0, 4.0]]], dtype=torch.float32)
    seq_input = torch.tensor([[1, 0]], dtype=torch.int64)
    X = torch.tensor([[0.0, 0.0]], dtype=torch.float32)

    model._resolve_weights = MagicMock(return_value=None)
    fallback = torch.tensor([[1.0, 2.0]], dtype=torch.float32)
    monkeypatch.setattr(wdfm_module, "unweighted_mean_pool", lambda emb, mask: fallback)

    pooled = model._apply_weighted_pooling(embeddings, "poi_tags", seq_input, X)

    assert torch.equal(pooled, fallback)
