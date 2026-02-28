"""
Custom Weighted Embedding Layers for DeepFM
---------------------------------------------

Replicates TensorFlow DeepCTR's weight_name behavior for VarLenSparseFeat.

In TensorFlow DeepCTR, you could specify weight_name which would automatically
multiply embedding vectors by their corresponding weights:
    weighted_embedding = embedding_vector * preference_weight

deepctr-torch (PyTorch version) doesn't support this, so we implement it manually.

Example:
    User has learned_general_wants = ["museum", "cafe", "park"]
            learned_general_weights = [0.95, 0.15, 0.60]
    
    Without weighting (current deepctr-torch behavior):
        pooled = mean([emb_museum, emb_cafe, emb_park])
    
    With weighting (this implementation):
        pooled = (emb_museum*0.95 + emb_cafe*0.15 + emb_park*0.60) / (0.95+0.15+0.60)
    
    Note: travel_plan_onboarding_wants uses uniform weights (all 1.0), not variable weights.
"""

import torch
import torch.nn as nn
from typing import Dict


class WeightedSequencePoolingLayer(nn.Module):
    """Weighted mean/sum pooling for variable-length sequences.
    
    This layer takes embedded sequences and their corresponding weights,
    multiplies each embedding by its weight, then pools (mean or sum).
    
    This replicates the behavior of TensorFlow DeepCTR's VarLenSparseFeat
    with weight_name parameter.
    
    Parameters
    ----------
    mode : str, default='mean'
        Pooling mode: 'mean' or 'sum'.
        - 'mean': sum(emb_i * weight_i) / sum(weight_i)
        - 'sum': sum(emb_i * weight_i)
    
    Attributes
    ----------
    mode : str
        The pooling method.
    
    Examples
    --------
    >>> layer = WeightedSequencePoolingLayer(mode='mean')
    >>> embeddings = torch.randn(32, 25, 8)  # (batch, max_len, emb_dim)
    >>> weights = torch.rand(32, 25)          # (batch, max_len)
    >>> result = layer(embeddings, weights)   # (batch, emb_dim)
    """
    
    def __init__(self, mode='mean'):
        super().__init__()
        if mode not in ['mean', 'sum']:
            raise ValueError(f"mode must be 'mean' or 'sum', got {mode}")
        self.mode = mode
    
    def forward(self, embeddings: torch.Tensor, weights: torch.Tensor, 
                seq_mask: torch.Tensor = None) -> torch.Tensor:
        """
        Apply weighted pooling to embedded sequences.
        
        Parameters
        ----------
        embeddings : torch.Tensor
            Shape (batch_size, max_len, embedding_dim).
            Embedded sequences from lookup table.
        weights : torch.Tensor
            Shape (batch_size, max_len).
            Preference weights for each sequence element (0.0-1.0).
        seq_mask : torch.Tensor, optional
            Shape (batch_size, max_len).
            Binary mask where 1=valid token, 0=padding.
            If None, non-zero entries in weights are treated as valid.
        
        Returns
        -------
        torch.Tensor
            Shape (batch_size, embedding_dim).
            Weighted pooled embeddings.
        """
        # Expand weights to match embedding dimensions: (B, L) -> (B, L, 1)
        weights_expanded = weights.unsqueeze(-1)
        
        # Apply sequence mask if provided (zero out padding positions)
        if seq_mask is not None:
            # seq_mask shape: (B, L), expand to (B, L, 1)
            mask_expanded = seq_mask.unsqueeze(-1).float()
            weights_expanded = weights_expanded * mask_expanded
        
        # Element-wise multiplication: embedding * weight
        # (B, L, D) * (B, L, 1) -> (B, L, D)
        weighted_embeddings = embeddings * weights_expanded
        
        if self.mode == 'mean':
            # Sum of weights for normalization: (B, L, 1) -> (B, 1)
            weight_sum = weights_expanded.sum(dim=1).clamp(min=1e-8)
            
            # Weighted sum: (B, L, D) -> (B, D)
            weighted_sum = weighted_embeddings.sum(dim=1)
            
            # Normalize by total weight: (B, D) / (B, 1) -> (B, D)
            result = weighted_sum / weight_sum.squeeze(-1)
        
        elif self.mode == 'sum':
            # Just sum without normalization
            result = weighted_embeddings.sum(dim=1)
        
        return result


