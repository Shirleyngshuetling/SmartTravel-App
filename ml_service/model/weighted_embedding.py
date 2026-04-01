"""Custom Weighted Embedding Layers for DeepFM.

Replicates TensorFlow DeepCTR's ``weight_name`` behavior for VarLenSparseFeat.

In TensorFlow DeepCTR, you could specify ``weight_name`` which would automatically
multiply embedding vectors by their corresponding weights::

    weighted_embedding = embedding_vector * preference_weight

deepctr-torch (PyTorch version) doesn't support this, so we implement it manually.

Example
-------
User has::

    learned_general_wants = ["museum", "cafe", "park"]
    learned_general_weights = [0.95, 0.15, 0.60]

Without weighting (current deepctr-torch behavior)::

    pooled = mean([emb_museum, emb_cafe, emb_park])

With weighting (this implementation)::

    pooled = (emb_museum*0.95 + emb_cafe*0.15 + emb_park*0.60) / (0.95+0.15+0.60)

Note: ``travel_plan_onboarding_wants`` uses uniform weights (all 1.0), not variable weights.
"""

import torch
import torch.nn as nn
import torch
import torch.nn as nn
from typing import Dict, Optional

# Minimum weight sum to avoid division by zero in mean pooling.
_EPSILON = 1e-8


class WeightedSequencePoolingLayer(nn.Module):
    """Weighted mean/sum pooling for variable-length sequences.

    This layer takes embedded sequences and their corresponding weights,
    multiplies each embedding by its weight, then pools (mean or sum).

    This replicates the behavior of TensorFlow DeepCTR's VarLenSparseFeat
    with ``weight_name`` parameter.

    Parameters
    ----------
    mode : str, default='mean'
        Pooling mode:
        - ``'mean'``: ``sum(emb_i * weight_i) / sum(weight_i)``
        - ``'sum'``: ``sum(emb_i * weight_i)``

    Examples
    --------
    >>> layer = WeightedSequencePoolingLayer(mode='mean')
    >>> embeddings = torch.randn(32, 25, 8)  # (batch, max_len, emb_dim)
    >>> weights = torch.rand(32, 25)          # (batch, max_len)
    >>> result = layer(embeddings, weights)   # (batch, emb_dim)
    """

    def __init__(self, mode: str = 'mean'):
        super().__init__()
        if mode not in ('mean', 'sum'):
            raise ValueError(f"mode must be 'mean' or 'sum', got {mode}")
        self.mode = mode

    def forward(
        self,
        embeddings: torch.Tensor,
        weights: torch.Tensor,
        seq_mask: torch.Tensor | None = None,
    ) -> torch.Tensor:
        """Apply weighted pooling to embedded sequences.

        Parameters
        ----------
        embeddings : torch.Tensor
            Shape ``(batch_size, max_len, embedding_dim)``.
            Embedded sequences from lookup table.
        weights : torch.Tensor
            Shape ``(batch_size, max_len)``.
            Preference weights for each sequence element (0.0-1.0).
        seq_mask : torch.Tensor, optional
            Shape ``(batch_size, max_len)``.
            Binary mask where 1=valid token, 0=padding.
            If None, non-zero entries in weights are treated as valid.

        Returns
        -------
        torch.Tensor
            Shape ``(batch_size, embedding_dim)``.
            Weighted pooled embeddings.
        """
        # Expand weights to match embedding dimensions: (B, L) -> (B, L, 1)
        weights_expanded = weights.unsqueeze(-1)

        # Apply sequence mask if provided (zero out padding positions)
        if seq_mask is not None:
            mask_expanded = seq_mask.unsqueeze(-1).float()
            weights_expanded = weights_expanded * mask_expanded

        # Element-wise multiplication: embedding * weight
        # (B, L, D) * (B, L, 1) -> (B, L, D)
        weighted_embeddings = embeddings * weights_expanded

        if self.mode == 'mean':
            # Sum of weights for normalization: (B, L, 1) -> (B, 1)
            weight_sum = weights_expanded.sum(dim=1).clamp(min=_EPSILON)
            # Weighted sum: (B, L, D) -> (B, D)
            weighted_sum = weighted_embeddings.sum(dim=1)
            # Normalize by total weight: (B, D) / (B, 1) -> (B, D)
            result = weighted_sum / weight_sum
        else:
            # 'sum' mode: just sum without normalization
            result = weighted_embeddings.sum(dim=1)

        return result


def unweighted_mean_pool(
    embeddings: torch.Tensor,
    seq_mask: torch.Tensor,
) -> torch.Tensor:
    """Standard mean pooling for VarLen embeddings without weights.

    Used as a fallback when no preference weights are available for a
    VarLen feature (e.g. ``travel_plan_onboarding_wants`` uses uniform weights).

    Parameters
    ----------
    embeddings : torch.Tensor
        Shape ``(batch, max_len, emb_dim)``.
    seq_mask : torch.Tensor
        Shape ``(batch, max_len)``. Binary mask (1=valid, 0=padding).

    Returns
    -------
    torch.Tensor
        Shape ``(batch, emb_dim)``.
    """
    mask_expanded = seq_mask.unsqueeze(-1).float()
    masked_emb = embeddings * mask_expanded
    sum_emb = masked_emb.sum(dim=1)
    count = mask_expanded.sum(dim=1).clamp(min=1.0)
    return sum_emb / count
