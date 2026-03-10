"""
Custom WeightedDeepFM Model
----------------------------

Extends deepctr-torch's DeepFM to support dynamically weighted VarLen embeddings.

This architecture explicitly multiplies multi-hot sequence embeddings by their 
corresponding continuous preference strengths (0.0-1.0) before pooling:
    e.g., learned_general_wants = ["museum", "cafe"] with weights [0.95, 0.15]
    Result: (museum_emb * 0.95 + cafe_emb * 0.15) / (0.95 + 0.15)

Note: travel_plan_onboarding_wants uses uniform weights (all 1.0), not variable weights.

IMPLEMENTATION MECHANICS:
1. Tensor Slicing Extraction: 
   During the fit() step, deepctr-torch flattens the input dictionary into a 
   single 2D tensor (X). This model uses `self.feature_index` to slice both 
   the token indices and the preference weights back out of X dynamically.
   
2. FM Compatibility (No Custom Forward):
   The model overrides `input_from_feature_columns()` but intentionally does 
   NOT override `forward()`. It returns separate lists of tensors shaped 
   (Batch, 1, Dim). The parent DeepFM.forward() takes these lists and routes 
   them perfectly to the Factorization Machine for pairwise interactions.

3. Automatic Weight Resolution:
   Weights are extracted from the flattened tensor by matching column names.
   It checks `varlen_weight_map`, exact "{feat}_weights" suffixes, and semantic 
   patterns, falling back to unweighted mean pooling if no weights exist.

Usage:
    model = WeightedDeepFM(
        linear_feature_columns=all_columns,
        dnn_feature_columns=all_columns,
        varlen_feature_names=['travel_plan_onboarding_wants', 'learned_general_wants', 'learned_plan_wants'],
        varlen_weight_map={
            'learned_general_wants': 'learned_general_weights',
            'learned_plan_wants': 'learned_plan_weights',
        },  # travel_plan_onboarding_wants has uniform weights
    )

    # Weights are placed directly into the standard input dictionary
    model_input = {
        'travel_plan_onboarding_wants': tag_indices_array,      # Uniform weights (all 1.0)
        'travel_plan_onboarding_wants_weights': uniform_weights_array,
        'learned_general_wants': learned_general_indices_array,
        'learned_general_weights': general_weights_array,
        'learned_plan_wants': learned_plan_indices_array,
        'learned_plan_weights': plan_weights_array,
    }
    model.fit(model_input, y_labels)
"""

import torch
import torch.nn as nn
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import combined_dnn_input, SparseFeat, VarLenSparseFeat
from .weighted_embedding import WeightedSequencePoolingLayer