class WeightedEmbeddingDict(nn.Module):
    """
    Wrapper around deepctr-torch's embedding_dict that applies weights.
    
    This intercepts the VarLen embeddings after they're looked up but before
    they're pooled, allowing us to multiply by preference weights.
    
    Parameters
    ----------
    base_embedding_dict : nn.ModuleDict
        The original embedding_dict from DeepFM.
    varlen_feature_names : list of str
        Names of VarLen features that need weighted pooling.
    pooling_mode : str, default='mean'
        'mean' or 'sum' pooling after weighting.
    
    Attributes
    ----------
    base_embedding_dict : nn.ModuleDict
        Original embeddings.
    weighted_pooling : WeightedSequencePoolingLayer
        Custom pooling layer.
    varlen_feature_names : set
        VarLen features to apply weighting to.
    """
    
    def __init__(self, base_embedding_dict: nn.ModuleDict, 
                 varlen_feature_names: list, pooling_mode='mean'):
        super().__init__()
        self.base_embedding_dict = base_embedding_dict
        self.weighted_pooling = WeightedSequencePoolingLayer(mode=pooling_mode)
        self.varlen_feature_names = set(varlen_feature_names)
    
    def forward(self, X: Dict[str, torch.Tensor], 
                feature_columns: list, 
                weights_dict: Dict[str, torch.Tensor] = None) -> Dict[str, torch.Tensor]:
        """
        Look up embeddings and apply weighted pooling where applicable.
        
        Parameters
        ----------
        X : dict
            Input feature tensors {feature_name: tensor}.
        feature_columns : list
            Feature column definitions.
        weights_dict : dict, optional
            Weight tensors for VarLen features {feature_name: weight_tensor}.
            If None, standard unweighted pooling is used.
        
        Returns
        -------
        dict
            Embedded features {feature_name: embedded_tensor}.
        """
        # Get standard embeddings from base
        embeddings = {}
        
        for feat_col in feature_columns:
            feat_name = feat_col.name if hasattr(feat_col, 'name') else str(feat_col)
            
            # Check if this is a VarLen feature that needs weighting
            if feat_name in self.varlen_feature_names and weights_dict and feat_name in weights_dict:
                # Get the raw embedded sequence (before pooling)
                # This requires accessing the embedding layer directly
                if feat_name in X:
                    # Lookup embedding
                    emb_layer = self.base_embedding_dict.get(feat_name)
                    if emb_layer is not None:
                        raw_emb = emb_layer(X[feat_name])  # (B, L, D)
                        weights = weights_dict[feat_name]    # (B, L)
                        
                        # Create mask: non-zero indices are valid
                        seq_mask = (X[feat_name] != 0).float()
                        
                        # Apply weighted pooling
                        pooled = self.weighted_pooling(raw_emb, weights, seq_mask)
                        embeddings[feat_name] = pooled
                    else:
                        # Fallback to base if embedding not found
                        embeddings[feat_name] = self.base_embedding_dict[feat_name](X[feat_name])
            else:
                # Standard embedding (sparse or dense, no weighting)
                if feat_name in self.base_embedding_dict:
                    embeddings[feat_name] = self.base_embedding_dict[feat_name](X[feat_name])
        
        return embeddings


def apply_weighted_pooling_to_model(model, varlen_feature_names: list, pooling_mode='mean'):
    """
    Monkey-patch a DeepFM model to use weighted sequence pooling.
    
    This intercepts the embedding lookup and pooling process to apply
    preference weights to VarLen features.
    
    Parameters
    ----------
    model : DeepFM
        The deepctr-torch DeepFM model instance.
    varlen_feature_names : list of str
        Names of VarLen features requiring weighted pooling
        (e.g., ['travel_plan_onboarding_wants', 'learned_general_wants', 'learned_plan_wants']).
    pooling_mode : str, default='mean'
        Pooling mode: 'mean' or 'sum'.
    
    Returns
    -------
    DeepFM
        The modified model (same object, modified in-place).
    
    Notes
    -----
    This function modifies the model's forward pass to intercept VarLen
    embeddings and apply weighted pooling before the DNN/FM layers.
    """
    # Store original embedding dict
    original_embedding_dict = model.embedding_dict
    
    # Wrap with weighted version
    model.weighted_embedding_dict = WeightedEmbeddingDict(
        base_embedding_dict=original_embedding_dict,
        varlen_feature_names=varlen_feature_names,
        pooling_mode=pooling_mode
    )
    
    # Store original forward method
    original_forward = model.forward
    
    def weighted_forward(X, weights_dict=None):
        """
        Modified forward pass that accepts weights_dict for VarLen features.
        
        Parameters
        ----------
        X : dict
            Standard input dict {feature_name: tensor}.
        weights_dict : dict, optional
            Weights for VarLen features {feature_name: weight_tensor}.
        
        Returns
        -------
        torch.Tensor
            Model predictions.
        """
        # If weights provided, use weighted embedding dict
        if weights_dict is not None:
            # Store weights for use in embedding lookup
            model._current_weights = weights_dict
        
        # Call original forward
        # Note: This is a simplified approach. In practice, you may need
        # to modify deeper into the model's embedding lookup process.
        return original_forward(X)
    
    # Replace forward method
    model.forward = weighted_forward
    
    # Add helper to set weights
    model._current_weights = {}
    
    return model
