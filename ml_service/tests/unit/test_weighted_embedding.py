"""Unit tests for weighted embedding pooling helpers."""

from __future__ import annotations

import pytest


torch = pytest.importorskip("torch")

from model.weighted_embedding import WeightedSequencePoolingLayer, unweighted_mean_pool


pytestmark = pytest.mark.unit


def build_pool_inputs():
    """Build deterministic tensors for pooling tests.

    Returns
    -------
    tuple[torch.Tensor, torch.Tensor, torch.Tensor]
        Embedding tensor, weight tensor, and mask tensor.
    """
    embeddings = torch.tensor(
        [
            [[1.0, 1.0], [2.0, 2.0], [3.0, 3.0]],
            [[4.0, 0.0], [0.0, 4.0], [2.0, 2.0]],
        ],
        dtype=torch.float32,
    )
    weights = torch.tensor(
        [
            [1.0, 0.5, 0.0],
            [0.2, 0.8, 1.0],
        ],
        dtype=torch.float32,
    )
    seq_mask = torch.tensor(
        [
            [1.0, 1.0, 0.0],
            [1.0, 1.0, 1.0],
        ],
        dtype=torch.float32,
    )
    return embeddings, weights, seq_mask


def test_weighted_pooling_invalid_mode_raises_value_error():
    """Verify constructor rejects unsupported pooling mode."""
    with pytest.raises(ValueError):
        WeightedSequencePoolingLayer(mode="median")


def test_weighted_pooling_mean_applies_weights_and_mask():
    """Verify mean pooling uses weight and mask normalization."""
    embeddings, weights, seq_mask = build_pool_inputs()
    layer = WeightedSequencePoolingLayer(mode="mean")

    result = layer(embeddings, weights, seq_mask)

    expected = torch.tensor(
        [
            [1.3333334, 1.3333334],
            [1.4, 2.6],
        ],
        dtype=torch.float32,
    )
    assert torch.allclose(result, expected, atol=1e-5)


def test_weighted_pooling_sum_applies_weights_without_normalization():
    """Verify sum pooling applies weights without dividing by weight total."""
    embeddings, weights, seq_mask = build_pool_inputs()
    layer = WeightedSequencePoolingLayer(mode="sum")

    result = layer(embeddings, weights, seq_mask)

    expected = torch.tensor(
        [
            [2.0, 2.0],
            [2.8, 5.2],
        ],
        dtype=torch.float32,
    )
    assert torch.allclose(result, expected, atol=1e-5)


def test_unweighted_mean_pool_respects_padding_mask():
    """Verify unweighted pooling excludes padded sequence positions."""
    embeddings = torch.tensor(
        [
            [[1.0, 3.0], [3.0, 5.0], [9.0, 9.0]],
            [[2.0, 2.0], [8.0, 8.0], [7.0, 7.0]],
        ],
        dtype=torch.float32,
    )
    mask = torch.tensor(
        [
            [1.0, 1.0, 0.0],
            [1.0, 0.0, 0.0],
        ],
        dtype=torch.float32,
    )

    pooled = unweighted_mean_pool(embeddings, mask)

    expected = torch.tensor(
        [
            [2.0, 4.0],
            [2.0, 2.0],
        ],
        dtype=torch.float32,
    )
    assert torch.allclose(pooled, expected, atol=1e-5)