class WeightedDeepFM(DeepFM):
    """
    DeepFM with weighted VarLen sequence pooling.
    
    Extends the standard DeepFM to multiply VarLen embeddings by their
    corresponding preference weights before pooling.
    
    Parameters
    ----------
    linear_feature_columns : list
        Feature columns for linear part.
    dnn_feature_columns : list
        Feature columns for DNN part.
    varlen_feature_names : list of str
        Names of VarLen features that have associated weights
        (e.g., ['travel_plan_onboarding_wants', 'learned_general_wants', 'learned_plan_wants']).
    use_fm : bool, default=True
        Whether to use factorization machine.
    dnn_hidden_units : tuple, default=(256, 128)
        Hidden layer sizes for DNN.
    l2_reg_linear : float, default=1e-5
        L2 regularization for linear part.
    l2_reg_embedding : float, default=1e-5
        L2 regularization for embeddings.
    l2_reg_dnn : float, default=0
        L2 regularization for DNN.
    init_std : float, default=0.0001
        Std for weight initialization.
    seed : int, default=1024
        Random seed.
    dnn_dropout : float, default=0
        Dropout rate for DNN.
    dnn_activation : str, default='relu'
        Activation function for DNN.
    task : str, default='binary'
        'binary', 'regression', or 'multiclass'.
    device : str, default='cpu'
        'cpu' or 'cuda:0'.
    gpus : list, optional
        List of GPU IDs.
    
    Attributes
    ----------
    varlen_feature_names : set
        Set of VarLen feature names requiring weighted pooling.
    weighted_pooling : WeightedSequencePoolingLayer
        Custom pooling layer for applying weights.
    weights_dict : dict
        Current batch's weight tensors {feature_name: weights}.
    """
    
    def __init__(self, linear_feature_columns, dnn_feature_columns,
                 varlen_feature_names=None,
                 varlen_weight_map=None,
                 use_fm=True,
                 dnn_hidden_units=(256, 128),
                 l2_reg_linear=1e-5,
                 l2_reg_embedding=1e-5,
                 l2_reg_dnn=0,
                 init_std=0.0001,
                 seed=1024,
                 dnn_dropout=0,
                 dnn_activation='relu',
                 task='binary',
                 device='cpu',
                 gpus=None):
        
        # Initialize parent DeepFM
        super().__init__(
            linear_feature_columns=linear_feature_columns,
            dnn_feature_columns=dnn_feature_columns,
            use_fm=use_fm,
            dnn_hidden_units=dnn_hidden_units,
            l2_reg_linear=l2_reg_linear,
            l2_reg_embedding=l2_reg_embedding,
            l2_reg_dnn=l2_reg_dnn,
            init_std=init_std,
            seed=seed,
            dnn_dropout=dnn_dropout,
            dnn_activation=dnn_activation,
            task=task,
            device=device,
            gpus=gpus
        )
        
        # Store VarLen feature names that need weighted pooling
        self.varlen_feature_names = set(varlen_feature_names or [])
        
        # Store mapping from feature name to weight field name
        # e.g., {"learned_general_wants": "learned_general_weights"}
        # Note: travel_plan_onboarding_wants has None/uniform weights so not in this map
        self.varlen_weight_map = varlen_weight_map or {}
        
        # Create weighted pooling layer
        self.weighted_pooling = WeightedSequencePoolingLayer(mode='mean')
        
        # Placeholder for current batch weights
        self.weights_dict = {}
    
    def set_weights(self, weights_dict):
        """
        Set weight tensors for the current batch.
        
        Parameters
        ----------
        weights_dict : dict
            Mapping {feature_name: weight_tensor} where weight_tensor
            has shape (batch_size, max_len).
        """
        self.weights_dict = weights_dict or {}
    
    def _apply_weighted_pooling(self, emb_tensor, feat_name, input_tensor, X):
        """
        Apply weighted pooling to a VarLen embedding.
        
        Parameters
        ----------
        emb_tensor : torch.Tensor
            Shape (batch, max_len, emb_dim) - raw embeddings.
        feat_name : str
            Feature name.
        input_tensor : torch.Tensor
            Shape (batch, max_len) - input indices (for creating mask).
        X : torch.Tensor
            Full concatenated input tensor (2D: batch × features).
        
        Returns
        -------
        torch.Tensor
            Shape (batch, emb_dim) - pooled embeddings.
        """
        # Try to find weights in the concatenated tensor using feature_index
        weight_key = self.varlen_weight_map.get(feat_name, f"{feat_name}_weights")
        
        # Also try alternative naming patterns
        possible_keys = [
            weight_key,
            f"{feat_name}_weights",
            feat_name.replace("_wants", "_weights").replace("_tags", "_tag_weights").replace("_cuisines", "_cuisine_weights")
        ]
        
        weights = None
        for key in possible_keys:
            if key in self.feature_index:
                # Extract weights from the concatenated tensor using slicing
                feat_idx = self.feature_index[key]
                weights = X[:, feat_idx[0]:feat_idx[1]]
                break
        
        if weights is not None:
            # Ensure weights are on the same device and dtype
            if weights.device != emb_tensor.device:
                weights = weights.to(emb_tensor.device)
            weights = weights.float()
            
            # Create sequence mask (non-zero indices are valid)
            seq_mask = (input_tensor != 0).float()
            
            # Apply weighted pooling
            return self.weighted_pooling(emb_tensor, weights, seq_mask)
        else:
            # Fallback to standard mean pooling if no weights provided
            seq_mask = (input_tensor != 0).float().unsqueeze(-1)
            masked_emb = emb_tensor * seq_mask
            sum_emb = masked_emb.sum(dim=1)
            count = seq_mask.sum(dim=1).clamp(min=1.0)
            return sum_emb / count
    
    def input_from_feature_columns(self, X, feature_columns, embedding_dict, 
                                   support_dense=True):
        """
        Override to apply weighted pooling for VarLen features.
        
        Returns lists of tensors (not concatenated) to preserve
        FM compatibility. FM requires separate (Batch, 1, Dim) tensors for
        pairwise feature interactions.
        """
        sparse_embedding_list = []
        dense_value_list = []
        
        for feat_col in feature_columns:
            feat_name = feat_col.name
            
            if isinstance(feat_col, VarLenSparseFeat):
                # VarLen feature - apply weighted pooling
                # Extract the VarLen input from the concatenated tensor
                feat_idx = self.feature_index[feat_name]
                seq_input = X[:, feat_idx[0]:feat_idx[1]].long()  # (batch, max_len)
                seq_emb = embedding_dict[feat_name](seq_input)  # (batch, max_len, emb_dim)
                
                # Apply weighted pooling if feature is in our list
                if feat_name in self.varlen_feature_names:
                    # Pass X to access weights
                    pooled_emb = self._apply_weighted_pooling(
                        seq_emb, feat_name, seq_input, X
                    )
                else:
                    # Standard mean pooling
                    seq_mask = (seq_input != 0).float().unsqueeze(-1)
                    masked_emb = seq_emb * seq_mask
                    sum_emb = masked_emb.sum(dim=1)
                    count = seq_mask.sum(dim=1).clamp(min=1.0)
                    pooled_emb = sum_emb / count
                
                # Unsqueeze to (Batch, 1, Dim) for FM compatibility
                sparse_embedding_list.append(pooled_emb.unsqueeze(1))
            
            elif isinstance(feat_col, SparseFeat):
                # Regular sparse feature - use tensor slicing
                feat_idx = self.feature_index[feat_name]
                sparse_input = X[:, feat_idx[0]:feat_idx[1]].long()
                sparse_emb = embedding_dict[feat_name](sparse_input)
                sparse_embedding_list.append(sparse_emb)
            
            else:
                # Dense feature - use tensor slicing
                if support_dense:
                    feat_idx = self.feature_index[feat_name]
                    dense_val = X[:, feat_idx[0]:feat_idx[1]]
                    dense_value_list.append(dense_val)
        
        # Return lists, NOT concatenated tensor
        # Let parent DeepFM handle concatenation for DNN and FM separately
        return sparse_embedding_list, dense_value_list
    
    # Let parent DeepFM.forward() handle FM pairwise interactions natively.
    # The parent class expects input_from_feature_columns to return lists
    
    
    def fit(self, x=None, y=None, batch_size=None, 
            epochs=1, verbose=1, initial_epoch=0, validation_split=0., 
            validation_data=None, shuffle=True, callbacks=None):
        """
        Train the model with weighted embeddings.
        
        Weights should be embedded in x dict with keys '{feature_name}_weights'.
        
        Parameters
        ----------
        x : dict
            Training features {feature_name: array}.
            Should include '{feature_name}_weights' for VarLen features.
        y : array
            Training labels.
        batch_size : int, optional
            Batch size.
        epochs : int, default=1
            Number of epochs.
        verbose : int, default=1
            Verbosity mode.
        initial_epoch : int, default=0
            Starting epoch.
        validation_split : float, default=0.0
            Fraction of data for validation.
        validation_data : tuple, optional
            (val_x, val_y) where val_x also contains weight arrays.
        shuffle : bool, default=True
            Whether to shuffle training data.
        callbacks : list, optional
            Callback functions.
        
        Returns
        -------
        History
            Training history.
        """
        # Call parent fit method - weights are in x dict
        return super().fit(
            x=x, y=y, batch_size=batch_size, epochs=epochs,
            verbose=verbose, initial_epoch=initial_epoch,
            validation_split=validation_split,
            validation_data=validation_data,
            shuffle=shuffle, callbacks=callbacks
        )
